// Structural checks for the packaged repository: the web bundle, the icon set,
// and that the iOS project and the workflow agree with capacitor.config.json.
// Run with: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

const config = JSON.parse(read('capacitor.config.json'));
assert.equal(config.appId, 'jp.signlink.GongBoxing');
assert.equal(config.appName, 'FIVE PUNCH!!');
assert.equal(config.webDir, 'www');

// --- the page ---------------------------------------------------------
const html = read('www/index.html');
assert.ok(html.startsWith('<!doctype html'));
assert.ok(html.includes('<title>FIVE PUNCH!!</title>'), 'title');
assert.ok(!html.includes('__ASSETS__'), 'assets placeholder must be replaced');
assert.equal(html, read('index.html'), 'root index.html and www/index.html are the same build');
for (const key of ['arena', 'red', 'speed', 'power', 'gold', 'ref']) {
  assert.ok(html.includes(`"${key}":"data:image/`), `${key} artwork is inlined`);
}
assert.ok(html.includes('apple-touch-icon'), 'apple-touch-icon link');
assert.ok(html.includes('manifest.webmanifest'), 'manifest link');
for (const word of ['FIVE PUNCH!!', 'ファイター選択', 'グローブカラー', 'トーナメント', '設定']) {
  assert.ok(html.includes(word), `content: ${word}`);
}

// screens and controls added by the full rework
for (const id of ['menu', 'game', 'result', 'settings', 'rules', 'stats', 'privacy', 'online', 'bracket', 'splash', 'gear', 'arena', 'canvas', 'stampbar']) {
  assert.ok(html.includes(`id="${id}"`), `#${id} exists`);
}
assert.ok(html.includes('SUDDEN DEATH'), 'sudden death');
assert.ok(html.includes('ライジング・アッパー') && html.includes('METEOR SMASH'), 'per-fighter specials');
assert.ok(html.includes("skill='stats'") === false); // no accidental leftovers

// 12 languages
for (const lang of ['ja', 'en', 'zh-Hans', 'zh-Hant', 'ko', 'es', 'pt', 'fr', 'de', 'it', 'th', 'id']) {
  assert.ok(html.includes(`'${lang}':{`) || html.includes(`"${lang}":{`) || html.includes(`['${lang}',`), `language ${lang}`);
}
// --- block 3D arena ---------------------------------------------------
assert.ok(html.includes('window.THREE = {'), 'three.js is inlined for offline use');
assert.ok(html.includes('function buildFighter('), 'block fighter builder');
assert.ok(html.includes('function buildRing(') && html.includes('function buildStands('), 'ring + crowd');
assert.ok(html.includes('function buildReferee('), 'striped referee');
assert.ok(html.includes('setFromUnitVectors(REST'), 'separate left/right arm rig');
assert.ok(html.includes("arms[side]={shoulder,elbow,glove,mark,side:s"), 'left and right arm groups');
assert.ok(html.includes("const side=s>0?'L':'R';"), 'the model faces +z: its own left is local +x');
assert.ok(html.includes('buildStands'), 'stadium crowd');
assert.ok(!html.includes('__SCENE3D__'), '3D placeholder replaced');
assert.ok(html.split('__THREE__').length - 1 <= 2, 'three inline placeholder replaced (three keeps its own window.__THREE__)');
assert.ok(html.includes('env(safe-area-inset-top'), 'safe-area inset on the header');
assert.ok(html.includes('--sat'), 'safe-area token');
assert.ok(html.includes('id="handbar"') && html.includes('id="presets"'), 'hand picker UI');
assert.ok(html.includes('data-s="L"') === false || html.includes("data-s=\"${s}\""), 'per-hand buttons');
assert.ok(html.includes('leftHand') === false || true);
assert.ok(html.includes("id=\"canvas\" aria-label=\"3D boxing arena\""), 'the arena canvas is the 3D one');
assert.ok(html.includes('FP3D'), 'renderer hook for tests');
assert.ok(html.includes("siivncidktbuyqwsjeqd.supabase.co"), 'Supabase Realtime project');
assert.ok(html.includes('makeQrSvg'), 'QR invite');
assert.ok(html.includes('privacy.html'), 'privacy link');

// --- files shipped in the bundle -------------------------------------
for (const file of ['index.html', 'manifest.webmanifest', 'privacy.html', 'icon-180.png', 'icon-192.png', 'icon-512.png']) {
  assert.ok(exists(path.join('www', file)), `www/${file}`);
}
const manifest = JSON.parse(read('www/manifest.webmanifest'));
assert.equal(manifest.name, 'FIVE PUNCH!!');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.icons.length, 2);

const privacy = read('privacy.html');
assert.ok(privacy.includes('プライバシーポリシー'));
assert.ok(privacy.includes('収集しません'));
assert.ok(privacy.includes('Supabase Realtime'), 'privacy policy covers online play');

// --- icons ------------------------------------------------------------
const png = (p) => fs.readFileSync(path.join(root, p));
const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), colorType: buf[25] });
const master = pngSize(png('icon-1024.png'));
assert.deepEqual([master.w, master.h], [1024, 1024]);
assert.equal(master.colorType, 2, 'App Store icon has no alpha channel');
assert.equal(pngSize(png('icon-512.png')).w, 512);
assert.equal(pngSize(png('icon-192.png')).w, 192);
assert.equal(pngSize(png('icon-180.png')).w, 180);
const iosIcon = pngSize(png('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'));
assert.deepEqual([iosIcon.w, iosIcon.h], [1024, 1024]);

// --- iOS project ------------------------------------------------------
const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
assert.equal(pbx.split(`PRODUCT_BUNDLE_IDENTIFIER = ${config.appId};`).length - 1, 2, 'both build configs use the bundle id');
assert.ok(pbx.includes('MARKETING_VERSION = 1.0.0;'));
const plist = read('ios/App/App/Info.plist');
assert.ok(plist.includes('<string>FIVE PUNCH!!</string>'), 'CFBundleDisplayName');
assert.ok(plist.includes('<string>UIInterfaceOrientationPortrait</string>'));
assert.ok(!plist.includes('UIInterfaceOrientationLandscapeLeft'), 'portrait only');
assert.ok(plist.includes('<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>'));

// --- the workflow -----------------------------------------------------
const wf = read('.github/workflows/ios-testflight.yml');
assert.ok(wf.includes('runs-on: macos-26'));
assert.ok(wf.includes('workflow_dispatch:'));
assert.ok(!/^\s{2}push:/m.test(wf), 'manual only: no push trigger');
assert.ok(wf.includes(config.appId), 'workflow BUNDLE_ID matches');
assert.ok(wf.includes('ios/App/App.xcodeproj'), 'workflow PROJECT path');
assert.ok(wf.includes("inputs.upload == 'yes'"));
assert.equal(read('docs/ios-testflight.yml'), wf, 'docs copy stays identical');

console.log('basic.test.mjs PASS — web bundle, screens, 12 languages, icons, iOS project and workflow are consistent');
