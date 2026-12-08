#!/usr/bin/env node
// Prepares the per-runtime OTA branches that ota-release.yml publishes. Config: ../ota-runtimes.json.
//   plan  <runtimes|all> <platform|all>   print the publish matrix as JSON
//   build <runtime> <platform>            origin/main + pinned native files -> ota/<runtime>-<platform>-from-main, force-pushed
// Pinned `paths` are synced exactly (removed, then restored from the pin ref; absent in the pin = deleted).
// `deps` are exact versions written into apps/mobile/package.json, then the lockfile is re-resolved, so
// JS-only dependency changes on main still ship while native deps stay at the store build's versions.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const config = JSON.parse(readFileSync(new URL('../ota-runtimes.json', import.meta.url), 'utf8'));

export function plan(runtimes, platform) {
  const names = runtimes === 'all' ? Object.keys(config) : runtimes.split(',').map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const runtime of names) {
    if (!config[runtime]) throw new Error(`unknown runtime ${runtime}; known: ${Object.keys(config).join(', ')}`);
    for (const p of Object.keys(config[runtime].platforms)) {
      if (platform !== 'all' && platform !== p) continue;
      const pinned = !!config[runtime].platforms[p].pin;
      out.push({ runtime, platform: p, pinned, ref: pinned ? `ota/${runtime}-${p}-from-main` : 'main' });
    }
  }
  if (!out.length) throw new Error(`nothing to publish for ${runtimes} / ${platform}`);
  return out;
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

function build(runtime, platform) {
  const rt = config[runtime];
  const { pin } = rt?.platforms?.[platform] ?? {};
  if (!pin) throw new Error(`${runtime}/${platform} has no pin (it publishes main as is)`);
  const branch = `ota/${runtime}-${platform}-from-main`;
  git('checkout', '-q', '-B', branch, 'origin/main');
  for (const path of rt.paths ?? []) {
    git('rm', '-rq', '--ignore-unmatch', '--', path);
    let inPin = true;
    try { git('cat-file', '-e', `${pin}:${path}`); } catch { inPin = false; }
    if (inPin) git('checkout', pin, '--', path);
  }
  if (Object.keys(rt.deps ?? {}).length) {
    const file = 'apps/mobile/package.json';
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    for (const [name, version] of Object.entries(rt.deps)) {
      const section = ['dependencies', 'devDependencies'].find((s) => pkg[s]?.[name]);
      if (!section) throw new Error(`${name} is no longer in ${file}; update ota-runtimes.json`);
      pkg[section][name] = version;
    }
    writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
    if (!process.env.OTA_PREP_SKIP_LOCK)
      execFileSync('pnpm', ['install', '--lockfile-only', '--ignore-scripts'], { stdio: 'inherit' });
  }
  git('add', '-A');
  try {
    git('diff', '--cached', '--quiet');
  } catch {
    git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
      'commit', '-q', '-m', `OTA pin: ${runtime} ${platform} native files from ${pin}`);
  }
  console.log(`${branch} = ${git('rev-parse', 'HEAD').trim()}`);
  if (!process.env.OTA_PREP_NO_PUSH) git('push', '--force', 'origin', `HEAD:refs/heads/${branch}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'plan') console.log(JSON.stringify(plan(a, b)));
  else if (cmd === 'build') build(a, b);
  else { console.error('usage: ota-prep.mjs plan <runtimes|all> <platform|all> | build <runtime> <platform>'); process.exit(2); }
}
