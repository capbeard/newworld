import type { AppEntry } from '@/types/contract';
import { classifyAppCategory } from './classify';
import { pickBestReleaseAssetClient } from './githubReleases';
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
  assetSize?: number;
  releasePublishedAt?: string;
  releaseNotes?: string;
  latestVersion?: string;
  hasIpa?: boolean;
  hasApk?: boolean;
  inspected?: boolean;
  isLowRelevance?: boolean;
}

export type GitHubSearchResult =
  | { ok: true; items: GitHubRepoHit[]; fromCache: boolean }
  | { ok: false; rateLimited: boolean; message: string; fallbackUrl: string };

const CACHE_KEY = 'polaris:gh-search-cache:v2';
const LEGACY_CACHE_KEY = 'nw:gh-search-cache:v1';
const CACHE_TTL_MS = 20 * 60 * 1000;
const GITHUB_TOKEN_INVALID_MSG = '本地 GitHub Token 已失效，请前往设置→进阶重新配置或清除';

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

export interface InspectedReleaseResult {
  matched: boolean;
  hasIpa: boolean;
  hasApk: boolean;
  releaseUrl?: string;
  releaseAssetUrl?: string;
  assetSize?: number;
  publishedAt?: string;
  releaseNotes?: string;
  latestVersion?: string;
}

async function inspectReleaseAsset(
  fullName: string,
  ext: 'ipa' | 'apk'
): Promise<InspectedReleaseResult> {
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${fullName}/releases/latest`,
      5500
    );
    if (!res.ok) return { matched: false, hasIpa: false, hasApk: false };
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      published_at?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
    };
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const ipaAsset = pickBestReleaseAssetClient(assets, 'ipa');
    const apkAsset = pickBestReleaseAssetClient(assets, 'apk');
    const targetAsset = ext === 'ipa' ? ipaAsset : apkAsset;
    const safeRelease = sanitizeHttpsUrl(data.html_url);
    return {
      matched: Boolean(targetAsset),
      hasIpa: Boolean(ipaAsset),
      hasApk: Boolean(apkAsset),
      releaseUrl: safeRelease,
      releaseAssetUrl: targetAsset?.url,
      assetSize: targetAsset?.size,
      publishedAt: typeof data.published_at === 'string' ? data.published_at : undefined,
      releaseNotes:
        typeof data.body === 'string' && data.body.trim()
          ? data.body.trim().slice(0, 1200)
          : undefined,
      latestVersion:
        typeof data.tag_name === 'string' ? data.tag_name.replace(/^v/i, '') : undefined
    };
  } catch {
    return { matched: false, hasIpa: false, hasApk: false };
  }
}

/** On-demand resolve latest release assets for an uninspected GitHub search result. */
export async function fetchGitHubRepoRelease(
  fullName: string,
  mode: 'ios' | 'android'
): Promise<InspectedReleaseResult> {
  return inspectReleaseAsset(fullName, mode === 'android' ? 'apk' : 'ipa');
}

/** Fetch single GitHub repository + latest release for Share Extension import. */
export async function fetchGitHubRepoByFullName(
  fullName: string,
  mode: 'ios' | 'android'
): Promise<GitHubRepoHit | null> {
  const clean = fullName.trim().replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) return null;
  try {
    const res = await fetchWithTimeout(`https://api.github.com/repos/${clean}`, 6500);
    if (!res.ok) return null;
    const item = (await res.json()) as {
      id: number;
      full_name?: string;
      name?: string;
      description?: string | null;
      html_url?: string;
      stargazers_count?: number;
      updated_at?: string;
      topics?: string[];
    };
    const htmlUrl = sanitizeHttpsUrl(item.html_url);
    if (!htmlUrl || !item.full_name) return null;
    const ext = mode === 'android' ? 'apk' : 'ipa';
    const rel = await inspectReleaseAsset(item.full_name, ext);
    return {
      id: item.id,
      fullName: item.full_name,
      name: item.name || item.full_name,
      description:
        typeof item.description === 'string' && item.description.trim()
          ? item.description.trim()
          : '暂无仓库简介',
      htmlUrl,
      stars: typeof item.stargazers_count === 'number' ? item.stargazers_count : 0,
      updatedAt: typeof item.updated_at === 'string' ? item.updated_at : '',
      topics: Array.isArray(item.topics) ? item.topics.slice(0, 4) : [],
      assetKind: rel.matched ? ext : 'none',
      releaseUrl: rel.releaseUrl,
      releaseAssetUrl: rel.releaseAssetUrl,
      assetSize: rel.assetSize,
      releasePublishedAt: rel.publishedAt,
      releaseNotes: rel.releaseNotes,
      latestVersion: rel.latestVersion,
      hasIpa: rel.hasIpa,
      hasApk: rel.hasApk,
      inspected: true
    };
  } catch {
    return null;
  }
}

