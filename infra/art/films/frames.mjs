// node frames.mjs <film> <outDir> <t1> <t2> ...   (scratch review: full-size JPEGs at chosen times)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const [film, out, ...times] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
await page.goto(`file://${dir}/wide.html?film=${film}`);
await page.waitForFunction(() => window.ready === true);
for (const t of times) {
  await page.evaluate((x) => window.seek(x), Number(t));
  await page.screenshot({ path: path.join(out, `${String(t).padStart(5, '0')}.jpg`), quality: 80 });
}
await browser.close();
