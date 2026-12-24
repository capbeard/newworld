import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PIPELINE_DIR, ROOT_DIR } from './lib.mjs';

// Data steps: one failing must not discard the other's fresh data.
const dataSteps = ['sync-ios.mjs', 'sync-android.mjs'];

function runStep(script) {
  console.log(`\n==> Running ${script}`);
  const res = spawnSync('node', [path.join(PIPELINE_DIR, script)], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  const ok = res.status === 0;
  const tail = `${res.stdout || ''}\n${res.stderr || ''}`
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(-6)
    .join(' | ')
    .slice(0, 600);
  return { script, ok, status: res.status, tail };
}

const results = dataSteps.map(runStep);
const failures = results.filter((r) => !r.ok);
const successes = results.filter((r) => r.ok);

for (const f of failures) {
  console.log(`::warning title=Pipeline step failed::${f.script} exit ${f.status}: ${f.tail}`);
}

if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [
    '## Pipeline step results',
    '',
    ...results.map((r) => `- ${r.ok ? '[OK]' : '[FAIL]'} ${r.script}${r.ok ? '' : ` (exit ${r.status}): ${r.tail}`}`),
    ''
  ].join('\n');
  try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md); } catch {}
}

if (successes.length === 0) {
  console.error('[run-all] All data steps failed, failing the pipeline.');
  process.exit(1);
}

if (failures.length > 0) {
  console.log(`[run-all] Partial failure: ${failures.map((f) => f.script).join(', ')}; continuing with ${successes.length} successful step(s).`);
}

console.log(`[run-all] Done: ${successes.length}/${dataSteps.length} data steps ok.`);
