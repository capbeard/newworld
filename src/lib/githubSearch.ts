import { getGitHubToken } from './storage';
import { sanitizeHttpsUrl } from './url';

export type GitHubSearchMode = 'ios' | 'android' | 'docker';

export interface GitHubRepoHit {
  id: number;
  fullName: string;
  name: string;
  description: string;
  htmlUrl: string;
  stars: number;
  updatedAt: string;
  topics: string[];
  assetKind: 'ipa' | 'apk' | 'docker' | 'none';
  releaseUrl?: string;
  releaseAssetUrl?: string;
  latestVersion?: string;
  isLowRelevance?: boolean;
}

export type GitHubSearchResult =
  | { ok: true; items: GitHubRepoHit[]; fromCache: boolean }
  | { ok: false; rateLimited: boolean; message: string; fallbackUrl: string };

const CACHE_KEY = 'polaris:gh-search-cache:v2';
const LEGACY_CACHE_KEY = 'nw:gh-search-cache:v1';
const CACHE_TTL_MS = 20 * 60 * 1000;

const NOISE_TOPICS = new Set([
  'homebrew',
  'homebrew-cask',
  'homebrew-tap',
  'dotfiles',
  'awesome-list',
  'cli'
]);

function isNoiseRepo(
  fullName: string,
  name: string,
  topics: string[],
  mode: GitHubSearchMode
): boolean {
  if (mode !== 'ios' && mode !== 'android') return false;
  if (/(^|\/)(homebrew-|cask|tap$|.*-cli$|cli-|dotfiles|awesome-)/i.test(fullName)) return true;
  if (/^(homebrew-|dotfiles|awesome-)/i.test(name)) return true;
  return topics.some((t) => NOISE_TOPICS.has(t.toLowerCase()));
}

interface CacheEntry {
  savedAt: number;
  items: GitHubRepoHit[];
}

function readCache(cacheId: string): GitHubRepoHit[] | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    let raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) {
      raw = window.localStorage.getItem(LEGACY_CACHE_KEY);
      if (raw) {
        window.localStorage.setItem(CACHE_KEY, raw);
        window.localStorage.removeItem(LEGACY_CACHE_KEY);
      }
    }
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, CacheEntry>;
    const entry = map[cacheId];
    if (!entry || !Array.isArray(entry.items)) return null;
    if (Date.now() - entry.savedAt > CACHE_TTL_MS) return null;
    return entry.items;
  } catch {
    return null;
  }
}

function writeCache(cacheId: string, items: GitHubRepoHit[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, CacheEntry>) : {};
    map[cacheId] = { savedAt: Date.now(), items };
    const entries = Object.entries(map)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, 18);
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 6500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const token = getGitHubToken();
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers
    });
  } finally {
    clearTimeout(timer);
  }
}

