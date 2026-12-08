#!/usr/bin/env node
// Runs in ota.yml's `verify` job, between export and the approval gate. Compares this run's
// "fingerprint source" lines (printed by ota-publish.mjs --prepare in the export job) with the
// export job of the newest earlier run that published the SAME runtime + platform to production.
// Same runtime means same store binary, so the native sources must match exactly. Exits 1 on a diff.
// Env: GH_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, PLATFORM. Needs `actions: read`.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const gh = (path, ...flags) =>
  execFileSync('gh', ['api', path, ...flags], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const repo = process.env.GITHUB_REPOSITORY;
const platform = process.env.PLATFORM;
const appRoot = new URL('..', import.meta.url);
const runtime = JSON.parse(readFileSync(new URL('app.json', appRoot), 'utf8')).expo.runtimeVersion;
const ignore =
  JSON.parse(readFileSync(new URL('ota-runtimes.json', appRoot), 'utf8'))[runtime]?.ignoreSources ??
  [];

/** "fingerprint source ..." and "fingerprint runtime ..." lines of a job log, timestamps stripped. */
export function parse(log) {
  const lines = log.split('\n').map((l) =>
    l
      .replace(/\x1b\[[0-9;]*m/g, '')
      .replace(/^\S+Z /, '')
      .trim(),
  );
  return {
    runtime: lines.find((l) => l.startsWith('fingerprint runtime '))?.split(' ')[2],
    sources: lines
      .filter((l) => l.startsWith('fingerprint source ') && !ignore.some((i) => l.includes(i)))
      .sort(),
  };
}

const jobs = (runId) =>
  JSON.parse(gh(`repos/${repo}/actions/runs/${runId}/jobs?per_page=100`)).jobs;
// ota-release.yml names called jobs "<runtime> <platform> / export ...": in a run that publishes
// several runtimes, the first "export <platform>" job may belong to another runtime.
const own = process.env.RUNTIME ? `${process.env.RUNTIME} ${platform} / ` : '';
const exportJob = (js) =>
  js.find((j) => j.name.startsWith(own) && j.name.includes(`export ${platform} (`));
const prefix = (name) => (name.includes(' / ') ? name.split(' / ')[0] : '');
// Job logs carry ANSI colour codes; newer gh refuses to print them without this flag.
const logOf = (job) => gh(`repos/${repo}/actions/jobs/${job.id}/logs`, '--allow-escape-sequences');

function main() {
  const summary = (md) =>
    process.env.GITHUB_STEP_SUMMARY && appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  if (platform === 'all') {
    summary(`Fingerprint comparison skipped: platform=all. Publish per platform to get the check.`);
    console.log('::warning::platform=all: fingerprint source comparison skipped');
    return 0;
  }
  const mine = parse(logOf(exportJob(jobs(process.env.GITHUB_RUN_ID))));
  if (!mine.sources.length) {
    console.log('::error::no "fingerprint source" lines in this run\'s export log');
    return 1;
  }
  // Newest first: the called-from-ota-release runs and direct ota.yml runs.
  const runsOf = (wf) => {
    try {
      return JSON.parse(
        gh(`repos/${repo}/actions/workflows/${wf}/runs?status=completed&per_page=40`),
      ).workflow_runs;
    } catch {
      return []; // workflow not on the default branch yet
    }
  };
  const runs = ['ota.yml', 'ota-release.yml']
    .flatMap(runsOf)
    .filter((r) => String(r.id) !== process.env.GITHUB_RUN_ID)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const run of runs) {
    // A run that failed overall can still hold a runtime that published fine, so judge each export
    // by its own publish job (same "<runtime> <platform> / " prefix), not by the run's status.
    const js = jobs(run.id);
    const published = (exp) =>
      js.some(
        (j) =>
          prefix(j.name) === prefix(exp.name) &&
          j.name.includes(`publish ${platform} to production`) &&
          j.conclusion === 'success',
      );
    for (const exp of js.filter(
      (j) =>
        j.name.includes(`export ${platform} (production)`) &&
        j.conclusion === 'success' &&
        published(j),
    )) {
      const base = parse(logOf(exp));
      // Older logs carry no runtime line; their pinned branches were named ota/<runtime>-...
      const baseRuntime = base.runtime ?? run.head_branch.match(/^ota\/(native-\d+)/)?.[1];
      if (baseRuntime !== runtime || !base.sources.length) continue;
      const missing = base.sources.filter((l) => !mine.sources.includes(l));
      const extra = mine.sources.filter((l) => !base.sources.includes(l));
      const head = `Fingerprint sources ${runtime} ${platform} vs last production run ${run.id} (${run.html_url})`;
      if (!missing.length && !extra.length) {
        summary(`${head}: IDENTICAL (${mine.sources.length} sources).`);
        console.log(`${head}: identical`);
        return 0;
      }
      const show = (l, sign) =>
        l
          .slice(0, 40)
          .map((x) => `${sign} ${x}`)
          .join('\n');
      const diff = [show(missing, '-'), show(extra, '+')].filter(Boolean).join('\n');
      summary(`${head}: DIFFERENT. Do not approve until explained.\n\`\`\`diff\n${diff}\n\`\`\``);
      console.log(`::error::${head}: DIFFERENT\n${diff}`);
      return 1;
    }
  }
  summary(
    `No earlier production run for ${runtime} ${platform} to compare with. Compare by hand before approving.`,
  );
  console.log(`::warning::no baseline production run for ${runtime} ${platform}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main());
