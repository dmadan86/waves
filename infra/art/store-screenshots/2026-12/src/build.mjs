// Builds frameN.html from frames.json + shots/N.png, then renders every size with Playwright.
// usage: node build.mjs   (run from this folder; needs playwright from the repo root node_modules)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/Users/in45889244/madan/baaki/package.json');
const { chromium } = require('playwright');
const here = new URL('.', import.meta.url).pathname;
const out = here + '../';
const frames = JSON.parse(readFileSync(here + 'frames.json', 'utf8'));

const page = (f, i, H) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{--brand:#0A66C2;--ink:#0B2545;--sub:#3F5878;--tint:#BBD7F5;--bg1:#F6FAFF;--bg2:#DCEBFB;--blob:#C9DFF7;--ok:#16A34A}
*{box-sizing:border-box;margin:0}
html,body{width:1080px;height:${H}px;overflow:hidden}
body{position:relative;background:linear-gradient(180deg,var(--bg1) 0%,var(--bg2) 100%);font-family:'Inter',sans-serif}
.blob{position:absolute;border-radius:50%;background:var(--blob);opacity:.7}
.head{position:absolute;left:0;right:0;top:0;height:${H - 1280 - 20}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 40px}
h1{font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:${f.size || 112}px;line-height:1.1;letter-spacing:-2px;color:var(--ink)}
h1 .hl{background:linear-gradient(transparent 66%,var(--tint) 66%,var(--tint) 94%,transparent 94%);border-radius:10px;padding:0 10px}
.sub{margin-top:44px;font-size:44px;font-weight:400;color:var(--sub)}
.phone{position:absolute;left:150px;top:${H - 1280}px;width:780px;height:1720px;border-radius:92px;background:#1B2430;padding:16px;box-shadow:0 40px 90px rgba(11,37,69,.28),0 0 0 3px #0E1520}
.phone .scr{width:748px;height:1664px;border-radius:78px;overflow:hidden;background:#fff}
.phone img{display:block;width:748px;height:auto}
.chip{position:absolute;background:#fff;border-radius:34px;box-shadow:0 22px 50px rgba(11,37,69,.22);display:flex;align-items:center;gap:26px;padding:26px 40px 26px 30px;font-family:'Plus Jakarta Sans',sans-serif;color:var(--ink)}
.chip .tick{flex:none;width:84px;height:84px;border-radius:50%;background:var(--ok);display:flex;align-items:center;justify-content:center}
.chip .tick svg{width:46px;height:46px}
.chip b{display:block;font-weight:800;font-size:52px;line-height:1.1;letter-spacing:-1px}
.chip span{display:block;font-weight:500;font-size:36px;color:var(--sub);margin-top:4px}
.pills{position:absolute;left:0;right:0;top:${H - 1280 - 62}px;display:flex;justify-content:center;gap:18px}
.pill{background:#fff;border-radius:40px;padding:16px 34px;font-family:'Plus Jakarta Sans',sans-serif;font-weight:700;font-size:36px;color:var(--ink);box-shadow:0 10px 30px rgba(11,37,69,.18)}
</style></head><body>
<div class="blob" style="width:760px;height:760px;right:-300px;top:${H - 1280 + 340}px"></div>
<div class="blob" style="width:380px;height:380px;left:-190px;top:${H - 1280 + 900}px;opacity:.45"></div>
<div class="head"><h1>${f.h1}</h1><div class="sub">${f.sub}</div></div>
${f.pills ? `<div class="pills">${f.pills.map((p) => `<div class="pill">${p}</div>`).join('')}</div>` : ''}
<div class="phone"><div class="scr"><img src="shots/${i + 1}.png"></div></div>
${f.chip ? `<div class="chip" style="${f.chip.pos}"><div class="tick"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div><div><b>${f.chip.t1}</b>${f.chip.t2 ? `<span>${f.chip.t2}</span>` : ''}</div></div>` : ''}
</body></html>`;

const sizes = [['play', 1080, 1920], ['ios-69', 1290, 2796], ['ios-65', 1242, 2688]];
const b = await chromium.launch();
for (const [dir] of sizes) mkdirSync(out + dir, { recursive: true });
for (const [dir, W, Hpx] of sizes) {
  const H = Math.round((1080 * Hpx) / W);
  const ctx = await b.newContext({ viewport: { width: 1080, height: H }, deviceScaleFactor: W / 1080 });
  const p = await ctx.newPage();
  for (const [i, f] of frames.entries()) {
    writeFileSync(here + `frame${i + 1}.html`, page(f, i, 1920)); // source copy (Play geometry)
    writeFileSync(here + `.render.html`, page(f, i, H));
    await p.goto('file://' + here + '.render.html');
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(400);
    await p.screenshot({ path: out + `${dir}/${i + 1}.png` });
  }
  await ctx.close();
}
// README strip: six Play frames, 300px wide each
const ctx = await b.newContext({ viewport: { width: 1800, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const imgs = frames.map((_, i) => `<img src="file://${out}play/${i + 1}.png" style="width:300px;display:block">`).join('');
await p.setContent(`<body style="margin:0;display:flex;width:1800px;background:#fff">${imgs}</body>`);
await p.waitForTimeout(500);
await p.screenshot({ path: out + 'readme-strip.png', clip: { x: 0, y: 0, width: 1800, height: 1600 }, fullPage: true });
await b.close();
