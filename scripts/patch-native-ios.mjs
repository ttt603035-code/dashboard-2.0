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
const filesToAdd = ['NativeGlassTabBar.swift', 'NativeShellViewController.swift'];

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
  // Replace rootViewController assignment
  // Original: window?.rootViewController = CAPBridgeViewController()
  // We replace with NativeShellViewController()
  const orig = 'window?.rootViewController = CAPBridgeViewController()';
  if (!sceneContent.includes(orig)) {
    console.error('SceneDelegate.swift does not contain expected line: ' + orig);
    console.error(sceneContent);
    process.exit(1);
  }
  sceneContent = sceneContent.replace(orig, 'window?.rootViewController = NativeShellViewController()');
  // Ensure import is present (Capacitor already imported)
  // Add comment header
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
  // For each file, generate IDs and insert entries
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

  // Add to PBXGroup App children (find the App group definition)
  // Pattern: 504EC3061FED79650016851F /* App */ = { isa = PBXGroup; children = ( ... ); path = App;
  // We'll insert new file refs into that children list
  const appGroupId = '504EC3061FED79650016851F'; // stable ID from template
  // Find the group block and inject
  const groupRegex = new RegExp(`(${appGroupId} /\\* App \\*/ = \\{[\\s\\S]*?children = \\()([\\s\\S]*?)(\\);[\\s\\S]*?path = App;)`, 'm');
  const groupMatch = pbx.match(groupRegex);
  if (!groupMatch) {
    console.error('Could not locate App group in pbxproj');
    process.exit(1);
  }
  const existingChildren = groupMatch[2];
  const newChildren = entries.map(e => `\t\t\t\t${e.fileRefId} /* ${e.fname} */,`).join('\n');
  const updatedChildren = existingChildren.trimEnd() + '\n' + newChildren + '\n';
  pbx = pbx.replace(groupRegex, `$1${updatedChildren}$3`);

  // Add to PBXSourcesBuildPhase files — simple string splice (robust to whitespace)
  const sourcesId = '504EC3001FED79650016851F /* Sources */';
  const sourcesStart = pbx.indexOf(sourcesId);
  if (sourcesStart === -1) {
    console.error('Could not locate Sources build phase id');
    process.exit(1);
  }
  // Find "files = (" after that id, then find the closing ");" that ends the files list
  const filesKey = 'files = (';
  const filesStart = pbx.indexOf(filesKey , sourcesStart);
  if (filesStart === -1) { console.error('files = ( not found in Sources phase'); process.exit(1); }
  const filesListStart = filesStart + filesKey.length;
  // Find the matching closing for files list: first occurrence of "\n\t\t\t);" after filesStart
  // In template it's "\n\t\t\t);" on its own line
  let filesEnd = pbx.indexOf('\n\t\t\t);', filesListStart);
  if (filesEnd === -1) {
    // fallback: generic search for ");"
    filesEnd = pbx.indexOf(');', filesListStart);
    if (filesEnd === -1) { console.error('Could not find end of files list'); process.exit(1); }
  }
  const sourcesBuildEntries = entries.map(e => `\t\t\t\t${e.buildFileId} /* ${e.fname} in Sources */,`).join('\n');
  // Insert before the closing line
  pbx = pbx.slice(0, filesEnd) + '\n' + sourcesBuildEntries + pbx.slice(filesEnd);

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
log('verification ok — native Swift files registered in Xcode project');

console.log('== Native iOS patch complete ==');
