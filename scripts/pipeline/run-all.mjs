import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PIPELINE_DIR, ROOT_DIR, fetchWithTimeout } from './lib.mjs';

// Data steps: one failing must not discard the others' fresh data.
// Notify is best-effort only and never fails the pipeline.
const dataSteps = ['sync-ios.mjs', 'sync-docker.mjs', 'sync-android.mjs', 'sync-feed.mjs'];
const notifyStep = 'notify-telegram.mjs';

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

async function alertPartialFailure(failures) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim() || '@newworld_app';
  if (!token || failures.length === 0) return;
  const runUrl =
    process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID
      ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : '';
  const lines = [
    '新世界数据管线部分失败（其余数据已正常同步）',
    `时间：${new Date().toISOString()}`,
    ...failures.map((f) => `- ${f.script} exit ${f.status}: ${f.tail}`),
    ...(runUrl ? [`任务详情：${runUrl}`] : [])
  ];
  try {
    const res = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: lines.join('\n').slice(0, 3800), disable_web_page_preview: true })
    });
    if (!res.ok) console.error(`[run-all] Telegram alert HTTP ${res.status}`);
  } catch (err) {
    console.error('[run-all] Telegram alert failed:', err?.message || err);
  }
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
    ...results.map((r) => `- ${r.ok ? '✅' : '❌'} ${r.script}${r.ok ? '' : ` (exit ${r.status}): ${r.tail}`}`),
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
  await alertPartialFailure(failures);
}

const notify = runStep(notifyStep);
if (!notify.ok) {
  console.log(`::warning title=Pipeline notify failed::${notifyStep} exit ${notify.status}: ${notify.tail}`);
}

console.log(`[run-all] Done: ${successes.length}/${dataSteps.length} data steps ok.`);
