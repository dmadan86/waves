// Usage: CHROME=<chrome binary> node xclip.mjs spec.json   (one spec or an array)
// spec: {id, out, h?:1350|1920, hook:["card *keyword* text",...], caption:"Say it. *Split* done.", footage:{src,start,crop?:[x,y,w,h]}, url}
// 8 s, 30 fps: one full-screen card per hook line (0.9-1.2 s each), then the real app footage cropped to the phone, then a 1 s end card.
import { chromium } from '/Users/in45889244/madan/baaki/node_modules/playwright/index.mjs';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const dir = path.dirname(new URL(import.meta.url).pathname);
const specs = [].concat(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
const FPS = 30;
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
for (const spec of specs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xclip-'));
  const f = spec.footage, [cx, cy, cw, ch] = f.crop || [542, 130, 508, 760];
  spec.frameDir = 'file://' + tmp;
  const p = await b.newPage({ viewport: { width: 1080, height: spec.h || 1350 } });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.addInitScript(s => { window.SPEC = s }, spec);
  await p.goto('file://' + dir + '/xclip.html');
  await p.waitForFunction(() => window.ready === true);
  const plan = await p.evaluate(() => window.PLAN);
  execFileSync('ffmpeg', ['-v','error','-y','-ss',String(f.start ?? 2),'-t',String(plan.frames / FPS + 0.1),'-i',f.src,'-vf',`crop=${cw}:${ch}:${cx}:${cy},scale=666:996:flags=lanczos,fps=${FPS}`,'-q:v','3',tmp+'/%04d.jpg']);
  const wav = tmp + '/bed.wav'; execFileSync('node', [dir + '/xclip-audio.mjs', wav, JSON.stringify(plan)]);
  const out = path.resolve(spec.out); fs.mkdirSync(path.dirname(out), { recursive: true });
  const ff = spawn('ffmpeg', ['-v','error','-y','-f','image2pipe','-framerate','30','-i','-','-i',wav,'-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-profile:v','high','-preset','slow','-crf','21','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-af','loudnorm=I=-18:TP=-2:LRA=7','-ar','44100','-c:a','aac','-b:a','128k','-shortest','-movflags','+faststart',out], { stdio: ['pipe','inherit','inherit'] });
  const N = Math.round(FPS * plan.total);
  for (let i = 0; i < N; i++) {
    const t = i / FPS;
    await p.evaluate(k => window.setFrame(k), Math.min(plan.frames, Math.max(1, Math.round((t - plan.payStart) * FPS) + 1)));
    await p.evaluate(x => window.seek(x), t);
    const buf = await p.screenshot({ type: 'png' });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r));
  await p.close(); fs.rmSync(tmp, { recursive: true });
  console.log(spec.id, out, (fs.statSync(out).size / 1e6).toFixed(1) + ' MB');
}
await b.close();
