import { getGitHubToken } from './storage';
import { sanitizeHttpsUrl } from './url';

const ETAG_CACHE_KEY = 'polaris:gh-etag-cache:v1';
const LAST_CHECK_KEY = 'polaris:gh-fav-last-check:v1';
export const AUTO_LIVE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
const CONCURRENCY_LIMIT = 4;
const REQUEST_TIMEOUT_MS = 6500;
const GITHUB_TOKEN_INVALID_MSG = '本地 GitHub Token 已失效，请前往设置→进阶重新配置或清除';

/**
 * Strip HTML comments/tags (e.g. <details>, <summary>, <p>, <br>),
 * decode common HTML entities, and collapse excessive blank lines.
 */
export function cleanReleaseNotesText(raw?: string): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/\r\n?/g, '\n');
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(?:p|div|li|tr|h[1-6]|summary|details|ul|ol|blockquote|section|article)\s*>/gi, '\n');
  text = text.replace(/<(?:p|div|li|tr|h[1-6]|summary|details|ul|ol|blockquote|section|article)\b[^>]*>/gi, '\n');
  text = text.replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*\b(?:\s+[^<>]*?)?\/?>/g, '');
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/gi, '&');
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

export interface LiveReleaseInfo {
  etag?: string;
  latestVersion?: string;
  publishedAt?: string;
  releaseUrl?: string;
  releaseBody?: string;
  checkedAt: number;
}

export interface HistoryReleaseItem {
  id: number;
  version: string;
  tagName: string;
  publishedAt?: string;
  releaseUrl: string;
  assetUrl: string;
  assetName: string;
  assetSize?: number;
}

interface GitHubAssetRaw {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

/** Pick best matching release asset for platform (Android prefers arm64-v8a > universal > arm32v7). */
export function pickBestReleaseAssetClient(
  assets: GitHubAssetRaw[] | undefined,
  ext: 'ipa' | 'apk'
): { name: string; url: string; size?: number } | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const suffix = `.${ext}`;
  const candidates = assets
    .map((a) => {
      const name = typeof a?.name === 'string' ? a.name.trim() : '';
      const url = sanitizeHttpsUrl(a?.browser_download_url);
      if (!name || !url || !name.toLowerCase().endsWith(suffix)) return null;
      return {
        name,
        url,
        size: typeof a?.size === 'number' && a.size > 0 ? a.size : undefined
      };
    })
    .filter((x): x is { name: string; url: string; size: number | undefined } => x !== null);
  if (candidates.length === 0) return null;

  if (ext === 'ipa') {
    return candidates.find((c) => !/debug/i.test(c.name)) || candidates[0];
  }

  const scoreApk = (name: string): number => {
    const n = name.toLowerCase();
    let score = 0;
    const isArm64 = /(arm64-v8a|arm64v8|arm64|aarch64|v8a)/i.test(n);
    const isArm32 = /(armeabi-v7a|arm32v7|armv7|arm32|armeabi|v7a)/i.test(n);
    const isX86 = /(x86_64|x86|x64|mips)/i.test(n);
    const isUniversal = /(universal|all|fat)/i.test(n);

    if (isArm64) score += 300;
    else if (isUniversal || (!isArm32 && !isX86)) score += 200;
    else if (isArm32) score += 100;
    else score += 10;

    if (/debug/i.test(n)) score -= 500;
    if (/(unsigned|wear|tv)/i.test(n)) score -= 200;
    return score;
  };

  return [...candidates].sort((a, b) => scoreApk(b.name) - scoreApk(a.name))[0];
}

const historyCache = new Map<string, HistoryReleaseItem[]>();
const RELEASE_BODY_TIMEOUT_MS = 5000;
const RELEASE_BODY_CACHE_TTL_MS = 10 * 60 * 1000;

export type ReleaseBodyFetchResult =
  | { status: 'success'; text: string }
  | { status: 'empty' }
  | { status: 'error'; message: string };

const bodyCache = new Map<string, { result: { status: 'success'; text: string } | { status: 'empty' }; cachedAt: number }>();

export type GitHubRateLimitResult =
  | { status: 'ok'; remaining: number; limit: number; resetAt?: number }
  | { status: 'invalid'; httpStatus: number }
  | { status: 'network-error' };

