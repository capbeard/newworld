import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  fetchGitHubMetrics,
  readJsonSafe,
  writeJsonPretty
} from './lib.mjs';

async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  if (!cfg || !Array.isArray(cfg.android)) {
    throw new Error('Invalid sources.config.json android section');
  }

  const targetPath = path.join(DATA_DIR, 'apps', 'android.json');
  const existing = await readJsonSafe(targetPath, { items: [] });
  const prevMap = new Map(
    (Array.isArray(existing?.items) ? existing.items : []).map((item) => [item.canonicalId, item])
  );

  const nowIso = new Date().toISOString();
  const nextItems = [];
  let syncedCount = 0;

  for (const spec of cfg.android) {
    const prev = prevMap.get(spec.canonicalId) || {};
    const prevChannel = Array.isArray(prev.channels) ? prev.channels[0] : null;
    const gh = await fetchGitHubMetrics(spec.githubOwnerRepo, 'apk');
    if (gh && typeof gh.stars === 'number') syncedCount += 1;

    const url =
      gh?.assetUrl ||
      gh?.releaseUrl ||
      prevChannel?.url ||
      `https://github.com/${spec.githubOwnerRepo}/releases`;
    const isApk = /\.apk($|\?)/i.test(url);
    const version = gh?.latestVersion || prev.latestVersion || prevChannel?.version;
    const updatedAt = gh?.updatedAt || prev.updatedAt || nowIso;

    nextItems.push({
      canonicalId: spec.canonicalId,
      platform: 'android',
      name: spec.name,
      bundleId: spec.bundleId,
      summary: spec.summary,
      category: spec.category,
      // Android side strictly has no editorial picks or official endorsement
      featured: false,
      isOfficial: true,
      ...(typeof gh?.stars === 'number'
        ? { stars: gh.stars }
        : typeof prev.stars === 'number'
          ? { stars: prev.stars }
          : {}),
      updatedAt,
      ...(version ? { latestVersion: version } : {}),
      minOsVersion: spec.minOsVersion,
      channels: [
        {
          kind: 'official',
          action: isApk ? 'apk' : 'page',
          label: isApk ? 'GitHub 官方发布' : 'GitHub Releases 列表',
          url,
          releaseUrl: gh?.releaseUrl || prevChannel?.releaseUrl || `https://github.com/${spec.githubOwnerRepo}/releases`,
          ...(version ? { version } : {}),
          releasedAt: updatedAt,
          ...(typeof gh?.assetSize === 'number'
            ? { sizeBytes: gh.assetSize }
            : typeof prevChannel?.sizeBytes === 'number'
              ? { sizeBytes: prevChannel.sizeBytes }
              : {}),
          lastCheckedAt: nowIso,
          status: 'ok'
        }
      ]
    });
  }

  const payload = {
    version: 3,
    updatedAt: nowIso,
    items: nextItems
  };

  await writeJsonPretty(targetPath, payload);
  console.log(`[sync-android] wrote ${nextItems.length} Android apps (GitHub synced: ${syncedCount})`);
}

main().catch((err) => {
  console.error('[sync-android] failed:', err);
  process.exit(1);
});
