import path from 'node:path';
import {
  DATA_DIR,
  fetchWithTimeout,
  readJsonSafe,
  writeJsonPretty
} from './lib.mjs';

const REQUEST_HEADERS = {
  'User-Agent': 'NewWorldLinkChecker/1.3 (+https://github.com/capbeard/newworld)',
  Accept: '*/*'
};

function parseLimitArg(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--limit' && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (Number.isFinite(n) && n > 0) return Math.floor(n);
    }
    if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isFinite(n) && n > 0) return Math.floor(n);
    }
  }
  return Infinity;
}

async function probeUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) {
    return { status: 'broken', httpCode: 0, reason: 'non-https' };
  }

  try {
    const headRes = await fetchWithTimeout(
      url,
      { method: 'HEAD', redirect: 'follow', headers: REQUEST_HEADERS },
      8000
    );
    if (headRes.status >= 200 && headRes.status < 400) {
      return { status: 'ok', httpCode: headRes.status };
    }
    if (headRes.status !== 403 && headRes.status !== 405 && headRes.status !== 501) {
      if (headRes.status === 404 || headRes.status === 410) {
        return { status: 'broken', httpCode: headRes.status };
      }
      return { status: 'unknown', httpCode: headRes.status };
    }
  } catch {
    // Fall through to ranged GET probe
  }

  try {
    const getRes = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        redirect: 'follow',
        headers: { ...REQUEST_HEADERS, Range: 'bytes=0-0' }
      },
      9000
    );
    if (getRes.body && typeof getRes.body.cancel === 'function') {
      await getRes.body.cancel().catch(() => {});
    }
    if (getRes.status >= 200 && getRes.status < 400) {
      return { status: 'ok', httpCode: getRes.status };
    }
    if (getRes.status === 404 || getRes.status === 410) {
      return { status: 'broken', httpCode: getRes.status };
    }
    return { status: 'unknown', httpCode: getRes.status };
  } catch {
    return { status: 'unknown', httpCode: 0, reason: 'network' };
  }
}

async function main() {
  const limit = parseLimitArg(process.argv.slice(2));
  const dryRun = process.argv.includes('--dry-run');
  const targets = [
    path.join(DATA_DIR, 'apps', 'ios.json'),
    path.join(DATA_DIR, 'apps', 'android.json')
  ];

  const loaded = [];
  const tasks = [];

  for (const filePath of targets) {
    const doc = await readJsonSafe(filePath);
    if (!doc || !Array.isArray(doc.items)) continue;
    loaded.push({ filePath, doc, dirty: false });

    for (const app of doc.items) {
      if (!Array.isArray(app.channels)) continue;
      for (const ch of app.channels) {
        if (!ch || typeof ch.url !== 'string') continue;
        tasks.push({
          fileRef: loaded[loaded.length - 1],
          appName: app.name,
          channel: ch,
          checkedAtMs: ch.lastCheckedAt ? Date.parse(ch.lastCheckedAt) || 0 : 0
        });
      }
    }
  }

  tasks.sort((a, b) => a.checkedAtMs - b.checkedAtMs);
  const selected = tasks.slice(0, limit);
  const nowIso = new Date().toISOString();

  let okCount = 0;
  let brokenCount = 0;
  let unknownCount = 0;

  for (let i = 0; i < selected.length; i += 6) {
    const batch = selected.slice(i, i + 6);
    const results = await Promise.all(batch.map((t) => probeUrl(t.channel.url)));
    for (let j = 0; j < batch.length; j += 1) {
      const task = batch[j];
      const res = results[j];
      if (res.status === 'ok') {
        okCount += 1;
        if (task.channel.status !== 'ok') task.fileRef.dirty = true;
        task.channel.status = 'ok';
        task.channel.lastCheckedAt = nowIso;
      } else if (res.status === 'broken') {
        brokenCount += 1;
        if (task.channel.status !== 'broken') task.fileRef.dirty = true;
        task.channel.status = 'broken';
        task.channel.lastCheckedAt = nowIso;
        console.log(`[check-links] broken (${res.httpCode}): ${task.appName} -> ${task.channel.url}`);
      } else {
        unknownCount += 1;
      }
    }
  }

  if (!dryRun) {
    for (const entry of loaded) {
      if (entry.dirty) {
        await writeJsonPretty(entry.filePath, entry.doc);
      }
    }
  }

  console.log(
    `[check-links] checked ${selected.length}/${tasks.length} channels: ok=${okCount}, broken=${brokenCount}, transient=${unknownCount}${dryRun ? ' (dry-run)' : ''}`
  );
}

main().catch((err) => {
  console.error('[check-links] failed:', err);
  process.exit(1);
});
