import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  fetchJsonSafe,
  readJsonSafe,
  writeJsonPretty
} from './lib.mjs';

/** Sync real versionDate from upstream public lcsign.json into public/data/apps/ios.json. */
async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  const upstreamUrl = cfg?.iosUpstreamUrl;
  if (!upstreamUrl) {
    console.log('[sync-ios] Skip: iosUpstreamUrl not set in sources.config.json');
    return;
  }

  const iosPath = path.join(DATA_DIR, 'apps', 'ios.json');
  const localIos = await readJsonSafe(iosPath, null);
  if (!localIos || !Array.isArray(localIos.items)) {
    throw new Error('Invalid local public/data/apps/ios.json');
  }

  const upstream = await fetchJsonSafe(upstreamUrl);
  const upstreamApps = Array.isArray(upstream?.apps) ? upstream.apps : [];
  if (upstreamApps.length === 0) {
    console.log('[sync-ios] Upstream returned empty apps list, keeping local ios.json intact.');
    return;
  }

  const byBundle = new Map();
  const byName = new Map();
  for (const app of upstreamApps) {
    if (!app || typeof app !== 'object') continue;
    const bid = typeof app.bundleIdentifier === 'string' ? app.bundleIdentifier.trim() : '';
    const name = typeof app.name === 'string' ? app.name.trim().toLowerCase() : '';
    const date =
      (typeof app.versionDate === 'string' && app.versionDate.trim()) ||
      (Array.isArray(app.versions) && typeof app.versions[0]?.date === 'string'
        ? app.versions[0].date.trim()
        : '');
    const ver =
      (typeof app.version === 'string' && app.version.trim()) ||
      (Array.isArray(app.versions) && typeof app.versions[0]?.version === 'string'
        ? app.versions[0].version.trim()
        : '');

    const info = { date, ver };
    if (bid) byBundle.set(bid, info);
    if (name) byName.set(name, info);
  }

  let matchedCount = 0;
  const nextItems = localIos.items.map((item) => {
    const bid = typeof item.bundleId === 'string' ? item.bundleId.trim() : '';
    const cid = typeof item.canonicalId === 'string' ? item.canonicalId.replace(/^ios:/, '') : '';
    const nameKey = typeof item.name === 'string' ? item.name.trim().toLowerCase() : '';

    const hit = byBundle.get(bid) || byBundle.get(cid) || byName.get(nameKey);
    if (!hit || !hit.date) return item;

    matchedCount += 1;
    const channels = Array.isArray(item.channels)
      ? item.channels.map((ch, idx) =>
          idx === 0
            ? {
                ...ch,
                ...(hit.ver ? { version: hit.ver } : {}),
                releasedAt: hit.date
              }
            : ch
        )
      : item.channels;

    return {
      ...item,
      ...(hit.ver ? { latestVersion: hit.ver } : {}),
      versionDate: hit.date,
      updatedAt: hit.date,
      channels
    };
  });

  await writeJsonPretty(iosPath, {
    ...localIos,
    updatedAt: new Date().toISOString(),
    items: nextItems
  });

  console.log(`[sync-ios] matched & updated versionDate on ${matchedCount}/${nextItems.length} iOS apps`);
}

main().catch((err) => {
  console.error('[sync-ios] failed:', err);
  process.exit(1);
});