export async function fetchGitHubHistoryReleases(
  repoKey: string,
  platform: 'ios' | 'android'
): Promise<{ ok: true; items: HistoryReleaseItem[] } | { ok: false; rateLimited: boolean; message: string }> {
  const normKey = repoKey.trim().toLowerCase();
  const cacheKey = `${platform}:${normKey}`;
  const hit = historyCache.get(cacheKey);
  if (hit) return { ok: true, items: hit };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
    const token = getGitHubToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/repos/${normKey}/releases?per_page=5`, {
      signal: controller.signal,
      headers
    });
    if (res.status === 401) {
      return { ok: false, rateLimited: false, message: GITHUB_TOKEN_INVALID_MSG };
    }
    if (res.status === 403 || res.status === 429) {
      return { ok: false, rateLimited: true, message: '已达 GitHub 限额（60 次/时），可在设置→进阶配置本地 Token' };
    }
    if (!res.ok) {
      return { ok: false, rateLimited: false, message: `暂无法获取历史版本（HTTP ${res.status}）` };
    }
    const raw = (await res.json()) as Array<{
      id?: number;
      tag_name?: string;
      published_at?: string;
      html_url?: string;
      draft?: boolean;
      assets?: GitHubAssetRaw[];
    }>;
    const list = Array.isArray(raw) ? raw : [];
    const ext = platform === 'android' ? 'apk' : 'ipa';
    const items: HistoryReleaseItem[] = [];
    for (const rel of list) {
      if (!rel || rel.draft) continue;
      const asset = pickBestReleaseAssetClient(rel.assets, ext);
      if (!asset) continue;
      const tagName = typeof rel.tag_name === 'string' ? rel.tag_name.trim() : '';
      const releaseUrl = sanitizeHttpsUrl(rel.html_url) || `https://github.com/${normKey}/releases`;
      items.push({
        id: typeof rel.id === 'number' ? rel.id : items.length + 1,
        tagName,
        version: tagName ? tagName.replace(/^v/i, '') : asset.name,
        publishedAt: typeof rel.published_at === 'string' ? rel.published_at : undefined,
        releaseUrl,
        assetUrl: asset.url,
        assetName: asset.name,
        assetSize: asset.size
      });
      if (items.length >= 5) break;
    }
    historyCache.set(cacheKey, items);
    return { ok: true, items };
  } catch {
    return { ok: false, rateLimited: false, message: '请求超时或网络受限，稍后再试' };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLatestGitHubReleaseBody(
  repoKey: string,
  opts?: { bypassCache?: boolean }
): Promise<ReleaseBodyFetchResult> {
  const normKey = repoKey.trim().toLowerCase();
  if (!normKey) return { status: 'empty' };

  if (!opts?.bypassCache) {
    const cachedMem = bodyCache.get(normKey);
    if (cachedMem && Date.now() - cachedMem.cachedAt < RELEASE_BODY_CACHE_TTL_MS) {
      return cachedMem.result;
    }
    const cachedEtag = getCachedLiveReleases()[normKey]?.releaseBody;
    if (cachedEtag && cachedEtag.trim()) {
      const okRes: { status: 'success'; text: string } = { status: 'success', text: cachedEtag.trim() };
      bodyCache.set(normKey, { result: okRes, cachedAt: Date.now() });
      return okRes;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RELEASE_BODY_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
    const token = getGitHubToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/repos/${normKey}/releases/latest`, {
      signal: controller.signal,
      headers
    });
    if (res.status === 401) {
      return { status: 'error', message: GITHUB_TOKEN_INVALID_MSG };
    }
    if (res.status === 403 || res.status === 429) {
      return { status: 'error', message: 'GitHub 接口限流，请稍后重试' };
    }
    if (res.status === 404) {
      const emptyRes: { status: 'empty' } = { status: 'empty' };
      bodyCache.set(normKey, { result: emptyRes, cachedAt: Date.now() });
      return emptyRes;
    }
    if (!res.ok) {
      return { status: 'error', message: '更新说明加载失败' };
    }
    const data = (await res.json()) as { body?: string | null };
    const trimmed = typeof data.body === 'string' ? cleanReleaseNotesText(data.body).slice(0, 1200) : '';
    if (!trimmed) {
      const emptyRes: { status: 'empty' } = { status: 'empty' };
      bodyCache.set(normKey, { result: emptyRes, cachedAt: Date.now() });
      return emptyRes;
    }
    const okRes: { status: 'success'; text: string } = { status: 'success', text: trimmed };
    bodyCache.set(normKey, { result: okRes, cachedAt: Date.now() });
    return okRes;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'error', message: '更新说明加载超时，请重试' };
    }
    return { status: 'error', message: '更新说明加载失败' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Real connectivity & quota check against GET /rate_limit (5s timeout, does not consume quota).
 * Never logs the token.
 */
export async function verifyGitHubTokenRateLimit(
  rawToken: string
): Promise<GitHubRateLimitResult> {
  const token = rawToken.trim();
  if (!token) return { status: 'invalid', httpStatus: 401 };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('https://api.github.com/rate_limit', {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`
      }
    });
    if (res.status === 401 || res.status === 403) {
      return { status: 'invalid', httpStatus: res.status };
    }
    if (!res.ok) {
      return { status: 'network-error' };
    }
    const data = (await res.json()) as {
      resources?: { core?: { remaining?: number; limit?: number; reset?: number } };
      rate?: { remaining?: number; limit?: number; reset?: number };
    };
    const core = data.resources?.core || data.rate;
    const remaining = typeof core?.remaining === 'number' ? core.remaining : 0;
    const limit = typeof core?.limit === 'number' ? core.limit : 0;
    const resetAt = typeof core?.reset === 'number' ? core.reset * 1000 : undefined;
    if (limit <= 0) return { status: 'network-error' };
    return { status: 'ok', remaining, limit, resetAt };
  } catch {
    return { status: 'network-error' };
  } finally {
    clearTimeout(timer);
  }
}

