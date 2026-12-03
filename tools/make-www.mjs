// Builds www/ from the repository root.
// The game is one self-contained index.html: the artwork is inlined as data
// URIs at build time, so the browser page and the app bundle carry exactly the
// same bytes and nothing is fetched at runtime.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const www = path.join(root, 'www');

const assets = {};
for (const [key, file, mime] of [
  ['arena', 'arena.jpg', 'image/jpeg'],
  ['red', 'red.webp', 'image/webp'],
  ['speed', 'speed.webp', 'image/webp'],
  ['power', 'power.webp', 'image/webp'],
  ['gold', 'gold.webp', 'image/webp'],
  ['ref', 'ref.webp', 'image/webp'],
]) {
  assets[key] = `data:${mime};base64,` + fs.readFileSync(path.join(root, file)).toString('base64');
}

const template = fs.readFileSync(path.join(root, 'index.template.html'), 'utf8');
if (!template.includes('__ASSETS__')) throw new Error('index.template.html has no __ASSETS__ placeholder');
const three = fs.readFileSync(path.join(root, 'vendor/three.module.js'), 'utf8')
  .replace('export {', 'window.THREE = {');
const scene = fs.readFileSync(path.join(root, 'src/scene3d.js'), 'utf8');
if (!template.includes('__THREE__') || !template.includes('__SCENE3D__')) throw new Error('index.template.html has no 3D placeholders');
const html = template
  .replace('__ASSETS__', () => JSON.stringify(assets))
  .replace('__THREE__', () => three)
  .replace('__SCENE3D__', () => scene);
fs.writeFileSync(path.join(root, 'index.html'), html);

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
fs.writeFileSync(path.join(www, 'index.html'), html);

for (const file of [
  'manifest.webmanifest',
  'privacy.html',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
]) {
  fs.copyFileSync(path.join(root, file), path.join(www, file));
}

const files = fs.readdirSync(www, { recursive: true }).filter((f) => fs.statSync(path.join(www, f)).isFile());
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(www, f)).size, 0);
console.log(`Built www/ for FIVE PUNCH!! — ${files.length} files, ${(bytes / 1024).toFixed(0)} KB`);
