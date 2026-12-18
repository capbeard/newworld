import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  fetchDockerHubMetrics,
  fetchGitHubMetrics,
  readJsonSafe,
  writeJsonPretty
} from './lib.mjs';

async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  if (!cfg || !Array.isArray(cfg.docker)) {
    throw new Error('Invalid sources.config.json');
  }

  const targetAppsDocker = path.join(DATA_DIR, 'apps', 'docker.json');
  const targetProjectsDocker = path.join(DATA_DIR, 'projects', 'docker.json');
  const existing = await readJsonSafe(targetAppsDocker, { items: [] });
  const prevMap = new Map(
    (Array.isArray(existing?.items) ? existing.items : []).map((item) => [item.canonicalId || `docker:${item.id}`, item])
  );

  const nowIso = new Date().toISOString();
  const nextItems = [];
  let ghSynced = 0;
  let hubSynced = 0;

  for (const spec of cfg.docker) {
    const prev = prevMap.get(spec.canonicalId) || {};
    const [gh, hub] = await Promise.all([
      fetchGitHubMetrics(spec.githubOwnerRepo),
      fetchDockerHubMetrics(spec.dockerHubRepo)
    ]);

    if (gh && typeof gh.stars === 'number') ghSynced += 1;
    if (hub && typeof hub.pulls === 'number') hubSynced += 1;

    const repoUrl = gh?.htmlUrl || spec.githubRepo || prev.githubRepo || prev.repoUrl;
    const item = {
      canonicalId: spec.canonicalId,
      id: spec.id,
      name: spec.name,
      summary: spec.summary,
      useCases: spec.useCases,
      difficulty: spec.difficulty,
      featured: Boolean(spec.featured),
      ...(repoUrl ? { githubRepo: repoUrl, repoUrl } : {}),
      ...(typeof gh?.stars === 'number'
        ? { githubStars: gh.stars }
        : typeof prev.githubStars === 'number'
          ? { githubStars: prev.githubStars }
          : {}),
      dockerImage: spec.dockerImage,
      ...(typeof hub?.pulls === 'number'
        ? { dockerPulls: hub.pulls }
        : typeof prev.dockerPulls === 'number'
          ? { dockerPulls: prev.dockerPulls }
          : {}),
      isOfficialImage:
        typeof spec.isOfficialImage === 'boolean'
          ? spec.isOfficialImage
          : typeof hub?.isOfficialImage === 'boolean'
            ? hub.isOfficialImage
            : Boolean(prev.isOfficialImage),
      ...(gh?.latestVersion || prev.latestVersion
        ? { latestVersion: gh?.latestVersion || prev.latestVersion }
        : {}),
      hardware: spec.hardware,
      ...(spec.compose ? { compose: spec.compose } : {}),
      aiPrompt: spec.aiPrompt,
      pitfalls: spec.pitfalls,
      guideSlugs: spec.guideSlugs,
      updatedAt: gh?.updatedAt || hub?.updatedAt || prev.updatedAt || nowIso
    };
    nextItems.push(item);
  }

  const payload = {
    version: 3,
    updatedAt: nowIso,
    items: nextItems
  };

  await Promise.all([
    writeJsonPretty(targetAppsDocker, payload),
    writeJsonPretty(targetProjectsDocker, payload)
  ]);

  console.log(
    `[sync-docker] wrote ${nextItems.length} containers (GitHub stars synced: ${ghSynced}, Docker Hub pulls synced: ${hubSynced})`
  );
}

main().catch((err) => {
  console.error('[sync-docker] failed:', err);
  process.exit(1);
});
