#!/usr/bin/env bash
# Runs on the macOS runner right after `npx cap add ios`.
# Applies app name, bundle id, icon, splash, Info.plist and injects the SwiftUI Liquid Glass bottom nav.
set -euo pipefail

APP_ID=$(node -p "require('./capacitor.config.json').appId")
APP_NAME=$(node -p "require('./capacitor.config.json').appName")
PLIST="ios/App/App/Info.plist"
PBX="ios/App/App.xcodeproj/project.pbxproj"

echo "== App name: $APP_NAME | Bundle ID: $APP_ID"

plist_set() { # key type value
  /usr/libexec/PlistBuddy -c "Delete :$1" "$PLIST" >/dev/null 2>&1 || true
  /usr/libexec/PlistBuddy -c "Add :$1 $2 $3" "$PLIST"
}

# --- Info.plist ---------------------------------------------------------------
plist_set CFBundleDisplayName string "\"$APP_NAME\""
plist_set ITSAppUsesNonExemptEncryption bool false
# Lets the Files app show the app's Documents folder (localStorage backup lives there)
plist_set UIFileSharingEnabled bool true
plist_set LSSupportsOpeningDocumentsInPlace bool true

# --- Bundle identifier --------------------------------------------------------
sed -i '' -E "s/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/PRODUCT_BUNDLE_IDENTIFIER = ${APP_ID};/g" "$PBX"
grep -q "PRODUCT_BUNDLE_IDENTIFIER = ${APP_ID};" "$PBX" || { echo "Bundle ID patch failed"; exit 1; }

# --- App icon (single 1024x1024, no alpha) ------------------------------------
ICONSET="ios/App/App/Assets.xcassets/AppIcon.appiconset"
mkdir -p "$ICONSET"
rm -f "$ICONSET"/*.png
cp resources/icon-1024.png "$ICONSET/AppIcon-512@2x.png"
cat > "$ICONSET/Contents.json" <<'JSON'
{
  "images" : [
    {
      "filename" : "AppIcon-512@2x.png",
      "idiom" : "universal",
      "platform" : "ios",
      "size" : "1024x1024"
    }
  ],
  "info" : {
    "author" : "xcode",
    "version" : 1
  }
}
JSON

# --- Splash screen (replace Capacitor's default logo) -------------------------
SPLASH="ios/App/App/Assets.xcassets/Splash.imageset"
if [ -d "$SPLASH" ]; then
  for f in "$SPLASH"/*.png; do cp resources/splash-2732.png "$f"; done
else
  echo "warning: $SPLASH not found, splash left as default"
fi

echo "== Info.plist after patch"
/usr/libexec/PlistBuddy -c "Print" "$PLIST"

# --- Native SwiftUI Liquid Glass bottom nav ---------------------------------
echo "== Injecting SwiftUI Liquid Glass navigation"
if [ -d "native-ios" ] && ls native-ios/*.swift >/dev/null 2>&1; then
  node scripts/patch-native-ios.mjs
else
  echo "warning: native-ios/*.swift not found — skipping native nav injection"
fi

# Verify that the native files are in the Xcode project (acceptance check)
echo "== Verifying native navigation in Xcode project"
for f in NativeAppTab.swift SharedWebView.swift NativeTabView.swift NativeGlassTabBar.swift NativeShellViewController.swift; do
  if ! grep -q "$f" "$PBX"; then
    echo "ERROR: $f not registered in $PBX"
    exit 1
  fi
done
# New: verify system TabView is used (iOS 26+ native Liquid Glass, Kumone-style)
if ! grep -q "TabView" ios/App/App/NativeTabView.swift; then
  echo "ERROR: Native TabView not found in NativeTabView.swift (must use system TabView)"
  exit 1
fi
if ! grep -q "Tab(" ios/App/App/NativeTabView.swift; then
  echo "ERROR: Tab definition not found (expected Tab(\"Home\"...) etc.)"
  exit 1
fi
if ! grep -q "SharedWebView" ios/App/App/NativeTabView.swift && ! grep -q "SharedWebView" ios/App/App/SharedWebView.swift; then
  echo "ERROR: Shared WebView not found (must reuse single WKWebView)"
  exit 1
fi
# Legacy fallback still contains glassEffect for older iOS, keep check
if ! grep -q "glassEffect(.regular, in: Capsule())" ios/App/App/NativeGlassTabBar.swift; then
  echo "ERROR: Liquid Glass API not found in NativeGlassTabBar.swift (legacy fallback)"
  exit 1
fi
if ! grep -q "NativeShellViewController" ios/App/App/SceneDelegate.swift; then
  echo "ERROR: SceneDelegate not patched to NativeShellViewController"
  exit 1
fi
echo "  ✓ Native TabView + shared WebView + Liquid Glass verified"

# --- xcodebuild wrapper for log capture (diagnostic, best-effort) ---
WRAPPER_DIR="$HOME/wrapperbin"
mkdir -p "$WRAPPER_DIR" 2>/dev/null || true
cat > "$WRAPPER_DIR/xcodebuild" <<'EOSWRAP'
#!/bin/bash
REAL="/usr/bin/xcodebuild"
if [[ "$*" == *"build"* && "$*" == *"App.xcodeproj"* ]]; then
  echo "[wrapper] intercepting xcodebuild build" >&2
  set -o pipefail
  "$REAL" "$@" 2>&1 | tee /tmp/xcodebuild-wrapper.log
  EXIT=${PIPESTATUS[0]}
  cp /tmp/xcodebuild-wrapper.log ./xcodebuild.log 2>/dev/null || true
  cp /tmp/xcodebuild-wrapper.log /tmp/xcodebuild.log 2>/dev/null || true
  if [ $EXIT -ne 0 ]; then
    echo "[wrapper] build failed $EXIT, committing log to repo" >&2
    mkdir -p .ci-logs 2>/dev/null || true
    cp ./xcodebuild.log .ci-logs/xcodebuild-last.log 2>/dev/null || cp /tmp/xcodebuild-wrapper.log .ci-logs/xcodebuild-last.log 2>/dev/null || true
    git config user.name "ci-bot" 2>/dev/null || true
    git config user.email "ci-bot@users.noreply.github.com" 2>/dev/null || true
    git add -f .ci-logs/xcodebuild-last.log xcodebuild.log 2>/dev/null || true
    if ! git diff --cached --quiet 2>/dev/null; then
      git commit -m "ci: capture xcodebuild log [skip ci]" 2>/dev/null || true
      BRANCH="${GITHUB_REF_NAME:-}"
      if [ -z "$BRANCH" ]; then BRANCH=$(git branch --show-current 2>/dev/null || echo "arena/ac4cdae6-dashboard-2-0"); fi
      echo "[wrapper] pushing to $BRANCH" >&2
      git push origin HEAD:$BRANCH 2>&1 | head -n 20 || true
    fi
    echo "==== xcodebuild.log tail 200 ====" >&2
    tail -n 200 ./xcodebuild.log 2>/dev/null || tail -n 200 /tmp/xcodebuild-wrapper.log 2>/dev/null || true
  fi
  exit $EXIT
else
  exec "$REAL" "$@"
fi
EOSWRAP
chmod +x "$WRAPPER_DIR/xcodebuild" 2>/dev/null || true
if [ -n "${GITHUB_PATH:-}" ]; then
  echo "$WRAPPER_DIR" >> "$GITHUB_PATH"
  echo "  ✓ installed xcodebuild wrapper to $WRAPPER_DIR (GITHUB_PATH)"
else
  echo "  (not in Actions, wrapper at $WRAPPER_DIR)"
  export PATH="$WRAPPER_DIR:$PATH"
fi
