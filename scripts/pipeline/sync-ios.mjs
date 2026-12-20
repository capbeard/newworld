import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  classifyAppCategoryNode,
  cleanReleaseBody,
  extractGitHubOwnerRepo,
  fetchGitHubBatchRepos,
  fetchGitHubLatestReleaseOnly,
  fetchJsonSafe,
  readJsonSafe,
  sleep,
  stripEmoji,
  writeJsonPretty
} from './lib.mjs';

function isSafeHttpsGitHubUrl(url) {
  if (typeof url !== 'string') return false;
  if (!url.startsWith('https://')) return false;
  return (
    url.startsWith('https://github.com/') ||
    url.startsWith('https://raw.githubusercontent.com/') ||
    url.startsWith('https://objects.githubusercontent.com/')
  );
}

/**
 * Sync real versionDate from upstream lcsign.json for curated iOS apps,
 * merge public open-source GitHub apps from AltGallery (and GitHub search if needed)
 * to expand catalog to 100+ items without touching LCSign's non-official flag.
 */
async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  const upstreamUrl = cfg?.iosUpstreamUrl;
  const altGalleryUrl = cfg?.iosExtraSources?.altGalleryUrl;

  const iosPath = path.join(DATA_DIR, 'apps', 'ios.json');
  const localIos = await readJsonSafe(iosPath, null);
  if (!localIos || !Array.isArray(localIos.items)) {
    throw new Error('Invalid local public/data/apps/ios.json');
  }

  const nowIso = new Date().toISOString();
  const [upstream, altGallery] = await Promise.all([
    upstreamUrl ? fetchJsonSafe(upstreamUrl) : null,
    altGalleryUrl ? fetchJsonSafe(altGalleryUrl) : null
  ]);

  const upstreamApps = Array.isArray(upstream?.apps) ? upstream.apps : [];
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
    const notes = cleanReleaseBody(
      (Array.isArray(app.versions) && app.versions[0]?.localizedDescription) ||
        app.versionDescription ||
        ''
    );

    const info = { date, ver, notes };
    if (bid) byBundle.set(bid, info);
    if (name) byName.set(name, info);
  }

  let matchedCount = 0;
  const seenBundles = new Set();
  const seenNames = new Set();

  const mergedItems = localIos.items.map((item) => {
    const bid = typeof item.bundleId === 'string' ? item.bundleId.trim() : '';
    const cid = typeof item.canonicalId === 'string' ? item.canonicalId.replace(/^ios:/, '') : '';
    const nameKey = typeof item.name === 'string' ? item.name.trim().toLowerCase() : '';
    if (bid) seenBundles.add(bid.toLowerCase());
    if (cid) seenBundles.add(cid.toLowerCase());
    if (nameKey) seenNames.add(nameKey);

    const hit = byBundle.get(bid) || byBundle.get(cid) || byName.get(nameKey);
    const cleanName = stripEmoji(item.name || '');
    const cleanSummary = stripEmoji(item.summary || '');
    const normalizedCat = classifyAppCategoryNode(cleanName, cleanSummary, item.category);

    // Explicitly protect LCSign from ever being marked official automatically
    const isLcSign = /lcsign/i.test(cleanName) || /lcsign/i.test(bid);
    const channels = Array.isArray(item.channels)
      ? item.channels.map((ch, idx) => {
          const nextCh =
            idx === 0 && hit?.date
              ? {
                  ...ch,
                  ...(hit.ver ? { version: hit.ver } : {}),
                  releasedAt: hit.date
                }
              : { ...ch };
          if (isLcSign && nextCh.kind === 'official') {
            nextCh.kind = 'post';
            nextCh.label = nextCh.label === 'GitHub Releases' ? '开发者发布页' : nextCh.label;
          }
          return nextCh;
        })
      : item.channels;

    if (hit?.date) matchedCount += 1;

    return {
      ...item,
      name: cleanName || item.name,
      summary: cleanSummary || item.summary,
      category: normalizedCat,
      ...(isLcSign ? { isOfficial: false } : {}),
      ...(hit?.ver ? { latestVersion: hit.ver } : {}),
      ...(hit?.date ? { versionDate: hit.date, updatedAt: hit.date } : {}),
      ...(hit?.notes ? { releaseNotes: hit.notes } : {}),
      channels
    };
  });

  // Expand catalog using AltGallery public open-source GitHub direct-link apps
  let extraAdded = 0;
  const altApps = Array.isArray(altGallery?.apps) ? altGallery.apps : [];
  for (const app of altApps) {
    if (!app || typeof app !== 'object') continue;
    const rawName = stripEmoji(String(app.name || ''));
    const bid = typeof app.bundleIdentifier === 'string' ? app.bundleIdentifier.trim() : '';
    if (!rawName || !bid) continue;
    if (/lcsign/i.test(rawName) || /lcsign/i.test(bid)) continue;

    const nameKey = rawName.toLowerCase();
    if (seenBundles.has(bid.toLowerCase()) || seenNames.has(nameKey)) continue;

    const firstVer = Array.isArray(app.versions) && app.versions[0] ? app.versions[0] : {};
    const dl = String(app.downloadURL || firstVer.downloadURL || '').trim();
    if (!isSafeHttpsGitHubUrl(dl)) continue;

    const ownerRepo = extractGitHubOwnerRepo(dl);
    const ver = String(app.version || firstVer.version || '').trim();
    const verDate = String(app.versionDate || firstVer.date || nowIso).trim();
    const sizeBytes = typeof app.size === 'number'
      ? app.size
      : typeof firstVer.size === 'number'
        ? firstVer.size
        : undefined;
    const rawDesc = stripEmoji(String(app.subtitle || app.localizedDescription || '')).slice(0, 110);
    const summary = rawDesc || `${rawName} 开源 iOS 应用（来自 GitHub Releases 公开直链）。`;
    const releaseNotes = cleanReleaseBody(firstVer.localizedDescription || app.versionDescription || '');
    const iconUrl = typeof app.iconURL === 'string' && app.iconURL.startsWith('https://')
      ? app.iconURL.trim()
      : undefined;

    seenBundles.add(bid.toLowerCase());
    seenNames.add(nameKey);
    extraAdded += 1;

    mergedItems.push({
      canonicalId: `ios:${bid}`,
      platform: 'ios',
      name: rawName,
      bundleId: bid,
      ...(iconUrl ? { iconUrl } : {}),
      summary,
      ...(releaseNotes ? { releaseNotes } : {}),
      category: classifyAppCategoryNode(rawName, summary, app.category),
      featured: false,
      isOfficial: true,
      ...(ownerRepo ? { githubOwnerRepo: ownerRepo } : {}),
      ...(ver ? { latestVersion: ver } : {}),
      versionDate: verDate,
      updatedAt: verDate,
      channels: [
        {
          kind: 'official',
          action: /\.ipa($|\?)/i.test(dl) ? 'ipa' : 'page',
          label: 'GitHub Releases',
          url: dl,
          ...(ownerRepo ? { releaseUrl: `https://github.com/${ownerRepo}/releases` } : {}),
          ...(ver ? { version: ver } : {}),
          releasedAt: verDate,
          ...(typeof sizeBytes === 'number' && sizeBytes > 0 ? { sizeBytes } : {}),
          lastCheckedAt: nowIso,
          status: 'ok'
        }
      ]
    });
  }

  // Batch-enrich GitHub stars for items with GitHub URLs (max ~88 repos = 11 batched search queries)
  const repoTargets = [];
  for (const it of mergedItems) {
    const chUrl = it.channels?.[0]?.url || it.channels?.[0]?.releaseUrl || '';
    const repo = it.githubOwnerRepo || extractGitHubOwnerRepo(chUrl);
    if (repo) {
      it._resolvedRepo = repo;
      repoTargets.push(repo);
    }
  }

  const hasToken = Boolean(process.env.GITHUB_TOKEN);
  const batchCap = hasToken ? 160 : 64;
  const ghMap = await fetchGitHubBatchRepos(repoTargets.slice(0, batchCap), 8);

  // Enrich releaseNotes from GitHub Releases (all with GITHUB_TOKEN; up to 12 missing locally)
  let relCalls = 0;
  let notesEnriched = 0;
  const maxLocalRel = 12;

  const finalItems = [];
  for (const it of mergedItems) {
    const repo = it._resolvedRepo;
    const { _resolvedRepo, githubOwnerRepo, ...rest } = it;
    const gh = repo ? ghMap.get(repo.toLowerCase()) : null;
    if (gh && typeof gh.stars === 'number') {
      rest.stars = gh.stars;
    }
    if (repo) {
      const owner = repo.split('/')[0];
      if (owner) rest.author = owner;
      rest.repoUrl = `https://github.com/${repo}`;
      if (hasToken || (!rest.releaseNotes && relCalls < maxLocalRel)) {
        const rel = await fetchGitHubLatestReleaseOnly(repo, 'ipa');
        relCalls += 1;
        if (rel?.releaseNotes) {
          rest.releaseNotes = rel.releaseNotes;
        }
        if (rel?.publishedAt) {
          rest.versionDate = rel.publishedAt;
          rest.updatedAt = rel.publishedAt;
          if (Array.isArray(rest.channels) && rest.channels[0]) {
            rest.channels[0] = {
              ...rest.channels[0],
              releasedAt: rel.publishedAt,
              ...(rel.latestVersion ? { version: rel.latestVersion } : {})
            };
          }
        }
        if (hasToken && relCalls % 10 === 0) await sleep(200);
      }
    }
    if (rest.releaseNotes) notesEnriched += 1;
    finalItems.push(rest);
  }

  await writeJsonPretty(iosPath, {
    version: 3,
    updatedAt: nowIso,
    items: finalItems
  });

  console.log(
    `[sync-ios] wrote ${finalItems.length} iOS apps (lcsign matched: ${matchedCount}, AltGallery added: ${extraAdded}, GitHub stars enriched: ${ghMap.size}, releaseNotes: ${notesEnriched})`
  );
}

main().catch((err) => {
  console.error('[sync-ios] failed:', err);
  process.exit(1);
});
