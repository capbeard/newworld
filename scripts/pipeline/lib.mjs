import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const PIPELINE_DIR = __dirname;
export const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');

export async function readJsonSafe(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function writeJsonPretty(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 8500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonSafe(url, headers = {}) {
  try {
    const mergedHeaders = { Accept: 'application/json', 'User-Agent': 'newworld-pipeline/1.0', ...headers };
    if (url.startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN) {
      mergedHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    const res = await fetchWithTimeout(url, { headers: mergedHeaders });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchTextSafe(url) {
  try {
    const res = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NewWorldPipeline/1.0)',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
      }
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export async function fetchGitHubMetrics(ownerRepo, wantedExt = '') {
  if (!ownerRepo) return null;
  const repo = await fetchJsonSafe(`https://api.github.com/repos/${ownerRepo}`);
  if (!repo || typeof repo !== 'object') return null;

  const stars = typeof repo.stargazers_count === 'number' ? repo.stargazers_count : undefined;
  let updatedAt = typeof repo.pushed_at === 'string' ? repo.pushed_at : undefined;
  let latestVersion;
  let releaseUrl;
  let assetUrl;
  let assetSize;

  const release = await fetchJsonSafe(`https://api.github.com/repos/${ownerRepo}/releases/latest`);
  if (release && typeof release === 'object') {
    if (typeof release.tag_name === 'string' && release.tag_name) {
      latestVersion = release.tag_name.replace(/^v/i, '');
    }
    if (typeof release.published_at === 'string' && release.published_at) {
      updatedAt = release.published_at;
    }
    if (typeof release.html_url === 'string' && release.html_url.startsWith('https://')) {
      releaseUrl = release.html_url;
    }
    if (wantedExt && Array.isArray(release.assets)) {
      const extLower = `.${wantedExt.toLowerCase()}`;
      const matched =
        release.assets.find((a) => {
          const n = String(a?.name || '').toLowerCase();
          return n.endsWith(extLower) && !/debug|arm64-v8a-debug|armeabi/i.test(n);
        }) ||
        release.assets.find((a) => String(a?.name || '').toLowerCase().endsWith(extLower));
      if (matched && typeof matched.browser_download_url === 'string' && matched.browser_download_url.startsWith('https://')) {
        assetUrl = matched.browser_download_url;
        assetSize = typeof matched.size === 'number' ? matched.size : undefined;
      }
    }
  }

  return {
    htmlUrl: `https://github.com/${ownerRepo}`,
    stars,
    updatedAt,
    latestVersion,
    releaseUrl,
    assetUrl,
    assetSize
  };
}

export async function fetchDockerHubMetrics(dockerHubRepo) {
  if (!dockerHubRepo) return null;
  const parts = dockerHubRepo.split('/');
  const ns = parts.length === 2 ? parts[0] : 'library';
  const name = parts.length === 2 ? parts[1] : parts[0];
  const data = await fetchJsonSafe(`https://hub.docker.com/v2/repositories/${ns}/${name}/`);
  if (!data || typeof data !== 'object') return null;
  return {
    pulls: typeof data.pull_count === 'number' ? data.pull_count : undefined,
    updatedAt: typeof data.last_updated === 'string' ? data.last_updated : undefined,
    isOfficialImage: ns === 'library'
  };
}
