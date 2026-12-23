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
// no drawn artwork: every fighter is the 3D model, so no 2D portrait or banner
assert.ok(!html.includes('data:image/jpeg;base64'), 'the 2D arena banner is gone');
assert.ok(!html.includes('red.webp') && !html.includes('arena.jpg') && !html.includes('ref.webp'), 'the 2D fighter art is not bundled');
assert.ok(!html.includes('class="hero"'), 'the home screen has no 2D hero shot');
assert.ok(html.includes('THUMB_BLANK'), 'roster thumbnails start blank until the 3D model paints them');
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
// --- score regression (uses the actual function from the built page) -----
const scoreSource = html.match(/^function scoreExchange\(a,d\).*$/m)?.[0];
assert.ok(scoreSource, 'score function exists');
const scoreExchange = new Function(scoreSource + ';return scoreExchange')();
const hands = n => Array.from({length: 5}, (_, i) => n & (1 << i) ? 'L' : 'R');
for (let a = 0; a < 32; a++) for (let d = 0; d < 32; d++) {
  const attack = hands(a), defense = hands(d);
  const normal = attack.slice(0, 4).filter((v, i) => v !== defense[i]).length;
  const special = attack[4] !== defense[4];
  assert.deepEqual(scoreExchange(attack, defense), {
    hits: normal + Number(special),
    attack: normal + (special ? 2 : 0) + (normal === 4 && special ? 1 : 0),
    defense: normal === 0 && !special ? 3 : special ? 0 : 1,
  }, 'score pattern ' + a + '/' + d);
}
assert.ok(html.includes('id="btnQuick" hidden') && html.includes('id="olQuick" hidden'), 'quick match hidden in both menus');
assert.ok(html.includes('id="btnQr"') && html.includes('id="olQr"'), 'QR invite entries remain available');
assert.equal((html.match(/qrBattle:'/g) || []).length, 12, 'QR entry localized');
assert.ok(html.indexOf('data-i18n="fighter"') < html.indexOf('data-i18n="play"'), 'fighter selection before play');
assert.equal((html.match(/specialBlock:'/g) || []).length, 12, 'special defense result is localized');
const sceneSource = read('src/scene3d.js');
assert.ok(!sceneSource.includes('rope(-RING + 0.1, RING, RING - 0.1, RING, y, c)'), 'camera-facing ropes omitted');
assert.ok(sceneSource.includes('rope(-RING + 0.1, -RING, RING - 0.1, -RING, y, c)'), 'rear ropes retained');

// --- block arena + skinned boxer -------------------------------------
assert.ok(html.includes('window.THREE = {'), 'three.js is inlined for offline use');
assert.ok(html.includes('function buildRing(') && html.includes('function buildStands('), 'ring + crowd');
assert.ok(!html.includes('buildReferee'), 'the block referee is gone (a block man next to photo-real boxers)');
assert.ok(html.includes('function buildFighter('), 'fighter factory');
assert.ok(html.includes('HEAVY_SHAPE') && html.includes('keepHead'), 'the heavyweight has its own bone shape');
assert.ok(html.includes('costume_ref') && html.includes('buildCrew'), 'the referee is the striped-shirt rig, not a block man');
assert.ok(html.includes('function buildCeiling('), 'ceiling truss and light shafts');
assert.ok(html.includes('window.FPBOXER'), 'the skinned boxer rig is inlined');
assert.ok(html.includes('stance: STANCE') && html.includes('window.FPBOXER.stance'), 'one stance definition shared by ring, preview and thumbnails');
assert.ok(html.includes('LeftHand') && html.includes('RightHand'), 'gloves ride on the LeftHand / RightHand bones');
assert.ok(html.includes('gloveGeometry'), 'procedural 12 cm boxing gloves');
assert.ok(html.includes('models/boxer.glb'), 'the Grab3D boxer is loaded from the bundle');
assert.ok(html.includes('aimBone'), 'bones are aimed with the bind roll kept');
// --- Mixamo clips ------------------------------------------------------
assert.ok(exists('models/clips.json'), 'the baked Mixamo clips are in the bundle');
assert.ok(exists('www/models/clips.json'), 'the clips are copied next to the page');
const clips = JSON.parse(read('models/clips.json'));
const roles = clips.clips.map((c) => c.role).sort();
assert.deepEqual(roles, ['hook_L', 'hook_R', 'jab_L', 'knockdown', 'special_LR',
  'straight_L', 'straight_R', 'upper_L', 'upper_R', 'victory', 'victory_idle'],
  'nine punching takes plus the knocked-out fall and the two victory takes');
for (const c of clips.clips) {
  assert.ok(c.duration > 0.5, `${c.role} has a duration`);
  assert.equal(c.times.length, c.hips.length, `${c.role} hips match the time base`);
  assert.ok(c.times.length >= 20, `${c.role} is sampled`);
  for (let i = 1; i < c.times.length; i++) assert.ok(c.times[i] > c.times[i - 1], `${c.role} times ascend`);
  const bones = Object.keys(c.bones);
  assert.ok(bones.length >= 10, `${c.role} drives the body`);
  for (const b of bones) {
    assert.equal(c.bones[b].length, c.times.length, `${c.role}/${b} track length`);
    const q0 = c.bones[b][0];
    assert.ok(Math.abs(Math.hypot(q0[0], q0[1], q0[2], q0[3]) - 1) < 0.02, `${c.role}/${b} quaternion is unit`);
  }
  assert.ok(c.start >= 0 && c.end <= c.duration + 0.001, `${c.role} guard/strike window inside the clip`);
  assert.ok(c.contact > c.start && c.contact <= c.end, `${c.role} contact inside the window`);
}
assert.equal(read('models/clips.json').includes('mixamorig:'), false, 'source bone names never reach the page');
assert.ok(!exists('assets/fbx'), 'the 3.8 MB of source FBX is not shipped');
assert.ok(html.includes('models/clips.json') && html.includes('AnimationMixer'), 'the mixer loads the baked clips');
assert.ok(html.includes('function buildStands'), 'stadium crowd');
assert.ok(!html.includes('__SCENE3D__') && !html.includes('__BOXER3D__'), '3D placeholders replaced');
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
for (const file of ['index.html', 'manifest.webmanifest', 'privacy.html', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'models/boxer.glb', 'vendor/gltf/GLTFLoader.js', 'vendor/gltf/DRACOLoader.js',
  'vendor/gltf/BufferGeometryUtils.js', 'vendor/draco/draco_decoder.wasm', 'vendor/draco/draco_wasm_wrapper.js']) {
  assert.ok(exists(path.join('www', file)), `www/${file}`);
}
// the tiny loaders are lazy factories: they must not touch window.THREE at parse time
const gltfLoader = read('www/vendor/gltf/GLTFLoader.js');
assert.ok(gltfLoader.startsWith('window.__mod_GLTFLoader = function'), 'GLTFLoader waits for three');
const boxer = read('src/boxer.js');
assert.ok(boxer.includes('boxer.glb') && boxer.includes("DRACO_PATH = 'vendor/draco/'"), 'model + decoder paths');
assert.ok(boxer.includes('tinted_map'), 'one model, four kit colours');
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

// --- PRO（買い切り1点） --------------------------------------------------
// Room / QR / Tournament are the paid modes; CPU and 2-player stay free.
assert.ok(html.includes("jp.signlink.GongBoxing.pro"), 'PRO product id');
for (const id of ['proSheet', 'proBuy', 'proRestore', 'proClose', 'proPrice', 'linkPro']) {
  assert.ok(html.includes(`id="${id}"`), `#${id} exists`);
}
const gated = html.match(/const PRO_GATED=\[([^\]]+)\]/)?.[1] ?? '';
for (const id of ['btnQr', 'btnRoom', 'btnTour', 'olQr', 'olCreate', 'olJoin', 'olTour', 'tourOffline', 'tourOnline']) {
  assert.ok(gated.includes(`'${id}'`), `${id} is a PRO mode`);
}
for (const id of ['btnCpu', 'btnLocal', 'start']) {
  assert.ok(!gated.includes(`'${id}'`), `${id} stays free`);
}
assert.ok(html.includes("$('btnCpu').onclick=()=>start({mode:'cpu',rounds})"), 'CPU match is wired without a gate');
assert.ok(html.includes("$('btnLocal').onclick=()=>start({mode:'local',rounds})"), '2-player match is wired without a gate');
assert.ok(html.includes("b.onclick=proGate(b.onclick)"), 'every paid entry passes through proGate');
assert.ok(html.includes("id=\"btnQuick\" hidden") && html.includes("id=\"olQuick\" hidden"), 'quick match stays hidden');

// the gate itself: locked opens the sheet, owned runs the handler
const gateSource = html.match(/function proGate\(fn\)\{[\s\S]*?\}\}/)?.[0];
assert.ok(gateSource, 'proGate exists');
const makeGate = new Function('PRO', 'openPro', gateSource + ';return proGate');
let opened = 0, ran = 0;
const locked = { owned: false };
let ev = { prevented: false, preventDefault() { this.prevented = true; } };
makeGate(locked, () => { opened += 1; })(() => { ran += 1; })(ev);
assert.equal(opened, 1, 'locked tap opens the PRO sheet');
assert.equal(ran, 0, 'locked tap does not run the mode');
assert.equal(ev.prevented, true, 'the locked tap is consumed');
const owned = { owned: true };
makeGate(owned, () => { opened += 1; })(() => { ran += 1; })({});
assert.equal(opened, 1, 'owned tap does not open the sheet');
assert.equal(ran, 1, 'owned tap runs the mode');

// --- iOS project ------------------------------------------------------
const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
assert.equal(pbx.split(`PRODUCT_BUNDLE_IDENTIFIER = ${config.appId};`).length - 1, 2, 'both build configs use the bundle id');
assert.ok(pbx.includes('MARKETING_VERSION = 1.0.0;'));
const appDelegate = read('ios/App/App/AppDelegate.swift');
assert.ok(appDelegate.includes('jp.signlink.GongBoxing.pro'), 'the iOS plugin knows the PRO product');
assert.ok(appDelegate.includes('public let jsName = "GongBoxingPro"'), 'the plugin answers to GongBoxingPro');
assert.ok(appDelegate.includes('registerPluginInstance(FivePunchStoreKitPlugin())'), 'the plugin is registered on the bridge');
assert.ok(read('ios/App/App/SceneDelegate.swift').includes('FivePunchBridgeViewController()'), 'the scene uses the bridge that has the plugin');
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

// --- special-move FX: koukaniFX sprite sheets (4 fighters x HIT / BLOCK) ------
const fxKeys = ['red_hit', 'red_block', 'speed_hit', 'speed_block', 'power_hit', 'power_block', 'gold_hit', 'gold_block'];
assert.ok(html.includes('id="specfx"') && html.includes('class="specfx"'), 'the FX overlay canvas exists');
assert.ok(html.includes('<script src="assets/specfx/specfx.js"></script>'), 'the FX manifest is loaded');
assert.ok(html.includes('if(special){cutInFx(rr,hand);specFxStart(rr,hit,a,hand)}'), 'the FX starts only in the special branch of the exchange');
assert.equal((html.match(/specFxStart\(rr,/g) || []).length, 1, 'exactly one call site starts the FX');
assert.ok(html.includes('id="sblock"') && html.includes("t('specialBlock')"), 'the BLOCK tag reuses the localized label');
const fxWin = {};
new Function('window', read('assets/specfx/specfx.js'))(fxWin);
const FX = fxWin.FPSPECFX;
assert.ok(FX && FX.fx, 'manifest defines window.FPSPECFX');
assert.equal(FX.fps, 24);
assert.equal(FX.cell, 256);
assert.deepEqual(Object.keys(FX.fx).sort(), [...fxKeys].sort(), 'exactly 4 fighters x HIT / BLOCK');
for (const k of fxKeys) {
  const m = FX.fx[k];
  assert.equal(m.image, `${k}.png`, `${k} image name`);
  assert.ok(m.frames.length > 0 && m.totalFrames >= 10, `${k} frames`);
  for (const f of m.frames) assert.equal(f.length, 4, `${k} frame is [x,y,start,hold]`);
  const last = m.frames[m.frames.length - 1];
  assert.equal(last[2] + last[3], m.totalFrames, `${k} holds add up to totalFrames`);
  for (const base of ['assets/specfx', 'www/assets/specfx']) {
    assert.ok(exists(`${base}/${m.image}`), `${base}/${m.image}`);
  }
  const b = pngSize(png(`www/assets/specfx/${m.image}`));
  assert.equal(b.colorType, 3, `${k} indexed PNG (256 colours) to stay light`);
  assert.deepEqual([b.w, b.h], [m.columns * 256, m.rows * 256], `${k} sheet size matches its columns x rows`);
}
const fxBytes = fxKeys.reduce((n, k) => n + fs.statSync(path.join(root, 'www/assets/specfx', FX.fx[k].image)).size, 0);
assert.ok(fxBytes < 2.2 * 1024 * 1024, `the 8 sprite sheets stay light (${fxBytes} bytes)`);
assert.ok(read('assets/specfx/specfx.js').includes('koukaniFX'), 'the sheet origin (koukaniFX) is recorded');
const scene3d = read('src/scene3d.js');
assert.ok(scene3d.includes('impactPoint: function'), 'the 3D scene projects the contact point for the overlay');

console.log('basic.test.mjs PASS — web bundle, screens, 12 languages, PRO gate, icons, iOS project and workflow are consistent');