/** Convert any GitHub search hit into a first-class AppEntry compatible with AppCard & Favorites. */
export function githubHitToAppEntry(
  hit: GitHubRepoHit,
  fallbackPlatform: 'ios' | 'android'
): AppEntry {
  const effectivePlatform: 'ios' | 'android' =
    hit.assetKind === 'apk'
      ? 'android'
      : hit.assetKind === 'ipa'
        ? 'ios'
        : fallbackPlatform;
  const owner = hit.fullName.split('/')[0] || '';
  const channelUrl = hit.releaseAssetUrl || hit.releaseUrl || hit.htmlUrl;
  const action =
    hit.assetKind === 'ipa'
      ? 'ipa'
      : hit.assetKind === 'apk'
        ? 'apk'
        : 'page';
  const updatedAt = hit.releasePublishedAt || hit.updatedAt;

  return {
    canonicalId: `${effectivePlatform}:gh:${hit.fullName.toLowerCase()}`,
    platform: effectivePlatform,
    name: hit.name,
    ...(owner ? { author: owner, iconUrl: `https://github.com/${owner}.png?size=80` } : {}),
    repoUrl: hit.htmlUrl,
    summary: hit.description || '来自 GitHub 公开搜索的开源仓库。',
    ...(hit.releaseNotes ? { releaseNotes: hit.releaseNotes } : {}),
    hasReleaseNotes: Boolean(hit.releaseNotes),
    category: classifyAppCategory(hit.name, hit.description),
    featured: false,
    isOfficial: false,
    stars: hit.stars > 0 ? hit.stars : undefined,
    latestVersion: hit.latestVersion,
    versionDate: updatedAt || undefined,
    updatedAt: updatedAt || undefined,
    channels: [
      {
        kind: 'official',
        action,
        label: action === 'page' ? 'GitHub 仓库' : 'GitHub Releases',
        url: channelUrl,
        ...(hit.releaseUrl ? { releaseUrl: hit.releaseUrl } : {}),
        ...(hit.latestVersion ? { version: hit.latestVersion } : {}),
        ...(updatedAt ? { releasedAt: updatedAt } : {}),
        ...(typeof hit.assetSize === 'number' && hit.assetSize > 0
          ? { sizeBytes: hit.assetSize }
          : {}),
        lastCheckedAt: new Date().toISOString(),
        status: 'ok'
      }
    ]
  };
}

/** Search public open-source AltSource repositories on GitHub when user enters a non-URL keyword. */
export async function searchGitHubAltSources(
  rawKeyword: string
): Promise<
  | { ok: true; items: Array<{ id: number; fullName: string; description: string; stars: number; htmlUrl: string }> }
  | { ok: false; message: string }
> {
  const q = rawKeyword.trim();
  if (!q) return { ok: false, message: '请输入关键词' };
  const query = `${q} (topic:altsource OR topic:altstore-source OR altstore-source)`;
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=8`,
      7000
    );
    if (res.status === 401) {
      return { ok: false, message: GITHUB_TOKEN_INVALID_MSG };
    }
    if (res.status === 403 || res.status === 429) {
      return { ok: false, message: 'GitHub 公开搜索频率达临时上限，请稍后再试' };
    }
    if (!res.ok) {
      return { ok: false, message: `检索失败（HTTP ${res.status}）` };
    }
    const data = (await res.json()) as {
      items?: Array<{
        id: number;
        full_name?: string;
        description?: string | null;
        stargazers_count?: number;
        html_url?: string;
      }>;
    };
    const items = (Array.isArray(data.items) ? data.items : [])
      .map((it) => {
        const htmlUrl = sanitizeHttpsUrl(it.html_url);
        if (!htmlUrl || !it.full_name) return null;
        return {
          id: it.id,
          fullName: it.full_name,
          description: (it.description || '开源 AltSource 软件源仓库').trim(),
          stars: typeof it.stargazers_count === 'number' ? it.stargazers_count : 0,
          htmlUrl
        };
      })
      .filter((x): x is { id: number; fullName: string; description: string; stars: number; htmlUrl: string } => x !== null);
    return { ok: true, items };
  } catch {
    return { ok: false, message: '网络请求超时，请稍后再试' };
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
    if (res.status === 401) {
      return {
        ok: false,
        rateLimited: false,
        message: GITHUB_TOKEN_INVALID_MSG,
        fallbackUrl
      };
    }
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
        target.inspected = true;
        target.hasIpa = chk.hasIpa;
        target.hasApk = chk.hasApk;
        target.releaseUrl = chk.releaseUrl;
        target.releaseAssetUrl = chk.releaseAssetUrl;
        target.assetSize = chk.assetSize;
        target.releasePublishedAt = chk.publishedAt;
        target.releaseNotes = chk.releaseNotes;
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
