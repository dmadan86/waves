/**
 * Renders one loop of the Ocean Manta's own fin stroke into a sprite sheet for the small Ask mark,
 * with the same scene the mic screen uses (lib/voice/mantaRunner), so a home screen shows real fins
 * without running 3D. Re-run when the model or camera changes, then update SHEET in
 * components/personal/AskCard.tsx from the printed sizes:
 *   node scripts/render-manta-strip.mjs   (needs Google Chrome and cwebp)
 * The watch apps' sheet (Apple loads the same one as HEIC, targets/watch/assets) is the same stroke seen head-on from above, so it sits level and centred, one frame 360 px wide:
 *   node scripts/render-manta-strip.mjs assets/mascot/manta/fin-stroke-top.webp 360 0,4,-3.9 120
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(import.meta.dirname, '..');
const rootRequire = createRequire(join(root, '../../package.json'));
const load = (name) => {
  try {
    return require(name);
  } catch {
    return rootRequire(name);
  }
};
const { chromium } = load('playwright-core');
const { buildSync } = load('esbuild');

const [outFile = 'assets/mascot/manta/fin-stroke.webp', outWidth = '168', camera, frames = '24'] =
  process.argv.slice(2);
const FRAMES = Number(frames);
const COLS = Math.min(8, FRAMES / 4); // a watch cannot draw a sheet wider than 4096 px
const OUT_W = Number(outWidth); // one frame; 168 is 3x of the card's mark
const VIEW = OUT_W > 200 ? [1200, 1000] : [480, 336];

const entry = `
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CAMERA, createMantaRunner } from './src/lib/voice/mantaRunner';
const from = ${JSON.stringify(camera?.split(',').map(Number) ?? null)};
if (from) CAMERA.position.splice(0, 3, ...from);
window.render = async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(bytes, '', ok, no));
  gltf.scene.rotation.y = Math.PI;
  const clip = gltf.animations[0];
  let at = 0;
  // The clip is stepped by hand, so the last frame meets the first.
  class Mixer extends THREE.AnimationMixer {
    update() { this._actions.forEach((a) => (a.time = 0)); return super.update(at); }
  }
  const [w, h] = ${JSON.stringify(VIEW)};
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
  let next = null;
  await new Promise((ok, no) => {
    const r = createMantaRunner(
      { three: { ...THREE, AnimationMixer: Mixer }, loadModel: async () => gltf,
        raf: (cb) => { next = cb; return 1; }, caf: () => { next = null; } },
      { gl, getLevel: () => 0.6, onFail: no, onFirstFrame: ok });
    r.setMood('listening');
  });
  await new Promise((r) => setTimeout(r, 50));
  let t = 0;
  // Settle the posture and level, then freeze the clock and step only the fins.
  for (let i = 0; i < 14; i++) next((t += 65));
  const out = [];
  for (let i = 0; i < ${FRAMES}; i++) {
    at = (clip.duration * i) / ${FRAMES};
    next((t += 1));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(canvas, 0, 0);
    out.push(c);
  }
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (const c of out) {
    const d = c.getContext('2d').getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  x0 -= 4; y0 -= 4; x1 += 5; y1 += 5;
  const fw = ${OUT_W}, fh = Math.round((fw * (y1 - y0)) / (x1 - x0));
  const sheet = document.createElement('canvas');
  sheet.width = fw * ${COLS}; sheet.height = fh * ${FRAMES / COLS};
  const g = sheet.getContext('2d'); g.imageSmoothingQuality = 'high';
  out.forEach((c, i) => g.drawImage(c, x0, y0, x1 - x0, y1 - y0, (i % ${COLS}) * fw, Math.floor(i / ${COLS}) * fh, fw, fh));
  return { png: sheet.toDataURL('image/png').split(',')[1], fw, fh, clip: clip.duration, box: [x0, y0, x1, y1] };
};`;
const js = buildSync({
  stdin: { contents: entry, resolveDir: root, loader: 'ts' },
  bundle: true,
  write: false,
  format: 'iife',
}).outputFiles[0].text;

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e));
  await page.addScriptTag({ content: js });
  const glb = readFileSync(join(root, 'assets/mascot/manta/ocean-manta.glb')).toString('base64');
  const { png, ...info } = await page.evaluate((b) => window.render(b), glb);
  const tmp = join(mkdtempSync(join(tmpdir(), 'manta-')), 'sheet.png');
  writeFileSync(tmp, Buffer.from(png, 'base64'));
  execFileSync('cwebp', ['-quiet', '-q', '86', '-alpha_q', '95', tmp, '-o', join(root, outFile)]);
  console.log({ ...info, cols: COLS, frames: FRAMES });
} finally {
  await browser.close();
}
