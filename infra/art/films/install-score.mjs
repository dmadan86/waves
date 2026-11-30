// node install-score.mjs <out.wav>   Score for the install film, synthesized here (no samples).
// A quiet 100 BPM pad and plucks, a whoosh on every scene cut and a click on every press.
// Cut and press times are read from install.js itself, so picture and sound cannot drift.
// render.mjs loudness-normalizes it to -14 LUFS when it muxes it in.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(dir, 'install.js'), 'utf8'), ctx);
const { HITS, CUTS, DUR } = ctx.window;

const SR = 48000,
  N = Math.round(SR * DUR),
  BEAT = 0.6;
const L = new Float32Array(N),
  R = new Float32Array(N);
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(2160);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const add = (i, l, r = l) => {
  if (i >= 0 && i < N) {
    L[i] += l;
    R[i] += r;
  }
};

// Pad: C – Am – F – G, one chord per 4 bars of 4 beats, soft attack and release.
const CHORDS = [
  [48, 55, 64, 67],
  [45, 52, 60, 64],
  [41, 48, 57, 60],
  [43, 50, 59, 62],
];
const BAR = BEAT * 4;
for (let c = 0; c * BAR * 2 < DUR; c++) {
  const notes = CHORDS[c % 4],
    t0 = c * BAR * 2,
    len = BAR * 2 + 0.4;
  for (const [k, m] of notes.entries()) {
    const f = hz(m),
      detune = 1 + (k - 1.5) * 0.0015;
    for (let i = 0; i < len * SR; i++) {
      const t = i / SR;
      const env = Math.min(1, t / 0.6) * Math.min(1, (len - t) / 0.6);
      const s = 0.6 * Math.sin(2 * Math.PI * f * detune * t) + 0.25 * Math.sin(4 * Math.PI * f * t);
      add(Math.round((t0 + t) * SR), s * env * 0.03 * (k % 2 ? 0.8 : 1), s * env * 0.03);
    }
  }
  // Plucks on each beat: chord tones an octave up, decaying fast.
  for (let b = 0; b < 8; b++) {
    const f = hz(notes[(b * 3) % 4] + 12),
      at = t0 + b * BEAT;
    if (at > DUR - 3) break;
    for (let i = 0; i < 0.5 * SR; i++) {
      const t = i / SR,
        s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 9) * 0.035;
      add(Math.round((at + t) * SR), s * (b % 2 ? 0.7 : 1), s * (b % 2 ? 1 : 0.7));
    }
  }
}
// Whoosh: filtered noise swelling into each cut.
for (const c of CUTS) {
  let lp = 0;
  for (let i = 0; i < 0.5 * SR; i++) {
    const t = i / SR,
      k = 0.05 + 0.25 * Math.sin((Math.PI * t) / 0.5);
    lp += k * (rnd() * 2 - 1 - lp);
    add(Math.round((c - 0.3 + t) * SR), lp * Math.sin((Math.PI * t) / 0.5) * 0.12);
  }
}
// Click on each press: a short tick plus a soft body.
for (const h of HITS) {
  for (let i = 0; i < 0.08 * SR; i++) {
    const t = i / SR;
    const s =
      (Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-t * 120) +
        Math.sin(2 * Math.PI * 300 * t) * Math.exp(-t * 40) * 0.6) *
      0.12;
    add(Math.round((h + t) * SR), s);
  }
}
// Fade the last 2 s.
for (let i = 0; i < N; i++) {
  const g = Math.min(1, (DUR - i / SR) / 2);
  L[i] *= g;
  R[i] *= g;
}

const out = Buffer.alloc(44 + N * 4);
out.write('RIFF', 0);
out.writeUInt32LE(36 + N * 4, 4);
out.write('WAVEfmt ', 8);
out.writeUInt32LE(16, 16);
out.writeUInt16LE(1, 20);
out.writeUInt16LE(2, 22);
out.writeUInt32LE(SR, 24);
out.writeUInt32LE(SR * 4, 28);
out.writeUInt16LE(4, 32);
out.writeUInt16LE(16, 34);
out.write('data', 36);
out.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
  out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
}
fs.writeFileSync(process.argv[2], out);
console.log(process.argv[2], `${HITS.length} presses, ${CUTS.length} cuts`);