export interface LiveCheckTarget {
  canonicalId: string;
  repoKey: string;
}

export interface LiveCheckSummary {
  liveByRepo: Record<string, LiveReleaseInfo>;
  checkedCount: number;
  notModifiedCount: number;
  updatedCount: number;
  rateLimited: boolean;
  tokenInvalid?: boolean;
  fromCache: boolean;
  checkedAt: number | null;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

/** Extract normalized `owner/repo` from a GitHub HTTPS URL. */
export function extractGitHubRepoKey(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const match = rawUrl
    .trim()
    .match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$|\?|#)/i);
  if (!match) return null;
  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, '');
  if (!owner || !repo) return null;
  if (repo.toLowerCase() === 'search' || owner.toLowerCase() === 'topics') return null;
  return `${owner}/${repo}`.toLowerCase();
}

export function getCachedLiveReleases(): Record<string, LiveReleaseInfo> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(ETAG_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, LiveReleaseInfo>;
  } catch {
    return {};
  }
}

export function getLastLiveCheckAt(): number | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(LAST_CHECK_KEY);
    if (!raw) return null;
    const ms = Number.parseInt(raw, 10);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  } catch {
    return null;
  }
}

function saveLiveCache(
  cache: Record<string, LiveReleaseInfo>,
  checkedAt: number
): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(ETAG_CACHE_KEY, JSON.stringify(cache));
    window.localStorage.setItem(LAST_CHECK_KEY, String(checkedAt));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchLatestWithEtag(
  repoKey: string,
  cached: LiveReleaseInfo | undefined,
  token: string
): Promise<
  | { kind: '304' }
  | { kind: '200'; info: LiveReleaseInfo }
  | { kind: 'unauthorized' }
  | { kind: 'ratelimit' }
  | { kind: 'skip' }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json'
    };
    if (cached?.etag) {
      headers['If-None-Match'] = cached.etag;
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`https://api.github.com/repos/${repoKey}/releases/latest`, {
      signal: controller.signal,
      headers
    });

    if (res.status === 304) {
      return { kind: '304' };
    }
    if (res.status === 401) {
      return { kind: 'unauthorized' };
    }
    if (res.status === 403 || res.status === 429) {
      return { kind: 'ratelimit' };
    }
    if (!res.ok) {
      return { kind: 'skip' };
    }

    const etag = res.headers.get('ETag') || res.headers.get('etag') || undefined;
    const data = (await res.json()) as {
      tag_name?: string;
      published_at?: string;
      html_url?: string;
      body?: string | null;
    };
    const rawTag = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
    const latestVersion = rawTag ? rawTag.replace(/^v/i, '') : cached?.latestVersion;
    const publishedAt =
      typeof data.published_at === 'string' ? data.published_at : cached?.publishedAt;
    const releaseUrl = sanitizeHttpsUrl(data.html_url) || cached?.releaseUrl;
    const versionChanged = Boolean(
      latestVersion && cached?.latestVersion && latestVersion !== cached.latestVersion
    );
    const cleanedBody = typeof data.body === 'string' ? cleanReleaseNotesText(data.body).slice(0, 1200) : '';
    const releaseBody =
      cleanedBody
        ? cleanedBody
        : versionChanged
          ? undefined
          : cached?.releaseBody;

    return {
      kind: '200',
      info: {
        ...(etag ? { etag } : {}),
        ...(latestVersion ? { latestVersion } : {}),
        ...(publishedAt ? { publishedAt } : {}),
        ...(releaseUrl ? { releaseUrl } : {}),
        ...(releaseBody ? { releaseBody } : {}),
        checkedAt: Date.now()
      }
    };
  } catch {
    return { kind: 'skip' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Concurrently check latest GitHub releases for favorited repos using persisted ETags.
 * Hitting HTTP 304 does not count against GitHub's 60 req/hr unauthenticated limit.
 */
export async function checkFavoritesLiveUpdates(
  targets: LiveCheckTarget[],
  opts?: { force?: boolean }
): Promise<LiveCheckSummary> {
  const existingCache = getCachedLiveReleases();
  const lastCheckAt = getLastLiveCheckAt();
  const now = Date.now();

  if (
    !opts?.force &&
    lastCheckAt &&
    now - lastCheckAt < AUTO_LIVE_CHECK_INTERVAL_MS
  ) {
    return {
      liveByRepo: existingCache,
      checkedCount: 0,
      notModifiedCount: 0,
      updatedCount: 0,
      rateLimited: false,
      fromCache: true,
      checkedAt: lastCheckAt
    };
  }

  const uniqueRepos = Array.from(
    new Set(targets.map((t) => t.repoKey.trim().toLowerCase()).filter(Boolean))
  );
  if (uniqueRepos.length === 0) {
    return {
      liveByRepo: existingCache,
      checkedCount: 0,
      notModifiedCount: 0,
      updatedCount: 0,
      rateLimited: false,
      fromCache: false,
      checkedAt: lastCheckAt
    };
  }

  const token = getGitHubToken();
  const nextCache: Record<string, LiveReleaseInfo> = { ...existingCache };
  let cursor = 0;
  let checkedCount = 0;
  let notModifiedCount = 0;
  let updatedCount = 0;
  let successCount = 0;
  let rateLimited = false;
  let tokenInvalid = false;

  const worker = async () => {
    while (!rateLimited && !tokenInvalid) {
      const idx = cursor;
      cursor += 1;
      if (idx >= uniqueRepos.length) break;
      const repoKey = uniqueRepos[idx];
      checkedCount += 1;
      const result = await fetchLatestWithEtag(repoKey, nextCache[repoKey], token);
      if (result.kind === 'unauthorized') {
        tokenInvalid = true;
        break;
      }
      if (result.kind === 'ratelimit') {
        rateLimited = true;
        break;
      }
      if (result.kind === '304') {
        successCount += 1;
        notModifiedCount += 1;
        if (nextCache[repoKey]) {
          nextCache[repoKey] = { ...nextCache[repoKey], checkedAt: Date.now() };
        }
      } else if (result.kind === '200') {
        successCount += 1;
        updatedCount += 1;
        nextCache[repoKey] = result.info;
      } else {
        if (nextCache[repoKey]) {
          nextCache[repoKey] = { ...nextCache[repoKey], checkedAt: Date.now() };
        }
      }
    }
  };

  const workers = Array.from(
    { length: Math.min(CONCURRENCY_LIMIT, uniqueRepos.length) },
    () => worker()
  );
  await Promise.all(workers);

  const finalCheckedAt = successCount > 0 ? Date.now() : lastCheckAt;
  if (successCount > 0 && finalCheckedAt !== null) {
    saveLiveCache(nextCache, finalCheckedAt);
  }

  return {
    liveByRepo: nextCache,
    checkedCount,
    notModifiedCount,
    updatedCount,
    rateLimited,
    tokenInvalid,
    fromCache: false,
    checkedAt: finalCheckedAt
  };
}
