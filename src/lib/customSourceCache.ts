import type { AppEntry } from '@/types/contract';

const CUSTOM_SOURCE_CACHE_KEY = 'polaris:custom-source-cache:v1';
export const CUSTOM_SOURCE_STALE_MS = 30 * 60 * 1000;

export interface CachedCustomSourceData {
  sourceName: string;
  sourceIconUrl?: string;
  tintColor?: string;
  apps: AppEntry[];
  lastRefreshedAt: number;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function readCustomSourceCache(): Record<string, CachedCustomSourceData> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_SOURCE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, CachedCustomSourceData>;
  } catch {
    return {};
  }
}

function compactAppsForCache(apps: AppEntry[], maxNotesLen: number): AppEntry[] {
  return apps.map((app) => ({
    ...app,
    ...(typeof app.releaseNotes === 'string' && app.releaseNotes.length > maxNotesLen
      ? { releaseNotes: `${app.releaseNotes.slice(0, maxNotesLen).trim()}...` }
      : {})
  }));
}

export function saveCustomSourceCacheEntry(
  sourceId: string,
  data: CachedCustomSourceData
): void {
  if (!isBrowser() || !sourceId) return;
  const cache = readCustomSourceCache();
  cache[sourceId] = {
    sourceName: data.sourceName,
    ...(data.sourceIconUrl ? { sourceIconUrl: data.sourceIconUrl } : {}),
    ...(data.tintColor ? { tintColor: data.tintColor } : {}),
    apps: data.apps,
    lastRefreshedAt: data.lastRefreshedAt
  };
  try {
    window.localStorage.setItem(CUSTOM_SOURCE_CACHE_KEY, JSON.stringify(cache));
    return;
  } catch {
    // Quota fallback 1: trim releaseNotes to 400 chars
  }
  try {
    const trimmedCache: Record<string, CachedCustomSourceData> = {};
    for (const [k, v] of Object.entries(cache)) {
      trimmedCache[k] = { ...v, apps: compactAppsForCache(v.apps, 400) };
    }
    window.localStorage.setItem(CUSTOM_SOURCE_CACHE_KEY, JSON.stringify(trimmedCache));
    return;
  } catch {
    // Quota fallback 2: drop releaseNotes completely
  }
  try {
    const leanCache: Record<string, CachedCustomSourceData> = {};
    for (const [k, v] of Object.entries(cache)) {
      leanCache[k] = {
        ...v,
        apps: v.apps.map(({ releaseNotes: _rn, ...rest }) => rest)
      };
    }
    window.localStorage.setItem(CUSTOM_SOURCE_CACHE_KEY, JSON.stringify(leanCache));
    return;
  } catch {
    // Quota fallback 3: evict other sources and keep only the current lean entry
  }
  try {
    const singleLean: Record<string, CachedCustomSourceData> = {
      [sourceId]: {
        ...cache[sourceId],
        apps: cache[sourceId].apps.map(({ releaseNotes: _rn, ...rest }) => rest)
      }
    };
    window.localStorage.setItem(CUSTOM_SOURCE_CACHE_KEY, JSON.stringify(singleLean));
  } catch {
    // Final fallback: clear custom source cache so favorites/prefs are never starved
    try {
      window.localStorage.removeItem(CUSTOM_SOURCE_CACHE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
}

export function removeCustomSourceCacheEntry(sourceId: string): void {
  if (!isBrowser() || !sourceId) return;
  try {
    const cache = readCustomSourceCache();
    if (!(sourceId in cache)) return;
    delete cache[sourceId];
    window.localStorage.setItem(CUSTOM_SOURCE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage errors
  }
}

export function isCustomSourceStale(
  entry?: CachedCustomSourceData,
  now = Date.now()
): boolean {
  if (!entry || !Array.isArray(entry.apps)) return true;
  if (typeof entry.lastRefreshedAt !== 'number' || entry.lastRefreshedAt <= 0) return true;
  return now - entry.lastRefreshedAt >= CUSTOM_SOURCE_STALE_MS;
}

/** Build a lookup map of all cached custom source apps (both iOS and Android) keyed by canonicalId. */
export function buildCustomSourceAppMap(): Record<string, AppEntry> {
  const cache = readCustomSourceCache();
  const map: Record<string, AppEntry> = {};
  for (const entry of Object.values(cache)) {
    if (!entry || !Array.isArray(entry.apps)) continue;
    for (const app of entry.apps) {
      if (!app?.canonicalId) continue;
      const existing = map[app.canonicalId];
      if (!existing) {
        map[app.canonicalId] = app;
        continue;
      }
      const prevTime = Date.parse(existing.versionDate || existing.updatedAt || '');
      const nextTime = Date.parse(app.versionDate || app.updatedAt || '');
      if (Number.isFinite(nextTime) && (!Number.isFinite(prevTime) || nextTime > prevTime)) {
        map[app.canonicalId] = app;
      }
    }
  }
  return map;
}
