import { getGitHubToken } from './storage';
import { sanitizeHttpsUrl } from './url';

const ETAG_CACHE_KEY = 'polaris:gh-etag-cache:v1';
const LAST_CHECK_KEY = 'polaris:gh-fav-last-check:v1';
export const AUTO_LIVE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
const CONCURRENCY_LIMIT = 4;
const REQUEST_TIMEOUT_MS = 6500;

export interface LiveReleaseInfo {
  etag?: string;
  latestVersion?: string;
  publishedAt?: string;
  releaseUrl?: string;
  checkedAt: number;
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
  fromCache: boolean;
  checkedAt: number;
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
    };
    const rawTag = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
    const latestVersion = rawTag ? rawTag.replace(/^v/i, '') : cached?.latestVersion;
    const publishedAt =
      typeof data.published_at === 'string' ? data.published_at : cached?.publishedAt;
    const releaseUrl = sanitizeHttpsUrl(data.html_url) || cached?.releaseUrl;

    return {
      kind: '200',
      info: {
        ...(etag ? { etag } : {}),
        ...(latestVersion ? { latestVersion } : {}),
        ...(publishedAt ? { publishedAt } : {}),
        ...(releaseUrl ? { releaseUrl } : {}),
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
      checkedAt: lastCheckAt || now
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

  const worker = async () => {
    while (!rateLimited) {
      const idx = cursor;
      cursor += 1;
      if (idx >= uniqueRepos.length) break;
      const repoKey = uniqueRepos[idx];
      checkedCount += 1;
      const result = await fetchLatestWithEtag(repoKey, nextCache[repoKey], token);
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

  const finalCheckedAt = successCount > 0 ? Date.now() : lastCheckAt || now;
  if (successCount > 0 || !rateLimited) {
    saveLiveCache(nextCache, finalCheckedAt);
  }

  return {
    liveByRepo: nextCache,
    checkedCount,
    notModifiedCount,
    updatedCount,
    rateLimited,
    fromCache: false,
    checkedAt: finalCheckedAt
  };
}
