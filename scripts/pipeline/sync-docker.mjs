import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  fetchDockerHubMetrics,
  fetchGitHubBatchRepos,
  fetchGitHubLatestReleaseOnly,
  readJsonSafe,
  stripEmoji,
  writeCatalogWithSplitNotes
} from './lib.mjs';

async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  if (!cfg || !Array.isArray(cfg.docker)) {
    throw new Error('Invalid sources.config.json docker section');
  }

  const targetAppsDocker = path.join(DATA_DIR, 'apps', 'docker.json');
  const existing = await readJsonSafe(targetAppsDocker, { items: [] });
  const prevMap = new Map(
    (Array.isArray(existing?.items) ? existing.items : []).map((item) => [
      item.canonicalId || `docker:${item.id}`,
      item
    ])
  );

  const nowIso = new Date().toISOString();
  const repoList = cfg.docker.map((d) => d.githubOwnerRepo).filter(Boolean);
  const ghBatch = await fetchGitHubBatchRepos(repoList, 8);

  // Fetch Docker Hub metrics concurrently in chunks of 6
  const hubMap = new Map();
  for (let i = 0; i < cfg.docker.length; i += 6) {
    const chunk = cfg.docker.slice(i, i + 6);
    const results = await Promise.all(
      chunk.map(async (spec) => ({
        id: spec.canonicalId,
        hub: await fetchDockerHubMetrics(spec.dockerHubRepo)
      }))
    );
    for (const r of results) {
      if (r.hub) hubMap.set(r.id, r.hub);
    }
  }

  // Always refresh latest Release tag/body/publishedAt (all 59 with GITHUB_TOKEN in CI;
  // locally without token refresh up to 18 items prioritizing missing releasePublishedAt/releaseNotes).
  const hasToken = Boolean(process.env.GITHUB_TOKEN);
  const maxLocalRel = 18;
  let relCalls = 0;
  let relRefreshed = 0;

  const nextItems = [];
  let ghSynced = 0;
  let hubSynced = 0;

  for (const spec of cfg.docker) {
    const prev = prevMap.get(spec.canonicalId) || {};
    const gh = ghBatch.get(String(spec.githubOwnerRepo || '').toLowerCase());
    const hub = hubMap.get(spec.canonicalId);

    let latestVersion = prev.latestVersion;
    let releasePublishedAt = prev.releasePublishedAt;
    let releaseNotes = prev.releaseNotes;
    const bilingualStale =
      /English\s*\|\s*简体中文|^\s*#{1,3}\s*English\b|###\s*English\s*\/|\*\*目录\s*\/\s*Contents\*\*/im.test(
        String(prev.releaseNotes || '')
      );
    const shouldFetchRel =
      Boolean(spec.githubOwnerRepo) &&
      (hasToken ||
        bilingualStale ||
        ((!prev.releasePublishedAt || !prev.releaseNotes) && relCalls < maxLocalRel));

    if (shouldFetchRel) {
      const rel = await fetchGitHubLatestReleaseOnly(spec.githubOwnerRepo);
      relCalls += 1;
      if (rel) {
        if (rel.latestVersion) latestVersion = rel.latestVersion;
        if (rel.publishedAt) releasePublishedAt = rel.publishedAt;
        if (rel.releaseNotes) releaseNotes = rel.releaseNotes;
        relRefreshed += 1;
      }
    }

    const stars = typeof gh?.stars === 'number'
      ? gh.stars
      : typeof prev.githubStars === 'number'
        ? prev.githubStars
        : undefined;
    const pulls = typeof hub?.pulls === 'number' && hub.pulls > 0
      ? hub.pulls
      : typeof prev.dockerPulls === 'number' && prev.dockerPulls > 0
        ? prev.dockerPulls
        : undefined;
    const imageSizeBytes = typeof hub?.imageSizeBytes === 'number' && hub.imageSizeBytes > 0
      ? hub.imageSizeBytes
      : typeof prev.imageSizeBytes === 'number' && prev.imageSizeBytes > 0
        ? prev.imageSizeBytes
        : undefined;

    if (typeof stars === 'number') ghSynced += 1;
    if (typeof pulls === 'number') hubSynced += 1;

    const repoUrl = gh?.htmlUrl || spec.githubRepo || prev.githubRepo || prev.repoUrl || (spec.githubOwnerRepo ? `https://github.com/${spec.githubOwnerRepo}` : undefined);
    const author =
      (typeof spec.githubOwnerRepo === 'string' && spec.githubOwnerRepo.includes('/')
        ? spec.githubOwnerRepo.split('/')[0].trim()
        : undefined) ||
      (typeof repoUrl === 'string'
        ? repoUrl.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\//i)?.[1]
        : undefined);
    const dockerHubUrl = (() => {
      const repo = typeof spec.dockerHubRepo === 'string' ? spec.dockerHubRepo.trim() : '';
      if (!repo) return undefined;
      if (repo.startsWith('library/')) return `https://hub.docker.com/_/${repo.slice('library/'.length)}`;
      if (repo.includes('/')) return `https://hub.docker.com/r/${repo}`;
      return `https://hub.docker.com/_/${repo}`;
    })();

    nextItems.push({
      canonicalId: spec.canonicalId,
      id: spec.id,
      name: stripEmoji(spec.name),
      ...(author ? { author } : {}),
      summary: stripEmoji(spec.summary),
      useCases: spec.useCases,
      difficulty: spec.difficulty,
      featured: Boolean(spec.featured),
      ...(repoUrl ? { githubRepo: repoUrl, repoUrl } : {}),
      ...(typeof stars === 'number' ? { githubStars: stars } : {}),
      dockerImage: spec.dockerImage,
      ...(dockerHubUrl ? { dockerHubUrl } : {}),
      ...(typeof pulls === 'number' ? { dockerPulls: pulls } : {}),
      ...(typeof imageSizeBytes === 'number' ? { imageSizeBytes } : {}),
      isOfficialImage:
        typeof spec.isOfficialImage === 'boolean'
          ? spec.isOfficialImage
          : typeof hub?.isOfficialImage === 'boolean'
            ? hub.isOfficialImage
            : Boolean(prev.isOfficialImage),
      ...(latestVersion ? { latestVersion } : {}),
      ...(releaseNotes ? { releaseNotes } : {}),
      ...(releasePublishedAt ? { releasePublishedAt } : {}),
      hardware: stripEmoji(spec.hardware),
      ...(spec.compose ? { compose: spec.compose } : {}),
      aiPrompt: stripEmoji(spec.aiPrompt),
      pitfalls: Array.isArray(spec.pitfalls) ? spec.pitfalls.map((p) => stripEmoji(p)) : [],
      guideSlugs: spec.guideSlugs,
      ...(releasePublishedAt ? { updatedAt: releasePublishedAt } : {})
    });
  }

  const payload = {
    version: 3,
    updatedAt: nowIso,
    items: nextItems
  };

  await writeCatalogWithSplitNotes(targetAppsDocker, payload);

  console.log(
    `[sync-docker] wrote ${nextItems.length} containers (GitHub stars synced: ${ghSynced}, Docker Hub pulls synced: ${hubSynced}, releases refreshed: ${relRefreshed}/${relCalls})`
  );
}

main().catch((err) => {
  console.error('[sync-docker] failed:', err);
  process.exit(1);
});
