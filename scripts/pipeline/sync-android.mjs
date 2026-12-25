import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  classifyAppCategoryNode,
  fetchGitHubBatchRepos,
  fetchGitHubLatestReleaseOnly,
  readJsonSafe,
  sleep,
  stripEmoji,
  writeCatalogWithSplitNotes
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
  const repoList = cfg.android.map((s) => s.githubOwnerRepo).filter(Boolean);
  const ghBatch = await fetchGitHubBatchRepos(repoList, 8);

  // When running with GITHUB_TOKEN in CI, enrich all .apk direct release links.
  // Locally without token, enrich items missing a version up to 16 calls to avoid 60/hr limit.
  const hasToken = Boolean(process.env.GITHUB_TOKEN);
  let releaseCalls = 0;
  const maxLocalReleaseCalls = 16;

  const nextItems = [];
  let starsSynced = 0;
  let apkSynced = 0;

  for (const spec of cfg.android) {
    const prev = prevMap.get(spec.canonicalId) || {};
    const prevChannel = Array.isArray(prev.channels) ? prev.channels[0] : null;
    const ghRepo = ghBatch.get(String(spec.githubOwnerRepo || '').toLowerCase());

    let rel = null;
    const bilingualStale =
      /English\s*\|\s*简体中文|^\s*#{1,3}\s*English\b|###\s*English\s*\/|\*\*目录\s*\/\s*Contents\*\*/im.test(
        String(prev.releaseNotes || '')
      );
    const hasLegacy32BitApk = /(?:arm32v7|arm32|armeabi-v7a|armeabi|armv7|x86)\.apk($|\?)/i.test(
      String(prevChannel?.url || '')
    );
    const needRelease =
      hasToken ||
      bilingualStale ||
      hasLegacy32BitApk ||
      ((!prev.latestVersion || !prevChannel?.sizeBytes || !prev.releaseNotes || typeof prev.heatScore !== 'number') &&
        releaseCalls < maxLocalReleaseCalls);
    if (spec.githubOwnerRepo && needRelease) {
      rel = await fetchGitHubLatestReleaseOnly(spec.githubOwnerRepo, 'apk');
      releaseCalls += 1;
      if (hasToken && releaseCalls % 8 === 0) await sleep(200);
    }

    const stars = typeof ghRepo?.stars === 'number'
      ? ghRepo.stars
      : typeof prev.stars === 'number'
        ? prev.stars
        : undefined;
    if (typeof stars === 'number') starsSynced += 1;

    const url =
      rel?.assetUrl ||
      rel?.releaseUrl ||
      prevChannel?.url ||
      `https://github.com/${spec.githubOwnerRepo}/releases`;
    const isApk = /\.apk($|\?)/i.test(url);
    if (isApk) apkSynced += 1;

    const version = (() => {
      if (rel?.assetUrl && rel?.latestVersion) return rel.latestVersion;
      if (!isApk && rel?.latestVersion) return rel.latestVersion;
      const m = url.match(/\/releases\/download\/([^/]+)\//i);
      if (m && m[1]) {
        const decoded = (() => {
          try {
            return decodeURIComponent(m[1]).trim();
          } catch {
            return m[1].trim();
          }
        })();
        if (/\d/.test(decoded) && !/^(?:alpha|beta|nightly|latest|canary|edge|dev)$/i.test(decoded)) {
          return decoded.replace(/^v/i, '');
        }
      }
      return rel?.latestVersion || prev.latestVersion || prevChannel?.version;
    })();
    const updatedAt = rel?.publishedAt || rel?.updatedAt || ghRepo?.pushedAt || prev.versionDate || prev.updatedAt || nowIso;
    const releaseNotes = rel?.releaseNotes || prev.releaseNotes || undefined;
    const cleanName = stripEmoji(spec.name);
    const cleanSummary = stripEmoji(spec.summary);
    const owner =
      typeof spec.githubOwnerRepo === 'string' && spec.githubOwnerRepo.includes('/')
        ? spec.githubOwnerRepo.split('/')[0].trim()
        : '';
    const repoUrl = spec.githubOwnerRepo ? `https://github.com/${spec.githubOwnerRepo}` : prev.repoUrl;
    const resolvedIcon =
      (typeof spec.iconUrl === 'string' && spec.iconUrl.startsWith('https://') && spec.iconUrl) ||
      (typeof prev.iconUrl === 'string' && prev.iconUrl.startsWith('https://') && prev.iconUrl) ||
      (owner && /^[A-Za-z0-9_.-]+$/.test(owner) ? `https://github.com/${owner}.png?size=128` : undefined);

    const heatScore =
      typeof rel?.heatScore === 'number' && rel.heatScore > 0
        ? rel.heatScore
        : typeof prev.heatScore === 'number' && prev.heatScore > 0
          ? prev.heatScore
          : undefined;

    nextItems.push({
      canonicalId: spec.canonicalId,
      platform: 'android',
      name: cleanName,
      ...(owner ? { author: owner } : {}),
      ...(repoUrl ? { repoUrl } : {}),
      bundleId: spec.bundleId,
      ...(resolvedIcon ? { iconUrl: resolvedIcon } : {}),
      summary: cleanSummary,
      ...(releaseNotes ? { releaseNotes } : {}),
      category: classifyAppCategoryNode(cleanName, cleanSummary, spec.category),
      featured: Boolean(spec.featured),
      isOfficial: true,
      ...(typeof stars === 'number' ? { stars } : {}),
      ...(typeof heatScore === 'number' ? { heatScore } : {}),
      versionDate: updatedAt,
      updatedAt,
      ...(version ? { latestVersion: version } : {}),
      minOsVersion: spec.minOsVersion,
      channels: [
        {
          kind: 'official',
          action: isApk ? 'apk' : 'page',
          label: isApk ? 'GitHub 官方发布' : 'GitHub Releases 列表',
          url,
          releaseUrl:
            rel?.releaseUrl ||
            prevChannel?.releaseUrl ||
            `https://github.com/${spec.githubOwnerRepo}/releases`,
          ...(version ? { version } : {}),
          releasedAt: updatedAt,
          ...(typeof rel?.assetSize === 'number'
            ? { sizeBytes: rel.assetSize }
            : typeof prevChannel?.sizeBytes === 'number'
              ? { sizeBytes: prevChannel.sizeBytes }
              : {}),
          lastCheckedAt: nowIso,
          status: 'ok'
        }
      ]
    });
  }

  const prevCount = Array.isArray(existing?.items) ? existing.items.length : 0;
  const nextCount = nextItems.length;
  if (nextCount === 0 || (prevCount > 0 && nextCount < prevCount * 0.7)) {
    console.error(
      `[sync-android] safety gate aborted write: prev=${prevCount}, next=${nextCount} (empty or >30% drop)`
    );
    process.exit(1);
  }

  await writeCatalogWithSplitNotes(targetPath, {
    version: 3,
    updatedAt: nowIso,
    items: nextItems
  });

  console.log(
    `[sync-android] wrote ${nextItems.length} Android apps (stars synced: ${starsSynced}, APK direct: ${apkSynced})`
  );
}

main().catch((err) => {
  console.error('[sync-android] failed:', err);
  process.exit(1);
});