async function inspectReleaseAsset(
  fullName: string,
  ext: 'ipa' | 'apk'
): Promise<{
  matched: boolean;
  releaseUrl?: string;
  releaseAssetUrl?: string;
  latestVersion?: string;
}> {
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${fullName}/releases/latest`,
      4500
    );
    if (!res.ok) return { matched: false };
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const suffix = ext === 'ipa' ? '.ipa' : '.apk';
    const hit = assets.find((a) => (a.name || '').toLowerCase().endsWith(suffix));
    const safeAsset = sanitizeHttpsUrl(hit?.browser_download_url);
    const safeRelease = sanitizeHttpsUrl(data.html_url);
    return {
      matched: Boolean(hit && safeAsset),
      releaseUrl: safeRelease,
      releaseAssetUrl: safeAsset,
      latestVersion:
        typeof data.tag_name === 'string' ? data.tag_name.replace(/^v/i, '') : undefined
    };
  } catch {
    return { matched: false };
  }
}

/** Client-side direct GitHub Search API call with 20m cache and 403/429 graceful fallback. */
export async function searchGitHubRepos(
  rawQuery: string,
  mode: GitHubSearchMode
): Promise<GitHubSearchResult> {
  const q = rawQuery.trim();
  const fallbackUrl = `https://github.com/search?q=${encodeURIComponent(q)}&type=repositories`;
  if (!q) {
    return {
      ok: false,
      rateLimited: false,
      message: '请输入关键词后再搜索 GitHub',
      fallbackUrl
    };
  }

  const cacheId = `${mode}:${q.toLowerCase()}`;
  const cached = readCache(cacheId);
  if (cached) {
    return { ok: true, items: cached, fromCache: true };
  }

  const qualifier =
    mode === 'ios'
      ? `${q} (ipa OR ios OR sideload)`
      : mode === 'android'
        ? `${q} (apk OR android)`
        : `${q} (docker OR compose OR self-hosted)`;

  const apiUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(
    qualifier
  )}&sort=stars&order=desc&per_page=12`;

  try {
    const res = await fetchWithTimeout(apiUrl, 7000);
    if (res.status === 403 || res.status === 429) {
      return {
        ok: false,
        rateLimited: true,
        message: 'GitHub 公开搜索请求频率已达临时上限，可点击下方按钮直接在 GitHub 网页搜索。',
        fallbackUrl
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        rateLimited: false,
        message: `GitHub 搜索暂不可用（HTTP ${res.status}）`,
        fallbackUrl
      };
    }

    const data = (await res.json()) as {
      items?: Array<{
        id: number;
        full_name?: string;
        name?: string;
        description?: string | null;
        html_url?: string;
        stargazers_count?: number;
        updated_at?: string;
        topics?: string[];
      }>;
    };

    const rawList = Array.isArray(data.items) ? data.items : [];
    const mappedHits: GitHubRepoHit[] = rawList
      .map((item): GitHubRepoHit | null => {
        const htmlUrl = sanitizeHttpsUrl(item.html_url);
        if (!htmlUrl || !item.full_name) return null;
        const topics = Array.isArray(item.topics) ? item.topics : [];
        const name = item.name || item.full_name;
        const desc = typeof item.description === 'string' ? item.description : '';
        const textBlob = `${name} ${desc} ${topics.join(' ')}`.toLowerCase();
        const isDocker =
          mode === 'docker' &&
          /(docker|compose|container|self-hosted|homelab|nas)/.test(textBlob);
        return {
          id: item.id,
          fullName: item.full_name,
          name,
          description: desc || '暂无仓库简介',
          htmlUrl,
          stars: typeof item.stargazers_count === 'number' ? item.stargazers_count : 0,
          updatedAt: typeof item.updated_at === 'string' ? item.updated_at : '',
          topics: topics.slice(0, 4),
          assetKind: isDocker ? 'docker' : 'none',
          isLowRelevance: isNoiseRepo(item.full_name, name, topics, mode)
        };
      })
      .filter((x): x is GitHubRepoHit => x !== null);

    const nonNoise = mappedHits.filter((h) => !h.isLowRelevance);
    const noise = mappedHits.filter((h) => h.isLowRelevance).slice(0, 4);

    if ((mode === 'ios' || mode === 'android') && nonNoise.length > 0) {
      const ext = mode === 'ios' ? 'ipa' : 'apk';
      const inspectTargets = nonNoise.slice(0, 6);
      const checks = await Promise.all(
        inspectTargets.map((hit) => inspectReleaseAsset(hit.fullName, ext))
      );
      checks.forEach((chk, idx) => {
        const target = inspectTargets[idx];
        if (!target) return;
        target.releaseUrl = chk.releaseUrl;
        target.releaseAssetUrl = chk.releaseAssetUrl;
        target.latestVersion = chk.latestVersion;
        if (chk.matched) {
          target.assetKind = ext;
          target.isLowRelevance = false;
        }
      });
    }

    const baseHits = [...nonNoise, ...noise].sort((a, b) => {
      if (mode === 'ios' || mode === 'android') {
        const ext = mode === 'ios' ? 'ipa' : 'apk';
        const aTier = a.assetKind === ext ? 0 : a.isLowRelevance ? 2 : 1;
        const bTier = b.assetKind === ext ? 0 : b.isLowRelevance ? 2 : 1;
        if (aTier !== bTier) return aTier - bTier;
      }
      return b.stars - a.stars;
    });

    writeCache(cacheId, baseHits);
    return { ok: true, items: baseHits, fromCache: false };
  } catch {
    return {
      ok: false,
      rateLimited: false,
      message: '请求 GitHub 搜索超时或网络受限，可直接使用网页搜索。',
      fallbackUrl
    };
  }
}
