// Branded "scan to download" QR codes for posters, flyers and table tents.
//
//   pnpm --filter @waves/website qr            # regenerate every file, then decode each PNG
//   pnpm --filter @waves/website qr -- --check # only decode the committed PNGs
//
// Error correction H, black on white, 4-module quiet zone, the Waves mark in
// the centre on a white rounded backing that covers at most 20% of the width.
// Every PNG is decoded back with jsQR (at full size and at a small, phone-like
// size); the run fails if any of them does not read back as its exact URL.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
// The tools are devDependencies of the website package.
const require = createRequire(join(root, 'website', 'package.json'));
const QRCode = require('qrcode');
const sharp = require('sharp');
const jsQR = require('jsqr');

/** Production marketing domain: `site.url` in website/src/lib/site.ts. */
const BASE = 'https://wavs.co.in/get';
const SOURCES = ['restaurant', 'bikers', 'instagram', 'flyer', 'college', 'that-one-friend'];
const QUIET = 4;
const LOGO_SHARE = 0.2; // backing width as a share of the whole image, quiet zone included
const PNG_SIZE = 2048;

const codes = [
  { file: 'waves-get', url: BASE },
  ...SOURCES.map((s) => ({ file: `waves-get-${s}`, url: `${BASE}?s=${s}` })),
];

/** The app icon (website/public/brand/waves-mark.svg), inner markup only. */
const mark = readFileSync(join(root, 'website', 'public', 'brand', 'waves-mark.svg'), 'utf8')
  .replace(/^<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '');

function qrSvg(url) {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'H' });
  const n = qr.modules.size;
  const total = n + QUIET * 2;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.modules.get(y, x)) continue;
      let run = 1;
      while (x + run < n && qr.modules.get(y, x + run)) run++;
      d += `M${x + QUIET} ${y + QUIET}h${run}v1h-${run}z`;
      x += run - 1;
    }
  }
  // Whole modules, centred on the grid, so no module is left half-covered.
  let backing = Math.floor(total * LOGO_SHARE);
  if ((total - backing) % 2) backing -= 1;
  const pad = backing * 0.12;
  const logo = backing - pad * 2;
  const at = (total - backing) / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${PNG_SIZE}" height="${PNG_SIZE}" shape-rendering="crispEdges">
<title>Waves: scan to download (${url})</title>
<rect width="${total}" height="${total}" fill="#fff"/>
<path fill="#000" d="${d}"/>
<rect x="${at}" y="${at}" width="${backing}" height="${backing}" rx="${backing * 0.22}" fill="#fff" shape-rendering="geometricPrecision"/>
<svg x="${at + pad}" y="${at + pad}" width="${logo}" height="${logo}" viewBox="0 0 1024 1024" shape-rendering="geometricPrecision">${mark}</svg>
</svg>
`;
  return { svg, version: qr.version, modules: n, coverage: backing / total };
}

async function decode(png, size) {
  const { data, info } = await sharp(png)
    .resize(size, size, { kernel: 'nearest' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

const check = process.argv.includes('--check');
mkdirSync(here, { recursive: true });
let failed = 0;
for (const { file, url } of codes) {
  const pngPath = join(here, `${file}.png`);
  let note = '';
  if (!check) {
    const { svg, version, modules, coverage } = qrSvg(url);
    if (coverage > LOGO_SHARE + 1e-9) throw new Error(`${file}: logo covers ${coverage}`);
    writeFileSync(join(here, `${file}.svg`), svg);
    await sharp(Buffer.from(svg)).resize(PNG_SIZE, PNG_SIZE).png().toFile(pngPath);
    note = ` v${version} ${modules}x${modules}, logo ${(coverage * 100).toFixed(0)}% wide`;
  }
  const png = readFileSync(pngPath);
  for (const size of [PNG_SIZE, 300]) {
    const got = await decode(png, size);
    if (got !== url) {
      failed++;
      console.error(`FAIL ${file}.png at ${size}px: read ${JSON.stringify(got)}, want ${url}`);
    }
  }
  console.log(`${failed ? '?' : 'ok'} ${file}  ${url}${note}`);
}
if (failed) {
  console.error(`${failed} decode failure(s)`);
  process.exit(1);
}
console.log(`all ${codes.length} codes decode back to their URLs`);
