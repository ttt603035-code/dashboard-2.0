#!/usr/bin/env node
// Patch generated Capacitor iOS project to inject SwiftUI Liquid Glass nav
// Called from scripts/patch-ios.sh after npx cap add ios
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const iosAppDir = path.join(process.cwd(), 'ios', 'App', 'App');
const pbxPath = path.join(process.cwd(), 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const sceneDelegatePath = path.join(iosAppDir, 'SceneDelegate.swift');

const nativeSrcDir = path.join(process.cwd(), 'native-ios');
const filesToAdd = ['NativeAppTab.swift', 'SharedWebView.swift', 'NativeTabView.swift', 'NativeGlassTabBar.swift', 'NativeShellViewController.swift'];

function log(msg) { console.log(`  ✓ ${msg}`); }

function generateId() {
  // 24 hex uppercase chars like Xcode
  return crypto.randomBytes(12).toString('hex').toUpperCase();
}

// 1. Copy Swift files
if (!fs.existsSync(nativeSrcDir)) {
  console.error('native-ios directory missing');
  process.exit(1);
}
if (!fs.existsSync(iosAppDir)) {
  console.error('ios/App/App directory missing — did npx cap add ios run?');
  process.exit(1);
}
for (const f of filesToAdd) {
  const src = path.join(nativeSrcDir, f);
  const dst = path.join(iosAppDir, f);
  if (!fs.existsSync(src)) {
    console.error(`Missing source file ${src}`);
    process.exit(1);
  }
  fs.copyFileSync(src, dst);
  log(`copied ${f} -> ios/App/App/${f}`);
  // Verify glassEffect string present (only required in the tab bar file)
  if (f === 'NativeGlassTabBar.swift') {
    const content = fs.readFileSync(dst, 'utf8');
    if (!content.includes('glassEffect(.regular, in: Capsule())')) {
      console.error(`ERROR: ${f} must contain "glassEffect(.regular, in: Capsule())" for acceptance`);
      process.exit(1);
    }
  }
}

// 2. Patch SceneDelegate.swift
if (!fs.existsSync(sceneDelegatePath)) {
  console.error('SceneDelegate.swift not found at ' + sceneDelegatePath);
  process.exit(1);
}
let sceneContent = fs.readFileSync(sceneDelegatePath, 'utf8');
if (sceneContent.includes('NativeShellViewController')) {
  log('SceneDelegate already patched');
} else {
  const orig = 'window?.rootViewController = CAPBridgeViewController()';
  if (!sceneContent.includes(orig)) {
    console.error('SceneDelegate.swift does not contain expected line: ' + orig);
    console.error(sceneContent);
    process.exit(1);
  }
  sceneContent = sceneContent.replace(orig, 'window?.rootViewController = NativeShellViewController()');
  sceneContent = '// Patched for Native Liquid Glass shell — SwiftUI bottom nav\n' + sceneContent;
  fs.writeFileSync(sceneDelegatePath, sceneContent, 'utf8');
  log('patched SceneDelegate.swift to use NativeShellViewController');
}

// 3. Patch project.pbxproj to include new Swift files
if (!fs.existsSync(pbxPath)) {
  console.error('project.pbxproj not found at ' + pbxPath);
  process.exit(1);
}
let pbx = fs.readFileSync(pbxPath, 'utf8');

// Check if already patched (look for first file)
if (pbx.includes('NativeGlassTabBar.swift')) {
  log('project.pbxproj already contains native files — skipping');
} else {
  const entries = filesToAdd.map(fname => {
    const fileRefId = generateId();
    const buildFileId = generateId();
    return { fname, fileRefId, buildFileId };
  });

  // Add PBXBuildFile entries
  const buildFileEntries = entries.map(e => `\t\t${e.buildFileId} /* ${e.fname} in Sources */ = {isa = PBXBuildFile; fileRef = ${e.fileRefId} /* ${e.fname} */; };`).join('\n');
  pbx = pbx.replace('/* End PBXBuildFile section */', buildFileEntries + '\n/* End PBXBuildFile section */');

  // Add PBXFileReference entries
  const fileRefEntries = entries.map(e => `\t\t${e.fileRefId} /* ${e.fname} */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = ${e.fname}; sourceTree = "<group>"; };`).join('\n');
  pbx = pbx.replace('/* End PBXFileReference section */', fileRefEntries + '\n/* End PBXFileReference section */');

  // Add to PBXGroup App children — find dynamically by searching for "path = App;" group
  // The App group block looks like: <ID> /* App */ = { isa = PBXGroup; children = ( ... ); path = App; ...
  // We find it via regex that doesn't rely on hard-coded ID.
  const appGroupRegex = /([0-9A-F]{24} \/\* App \*\/ = \{[^}]*?children = \()([\s\S]*?)(\);\s*[^}]*?path = App;)/m;
  const groupMatch = pbx.match(appGroupRegex);
  if (!groupMatch) {
    console.error('Could not locate App group in pbxproj (dynamic search failed)');
    // Debug dump around App
    const idx = pbx.indexOf('/* App */');
    console.error(pbx.slice(Math.max(0, idx-500), idx+800));
    process.exit(1);
  }
  const existingChildren = groupMatch[2];
  const newChildren = entries.map(e => `\t\t\t\t${e.fileRefId} /* ${e.fname} */,`).join('\n');
  const updatedChildren = existingChildren.trimEnd() + '\n' + newChildren + '\n';
  pbx = pbx.replace(appGroupRegex, `$1${updatedChildren}$3`);
  log('added files to App PBXGroup');

  // Add to PBXSourcesBuildPhase files — dynamically locate the App target's Sources phase
  // Find all PBXSourcesBuildPhase blocks: "<ID> /* Sources */ = { isa = PBXSourcesBuildPhase; files = ( ... ); runOnlyForDeploymentPostprocessing = 0; }"
  // There may be multiple (for App and for Tests). We want the one whose parent target is App.
  // Heuristic: pick the first Sources block that is before the first PBXNativeTarget "App" or just pick the first one that contains common App files like AppDelegate.swift in its files list.
  // Simpler: find all Sources blocks, pick the one with most files or that contains AppDelegate.swift
  const sourcesRegex = /([0-9A-F]{24} \/\* Sources \*\/ = \{\s*isa = PBXSourcesBuildPhase;[\s\S]*?files = \()([\s\S]*?)(\);\s*runOnlyForDeploymentPostprocessing)/g;
  let sourcesMatches = [...pbx.matchAll(sourcesRegex)];
  if (sourcesMatches.length === 0) {
    console.error('Could not locate PBXSourcesBuildPhase');
    process.exit(1);
  }
  // Pick the match whose files section contains AppDelegate.swift (the main App target)
  let chosen = null;
  for (const m of sourcesMatches) {
    if (m[2].includes('AppDelegate.swift') || m[2].includes('SceneDelegate.swift')) {
      chosen = m;
      break;
    }
  }
  if (!chosen) chosen = sourcesMatches[0];
  console.log(`  found ${sourcesMatches.length} Sources phase(s), using ${chosen[1].trim().slice(0,40)}...`);

  const filesList = chosen[2];
  const sourcesBuildEntries = entries.map(e => `\t\t\t\t${e.buildFileId} /* ${e.fname} in Sources */,`).join('\n');
  // Insert before closing ");"
  // We need to replace only this occurrence, not all
  const fullBlock = chosen[0];
  const newBlock = fullBlock.replace(filesList, filesList.trimEnd() + '\n' + sourcesBuildEntries + '\n');
  pbx = pbx.replace(fullBlock, newBlock);
  log('added files to PBXSourcesBuildPhase');

  fs.writeFileSync(pbxPath, pbx, 'utf8');
  log('patched project.pbxproj with ' + filesToAdd.join(', '));
}

// Verify
let finalPbx = fs.readFileSync(pbxPath, 'utf8');
for (const f of filesToAdd) {
  if (!finalPbx.includes(f)) {
    console.error('Verification failed: ' + f + ' not in pbxproj');
    process.exit(1);
  }
}
// Extra check: ensure they are in Sources, not just Resources
if (!finalPbx.match(/PBXSourcesBuildPhase[\s\S]*?NativeGlassTabBar\.swift[\s\S]*?runOnlyForDeploymentPostprocessing/)) {
  console.error('WARNING: NativeGlassTabBar not found in Sources phase (might be in Resources)');
}
log('verification ok — native Swift files registered in Xcode project');

console.log('== Native iOS patch complete ==');
