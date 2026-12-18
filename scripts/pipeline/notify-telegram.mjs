import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { DATA_DIR, ROOT_DIR, fetchWithTimeout, readJsonSafe } from './lib.mjs';

function loadPreviousSnapshot(relPath) {
  try {
    const raw = execFileSync('git', ['show', `HEAD:${relPath}`], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function collectVersionMap(dataset) {
  const map = new Map();
  for (const item of dataset?.items || []) {
    const cid = item.canonicalId || item.id;
    const ver = item.latestVersion || item.channels?.[0]?.version;
    if (cid && ver) {
      map.set(cid, { name: item.name || cid, version: String(ver) });
    }
  }
  return map;
}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    console.log('Skip Telegram notify: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured');
    return;
  }

  const datasets = [
    'public/data/apps/ios.json',
    'public/data/apps/android.json',
    'public/data/apps/docker.json'
  ];
  const updates = [];

  for (const rel of datasets) {
    const current = await readJsonSafe(path.join(DATA_DIR, rel.replace('public/data/', '')), null);
    const prev = loadPreviousSnapshot(rel);
    if (!current || !prev) continue;

    const prevMap = collectVersionMap(prev);
    const currMap = collectVersionMap(current);
    for (const [cid, info] of currMap.entries()) {
      const old = prevMap.get(cid);
      if (!old || old.version !== info.version) {
        updates.push(`- ${info.name} (${cid}): ${old ? old.version : 'new'} -> ${info.version}`);
      }
    }
  }

  if (updates.length === 0) {
    console.log('[notify-telegram] No version changes detected.');
    return;
  }

  const text = ['新世界 · 版本动态更新', ...updates.slice(0, 15)].join('\n');
  const res = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true
    })
  });

  if (!res.ok) {
    throw new Error(`Telegram Bot API returned HTTP ${res.status}`);
  }
  console.log(`[notify-telegram] Sent ${updates.length} version updates.`);
}

main().catch((err) => {
  console.error('[notify-telegram] failed:', err);
  process.exit(1);
});
