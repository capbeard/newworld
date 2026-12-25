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
  writeCatalogWithSplitNotes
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
  const summariesZh = (await readJsonSafe(path.join(PIPELINE_DIR, 'ios-summaries-zh.json'), {})) || {};
  const pickSummaryZh = (item, fallbackRaw) => {
    const cid = typeof item?.canonicalId === 'string' ? item.canonicalId.trim() : '';
    const bid = typeof item?.bundleId === 'string' ? item.bundleId.trim() : '';
    const hit =
      (cid && typeof summariesZh[cid] === 'string' ? summariesZh[cid].trim() : '') ||
      (bid && typeof summariesZh[`ios:${bid}`] === 'string' ? summariesZh[`ios:${bid}`].trim() : '');
    return hit || stripEmoji(fallbackRaw || '');
  };
  const upstreamUrl = cfg?.iosUpstreamUrl;
  const altGalleryUrl = cfg?.iosExtraSources?.altGalleryUrl;
  const featuredRepoSet = new Set(
    (Array.isArray(cfg?.iosFeaturedRepos) ? cfg.iosFeaturedRepos : []).map((r) =>
      String(r || '').trim().toLowerCase()
    )
  );

  const iosPath = path.join(DATA_DIR, 'apps', 'ios.json');
  const localIos = await readJsonSafe(iosPath, null);
  if (!localIos || !Array.isArray(localIos.items)) {
    throw new Error('Invalid local public/data/apps/ios.json');
  }

  // Build fallback map of existing positive stars so transient batch failures never wipe them
  const existingStarsByKey = new Map();
  for (const prevItem of localIos.items) {
    if (!prevItem || typeof prevItem.stars !== 'number' || prevItem.stars <= 0) continue;
    if (typeof prevItem.canonicalId === 'string' && prevItem.canonicalId.trim()) {
      existingStarsByKey.set(prevItem.canonicalId.trim().toLowerCase(), prevItem.stars);
    }
    const prevRepo = extractGitHubOwnerRepo(
      prevItem.repoUrl || prevItem.channels?.[0]?.url || prevItem.channels?.[0]?.releaseUrl || ''
    );
    if (prevRepo) {
      existingStarsByKey.set(prevRepo.toLowerCase(), prevItem.stars);
    }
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
    const dlUrl =
      (typeof app.downloadURL === 'string' && app.downloadURL.trim()) ||
      (Array.isArray(app.versions) && typeof app.versions[0]?.downloadURL === 'string'
        ? app.versions[0].downloadURL.trim()
        : '');
    const sizeBytes =
      typeof app.size === 'number' && app.size > 0
        ? app.size
        : Array.isArray(app.versions) && typeof app.versions[0]?.size === 'number' && app.versions[0].size > 0
          ? app.versions[0].size
          : undefined;
    const notes = cleanReleaseBody(
      (Array.isArray(app.versions) && app.versions[0]?.localizedDescription) ||
        app.versionDescription ||
        ''
    );

    const info = { date, ver, dlUrl, sizeBytes, notes };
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
    const cleanSummary = pickSummaryZh(item, item.summary || '');
    const normalizedCat = classifyAppCategoryNode(cleanName, cleanSummary, item.category);

    // Explicitly protect LCSign from ever being marked official automatically
    const isLcSign = /lcsign/i.test(cleanName) || /lcsign/i.test(bid);
    const channels = Array.isArray(item.channels)
      ? item.channels.map((ch, idx) => {
          const safeHitUrl = hit?.dlUrl && hit.dlUrl.startsWith('https://') ? hit.dlUrl : '';
          const nextCh =
            idx === 0 && hit && (hit.date || safeHitUrl)
              ? {
                  ...ch,
                  ...(safeHitUrl ? { url: safeHitUrl } : {}),
                  ...(hit.sizeBytes ? { sizeBytes: hit.sizeBytes } : {}),
                  ...(hit.ver ? { version: hit.ver } : {}),
                  ...(hit.date ? { releasedAt: hit.date } : {})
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
    const canonicalId = `ios:${bid}`;
    const summary =
      pickSummaryZh({ canonicalId, bundleId: bid }, rawDesc) ||
      `${rawName} 开源 iOS 应用（来自 GitHub Releases 公开直链）。`;
    const releaseNotes = cleanReleaseBody(firstVer.localizedDescription || app.versionDescription || '');
    const iconUrl = typeof app.iconURL === 'string' && app.iconURL.startsWith('https://')
      ? app.iconURL.trim()
      : undefined;

    seenBundles.add(bid.toLowerCase());
    seenNames.add(nameKey);
    extraAdded += 1;

    mergedItems.push({
      canonicalId,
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

  // Deduplicate repoTargets (case-insensitive) and enrich all repos when GITHUB_TOKEN is available
  const seenRepoKeys = new Set();
  const uniqueRepoTargets = [];
  for (const it of mergedItems) {
    const chUrl = it.channels?.[0]?.url || it.channels?.[0]?.releaseUrl || '';
    const repo = it.githubOwnerRepo || extractGitHubOwnerRepo(chUrl);
    if (repo) {
      it._resolvedRepo = repo;
      const lower = repo.toLowerCase();
      if (!seenRepoKeys.has(lower)) {
        seenRepoKeys.add(lower);
        uniqueRepoTargets.push(repo);
      }
    }
  }

  const hasToken = Boolean(process.env.GITHUB_TOKEN);
  const batchCap = hasToken ? uniqueRepoTargets.length : 64;
  const ghMap = await fetchGitHubBatchRepos(uniqueRepoTargets.slice(0, batchCap), 8);

  // Enrich releaseNotes from GitHub Releases (all with GITHUB_TOKEN; up to 24 locally prioritizing bilingual/missing)
  let relCalls = 0;
  let notesEnriched = 0;
  const maxLocalRel = 24;

  const hasChinese = (s) => ((String(s || '').match(/[\u4e00-\u9fff]/g) || []).length >= 12);
  const needsBilingualRefresh = (s) =>
    /English\s*\|\s*简体中文|^\s*#{1,3}\s*English\b|###\s*English\s*\/|\*\*目录\s*\/\s*Contents\*\*/im.test(
      String(s || '')
    );

  const alignVersionWithDownloadUrl = (entry) => {
    const ch = Array.isArray(entry.channels) ? entry.channels[0] : null;
    if (!ch || typeof ch.url !== 'string') return;
    let urlTag = '';
    const m = ch.url.match(/\/releases\/download\/([^/]+)\//i);
    if (m && m[1]) {
      try {
        urlTag = decodeURIComponent(m[1]).trim();
      } catch {
        urlTag = m[1].trim();
      }
    }
    if (!urlTag) return;
    // Skip non-version rolling tags like "alpha", "nightly", "latest", "master-build-..."
    if (/^(?:alpha|beta|nightly|latest|canary|edge|dev)$/i.test(urlTag)) return;
    if (/^master-build/i.test(urlTag)) return;
    if (!/\d/.test(urlTag)) return;
    const normalizedTag = urlTag.replace(/^v/i, '');
    entry.latestVersion = normalizedTag;
    ch.version = normalizedTag;
  };

  let alignedCount = 0;
  const finalItems = [];
  for (const it of mergedItems) {
    const repo = it._resolvedRepo;
    const { _resolvedRepo, githubOwnerRepo, ...rest } = it;
    const gh = repo ? ghMap.get(repo.toLowerCase()) : null;
    if (gh && typeof gh.stars === 'number' && gh.stars > 0) {
      rest.stars = gh.stars;
    } else if (typeof rest.stars !== 'number' || rest.stars <= 0) {
      const cidKey = typeof rest.canonicalId === 'string' ? rest.canonicalId.toLowerCase() : '';
      const fallbackStars =
        (cidKey && existingStarsByKey.get(cidKey)) ??
        (repo ? existingStarsByKey.get(repo.toLowerCase()) : undefined);
      if (typeof fallbackStars === 'number' && fallbackStars > 0) {
        rest.stars = fallbackStars;
      }
    }
    if (repo) {
      const owner = repo.split('/')[0];
      if (owner) rest.author = owner;
      rest.repoUrl = `https://github.com/${repo}`;
      if (featuredRepoSet.size > 0) {
        rest.featured = featuredRepoSet.has(repo.toLowerCase());
      }
      const mustRefresh = needsBilingualRefresh(rest.releaseNotes);
      if (hasToken || ((mustRefresh || !rest.releaseNotes || typeof rest.heatScore !== 'number') && relCalls < maxLocalRel)) {
        const rel = await fetchGitHubLatestReleaseOnly(repo, 'ipa');
        relCalls += 1;
        if (typeof rel?.heatScore === 'number' && rel.heatScore > 0) {
          rest.heatScore = rel.heatScore;
        }
        if (rel?.releaseNotes) {
          // Prefer official Chinese release notes if already present and GitHub notes are pure English
          if (mustRefresh || !(hasChinese(rest.releaseNotes) && !hasChinese(rel.releaseNotes))) {
            rest.releaseNotes = rel.releaseNotes;
          }
        }
        // Only bump card/channel version when we also get a matching .ipa asset URL!
        if (rel?.assetUrl && Array.isArray(rest.channels) && rest.channels[0]) {
          rest.channels[0] = {
            ...rest.channels[0],
            url: rel.assetUrl,
            ...(rel.releaseUrl ? { releaseUrl: rel.releaseUrl } : {}),
            ...(typeof rel.assetSize === 'number' && rel.assetSize > 0
              ? { sizeBytes: rel.assetSize }
              : {}),
            ...(rel.latestVersion ? { version: rel.latestVersion } : {}),
            ...(rel.publishedAt ? { releasedAt: rel.publishedAt } : {})
          };
          if (rel.latestVersion) rest.latestVersion = rel.latestVersion;
          if (rel.publishedAt) {
            rest.versionDate = rel.publishedAt;
            rest.updatedAt = rel.publishedAt;
          }
        } else if (!rest.channels?.[0]?.url?.match(/\.ipa($|\?)/i) && rel?.latestVersion) {
          // Non-.ipa page link can track latest release page safely
          if (rel.releaseUrl && Array.isArray(rest.channels) && rest.channels[0]) {
            rest.channels[0] = {
              ...rest.channels[0],
              releaseUrl: rel.releaseUrl,
              version: rel.latestVersion,
              ...(rel.publishedAt ? { releasedAt: rel.publishedAt } : {})
            };
          }
          rest.latestVersion = rel.latestVersion;
          if (rel.publishedAt) {
            rest.versionDate = rel.publishedAt;
            rest.updatedAt = rel.publishedAt;
          }
        }
        if (hasToken && relCalls % 10 === 0) await sleep(200);
      }
    }

    const beforeVer = rest.latestVersion;
    alignVersionWithDownloadUrl(rest);
    if (rest.latestVersion !== beforeVer) alignedCount += 1;

    const nextSummary = pickSummaryZh(rest, rest.summary || '');
    if (nextSummary) rest.summary = nextSummary;

    if (rest.releaseNotes) notesEnriched += 1;
    finalItems.push(rest);
  }

  const prevCount = localIos.items.length;
  const nextCount = finalItems.length;
  if (nextCount === 0 || (prevCount > 0 && nextCount < prevCount * 0.7)) {
    console.error(
      `[sync-ios] safety gate aborted write: prev=${prevCount}, next=${nextCount} (empty or >30% drop)`
    );
    process.exit(1);
  }

  await writeCatalogWithSplitNotes(iosPath, {
    version: 3,
    updatedAt: nowIso,
    items: finalItems
  });

  console.log(
    `[sync-ios] wrote ${finalItems.length} iOS apps (lcsign matched: ${matchedCount}, AltGallery added: ${extraAdded}, GitHub stars enriched: ${ghMap.size}, releaseNotes: ${notesEnriched}, versions aligned: ${alignedCount})`
  );
}

main().catch((err) => {
  console.error('[sync-ios] failed:', err);
  process.exit(1);
});
