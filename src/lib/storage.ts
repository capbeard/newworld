import {
  type AppEntry,
  type AppIconTheme,
  type CustomSource,
  type CustomSourceKind,
  type ExportPayloadV4,
  type FavoriteRecord,
  type FavoriteSnapshot,
  type FavoriteType,
  type IosSignerId,
  type Platform,
  type ThemeMode,
  type UserPrefs
} from '@/types/contract';
import { detectCustomSourceKind } from './altsource';
import {
  isSafeHttpsUrl,
  isSafeSourceUrl,
  sanitizeAvatarSrc,
  sanitizeHttpsUrl,
  sanitizeSourceUrl
} from './url';

export const STORAGE_KEYS = {
  favorites: 'polaris:favorites:v3',
  prefs: 'polaris:prefs:v3',
  customSources: 'polaris:custom-sources:v3',
  updatableCount: 'polaris:updatable-count:v1',
  notifyState: 'polaris:local-notify-state:v1',
  githubToken: 'polaris:github-pat:v1',
  appsTab: 'polaris:apps-tab:v1'
} as const;

const ORPHANED_STORAGE_KEYS = [
  'polaris:read-picks:v1',
  'polaris:daily-picks-collapsed:v1',
  'nw:read-picks:v1',
  'nw:daily-picks-collapsed:v1'
] as const;

const LEGACY_MIGRATION_PAIRS: ReadonlyArray<{ target: string; sources: readonly string[] }> = [
  { target: STORAGE_KEYS.favorites, sources: ['nw:favorites:v3', 'nw:favorites:v2'] },
  { target: STORAGE_KEYS.prefs, sources: ['nw:prefs:v3', 'nw:prefs:v2'] },
  { target: STORAGE_KEYS.customSources, sources: ['nw:custom-sources:v3', 'nw:custom-sources:v2'] },
  { target: STORAGE_KEYS.updatableCount, sources: ['nw:updatable-count:v1'] },
  { target: STORAGE_KEYS.notifyState, sources: ['nw:local-notify-state:v1'] }
];

export const STORAGE_CHANGE_EVENT = 'polaris:storage-change';

let migrationDone = false;

/**
 * Lossless one-shot migration from legacy `nw:*` localStorage/sessionStorage keys to `polaris:*`.
 * Verifies copied JSON before deleting legacy keys so no user data is lost.
 */
export function migrateLegacyNwStorage(): void {
  if (!isBrowser()) return;
  try {
    for (const pair of LEGACY_MIGRATION_PAIRS) {
      const hasTarget = window.localStorage.getItem(pair.target) !== null;
      let migrated = hasTarget;
      for (const legacyKey of pair.sources) {
        const legacyRaw = window.localStorage.getItem(legacyKey);
        if (legacyRaw === null) continue;
        if (!migrated) {
          try {
            // Validate JSON before copying (updatableCount may be numeric string)
            JSON.parse(legacyRaw);
            window.localStorage.setItem(pair.target, legacyRaw);
            const verified = window.localStorage.getItem(pair.target);
            if (verified !== null) {
              JSON.parse(verified);
              migrated = true;
            }
          } catch {
            // Leave legacy key untouched if corrupt
            continue;
          }
        }
        if (migrated) {
          window.localStorage.removeItem(legacyKey);
        }
      }
    }

    // One-shot cleanup of orphaned keys from removed Daily Picks feature
    for (const orphanKey of ORPHANED_STORAGE_KEYS) {
      window.localStorage.removeItem(orphanKey);
    }

    if (typeof window.sessionStorage !== 'undefined') {
      const sessionPairs: ReadonlyArray<[string, string]> = [
        ['nw:mirror-bench:v1', 'polaris:mirror-bench:v1'],
        ['nw:update-popup-dismissed', 'polaris:update-popup-dismissed']
      ];
      for (const [oldKey, newKey] of sessionPairs) {
        const oldVal = window.sessionStorage.getItem(oldKey);
        if (oldVal !== null) {
          if (window.sessionStorage.getItem(newKey) === null) {
            window.sessionStorage.setItem(newKey, oldVal);
          }
          window.sessionStorage.removeItem(oldKey);
        }
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

function ensureMigrated(): void {
  if (migrationDone || !isBrowser()) return;
  migrationDone = true;
  migrateLegacyNwStorage();
}

const VALID_FAVORITE_TYPES = new Set<FavoriteType>([
  'feed',
  'app',
  'guide',
  'docker',
  'enhancement'
]);

const VALID_SOURCE_KINDS = new Set<CustomSourceKind>([
  'altsource',
  'fdroid',
  'polaris',
  'newworld'
]);

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function emitStorageChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(STORAGE_CHANGE_EVENT));
  }
}

function readJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): boolean {
  if (!isBrowser()) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    emitStorageChange();
    return true;
  } catch {
    return false;
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj?: Partial<T>): Partial<T> {
  if (!obj || typeof obj !== 'object') return {};
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) result[k] = v;
  }
  return result as Partial<T>;
}

function generateCustomSourceId(): string {
  return `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function detectInitialPlatform(): Platform {
  if (typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)) {
    return 'android';
  }
  return 'ios';
}

const VALID_IOS_SIGNERS = new Set<IosSignerId>([
  'lcsign',
  'feather',
  'sidestore',
  'altstore',
  'trollstore'
]);

export function getDefaultPrefs(): UserPrefs {
  return {
    theme: 'system',
    defaultHomeTab: 'apps',
    appIcon: 'pro',
    defaultSigner: 'lcsign',
    platform: 'ios',
    onboarding: {
      appsIos: 'pending',
      appsAndroid: 'pending',
      selfhost: 'pending'
    },
    mirror: {
      enabled: false,
      mode: 'auto',
      activeMirrorId: 'ghfast',
      customPrefix: ''
    },
    telegramOverride: {
      channelUrl: '',
      feedbackUrl: ''
    },
    localUpdateNotifyEnabled: true,
    resignReminderEnabled: false
  };
}

/** Resolve baseline version used by "收藏即追踪" update radar. */
export function getFavoriteTrackedVersion(fav: FavoriteRecord): string | undefined {
  const tracked = fav.trackedVersion?.trim();
  if (tracked) return tracked;
  const dl = fav.downloadedVersion?.trim();
  if (dl) return dl;
  const snap = fav.snapshot?.version?.trim();
  return snap || undefined;
}

function normalizeCanonical(type: FavoriteType, id: string): string {
  if (id.includes(':')) return id;
  if (type === 'app') return `ios:${id}`;
  if (type === 'docker') return `docker:${id}`;
  if (type === 'enhancement') return `enh:${id}`;
  return `${type}:${id}`;
}

export function buildAppFavoriteSnapshot(app: AppEntry): FavoriteSnapshot {
  const primary = app.channels[0];
  const safeUrl = sanitizeSourceUrl(primary?.url);
  const safeIcon = sanitizeAvatarSrc(app.iconUrl);
  const safeRepo = sanitizeHttpsUrl(app.repoUrl);
  const version = primary?.version || app.latestVersion;
  const sizeBytes =
    typeof primary?.sizeBytes === 'number' && primary.sizeBytes > 0
      ? primary.sizeBytes
      : undefined;
  const stars =
    typeof app.stars === 'number' && app.stars > 0 ? app.stars : undefined;
  const updatedAt = app.versionDate || app.updatedAt || primary?.releasedAt;

  return {
    title: app.name,
    summary: app.summary,
    category: app.category,
    ...(safeUrl ? { url: safeUrl } : {}),
    ...(safeIcon ? { iconUrl: safeIcon } : {}),
    ...(version ? { version } : {}),
    ...(stars !== undefined ? { stars } : {}),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    ...(updatedAt ? { updatedAt } : {}),
    ...(app.author ? { author: app.author } : {}),
    ...(safeRepo ? { repoUrl: safeRepo } : {}),
    ...(typeof app.isOfficial === 'boolean' ? { isOfficial: app.isOfficial } : {})
  };
}

function normalizeFavoriteItem(raw: unknown): FavoriteRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const type =
    typeof rec.type === 'string' && VALID_FAVORITE_TYPES.has(rec.type as FavoriteType)
      ? (rec.type as FavoriteType)
      : null;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  if (!type || !id) return null;

  const snapRaw =
    rec.snapshot && typeof rec.snapshot === 'object'
      ? (rec.snapshot as Record<string, unknown>)
      : {};
  const rawUrl = typeof snapRaw.url === 'string' ? snapRaw.url.trim() : '';
  const rawIconUrl = typeof snapRaw.iconUrl === 'string' ? snapRaw.iconUrl.trim() : '';
  const rawRepoUrl = typeof snapRaw.repoUrl === 'string' ? snapRaw.repoUrl.trim() : '';

  return {
    canonicalId:
      typeof rec.canonicalId === 'string' && rec.canonicalId
        ? rec.canonicalId
        : normalizeCanonical(type, id),
    type,
    id,
    starred: typeof rec.starred === 'boolean' ? rec.starred : true,
    savedAt: typeof rec.savedAt === 'string' ? rec.savedAt : new Date().toISOString(),
    trackedVersion:
      typeof rec.trackedVersion === 'string' && rec.trackedVersion.trim()
        ? rec.trackedVersion.trim()
        : typeof rec.downloadedVersion === 'string' && rec.downloadedVersion.trim()
          ? rec.downloadedVersion.trim()
          : typeof snapRaw.version === 'string' && snapRaw.version.trim()
            ? snapRaw.version.trim()
            : undefined,
    downloadedVersion:
      typeof rec.downloadedVersion === 'string' && rec.downloadedVersion.trim()
        ? rec.downloadedVersion.trim()
        : undefined,
    downloadedAt: typeof rec.downloadedAt === 'string' ? rec.downloadedAt : undefined,
    ignoredVersion:
      typeof rec.ignoredVersion === 'string' && rec.ignoredVersion.trim()
        ? rec.ignoredVersion.trim()
        : undefined,
    pinned: Boolean(rec.pinned),
    pinnedAt: typeof rec.pinnedAt === 'string' && rec.pinnedAt.trim() ? rec.pinnedAt.trim() : undefined,
    ...(rec.trackingPaused === true ? { trackingPaused: true } : {}),
    snapshot: {
      title: typeof snapRaw.title === 'string' && snapRaw.title ? snapRaw.title : id,
      summary: typeof snapRaw.summary === 'string' ? snapRaw.summary : '',
      category: typeof snapRaw.category === 'string' ? snapRaw.category : 'other',
      url: rawUrl && isSafeSourceUrl(rawUrl) ? rawUrl : undefined,
      iconUrl: rawIconUrl ? sanitizeAvatarSrc(rawIconUrl) : undefined,
      version: typeof snapRaw.version === 'string' && snapRaw.version ? snapRaw.version : undefined,
      stars:
        typeof snapRaw.stars === 'number' && Number.isFinite(snapRaw.stars) && snapRaw.stars > 0
          ? snapRaw.stars
          : undefined,
      sizeBytes:
        typeof snapRaw.sizeBytes === 'number' && Number.isFinite(snapRaw.sizeBytes) && snapRaw.sizeBytes > 0
          ? snapRaw.sizeBytes
          : undefined,
      updatedAt:
        typeof snapRaw.updatedAt === 'string' && snapRaw.updatedAt ? snapRaw.updatedAt : undefined,
      author: typeof snapRaw.author === 'string' && snapRaw.author ? snapRaw.author : undefined,
      repoUrl: rawRepoUrl && isSafeHttpsUrl(rawRepoUrl) ? rawRepoUrl : undefined,
      isOfficial: typeof snapRaw.isOfficial === 'boolean' ? snapRaw.isOfficial : undefined,
      archiveMonth:
        typeof snapRaw.archiveMonth === 'string' ? snapRaw.archiveMonth : undefined,
      keyPoints: Array.isArray(snapRaw.keyPoints)
        ? snapRaw.keyPoints.filter((k): k is string => typeof k === 'string')
        : undefined,
      background:
        typeof snapRaw.background === 'string' ? snapRaw.background : undefined,
      sourceName:
        typeof snapRaw.sourceName === 'string' ? snapRaw.sourceName : undefined,
      publishedAt:
        typeof snapRaw.publishedAt === 'string' ? snapRaw.publishedAt : undefined,
      feedId: typeof snapRaw.feedId === 'string' ? snapRaw.feedId : undefined,
      targetId: typeof snapRaw.targetId === 'string' ? snapRaw.targetId : undefined
    }
  };
}

function normalizeAppTitleKey(title?: string): string {
  return String(title || '')
    .toLowerCase()
    .replace(/[\s._\-()（）【】[\]·]+/g, '')
    .trim();
}

function getPlatformScope(canonicalId: string): string {
  if (canonicalId.startsWith('android:')) return 'android';
  if (canonicalId.startsWith('ios:')) return 'ios';
  if (canonicalId.startsWith('docker:')) return 'docker';
  return 'other';
}

function isNonCustomPlatformId(canonicalId: string): string | null {
  const stripped = canonicalId.replace(/^(ios|android|docker):/, '');
  if (!stripped || stripped === canonicalId || stripped.startsWith('custom:') || stripped.startsWith('gh:')) {
    return null;
  }
  return stripped;
}

export function extractNormalizedRepoKey(
  canonicalId?: string,
  repoUrl?: string,
  url?: string
): string | null {
  if (canonicalId) {
    const ghIdMatch = canonicalId.match(
      /^(?:ios|android|docker):gh:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/i
    );
    if (ghIdMatch) return ghIdMatch[1].replace(/\.git$/i, '').toLowerCase();
  }
  for (const raw of [repoUrl, url]) {
    if (!raw || typeof raw !== 'string') continue;
    const m = raw
      .trim()
      .match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$|\?|#)/i);
    if (m && m[1] && m[2]) {
      const owner = m[1].toLowerCase();
      const repo = m[2].replace(/\.git$/i, '').toLowerCase();
      if (repo !== 'search' && owner !== 'topics') {
        return `${owner}/${repo}`;
      }
    }
  }
  return null;
}

export interface FavoriteMatchCandidate {
  type: FavoriteType;
  id?: string;
  canonicalId: string;
  title?: string;
  url?: string;
  repoUrl?: string;
}

function matchesFavoriteItem(item: FavoriteRecord, candidate: FavoriteMatchCandidate): boolean {
  const isGhIdA = /^(?:ios|android|docker):gh:/i.test(item.canonicalId);
  const isGhIdB = /^(?:ios|android|docker):gh:/i.test(candidate.canonicalId);

  if (
    item.canonicalId === candidate.canonicalId ||
    ((isGhIdA || isGhIdB) &&
      item.canonicalId.toLowerCase() === candidate.canonicalId.toLowerCase())
  ) {
    return true;
  }
  if (
    candidate.id &&
    item.type === candidate.type &&
    (item.id === candidate.id ||
      ((isGhIdA || isGhIdB) && item.id.toLowerCase() === candidate.id.toLowerCase()))
  ) {
    return true;
  }
  if (item.type !== candidate.type) return false;

  if (candidate.type === 'app') {
    const scopeA = getPlatformScope(item.canonicalId);
    const scopeB = getPlatformScope(candidate.canonicalId);
    const idA = isNonCustomPlatformId(item.canonicalId);
    const idB = isNonCustomPlatformId(candidate.canonicalId);

    // Distinct explicit non-gh app IDs / bundleIds must never collide even if they share a GitHub repo.
    if (idA && idB && idA.toLowerCase() !== idB.toLowerCase()) {
      return false;
    }
    // Distinct :custom: placeholder IDs must not collapse into each other when sharing a repo URL.
    if (
      item.canonicalId.includes(':custom:') &&
      candidate.canonicalId.includes(':custom:') &&
      item.canonicalId !== candidate.canonicalId
    ) {
      return false;
    }

    const repoA = extractNormalizedRepoKey(item.canonicalId, item.snapshot.repoUrl, item.snapshot.url);
    const repoB = extractNormalizedRepoKey(candidate.canonicalId, candidate.repoUrl, candidate.url);

    // Strict owner/repo matching for GitHub apps: NEVER fall back to fuzzy title matching!
    if (repoA || repoB || isGhIdA || isGhIdB) {
      if (scopeA === scopeB) {
        if (repoA && repoB && repoA === repoB) return true;
        if (idA && idB && idA === idB) return true;
      }
      return false;
    }

    if (scopeA === scopeB) {
      if (idA && idB && idA === idB) return true;
      const titleA = normalizeAppTitleKey(item.snapshot.title);
      const titleB = normalizeAppTitleKey(candidate.title);
      if (titleA && titleB && titleA.length >= 2 && titleA === titleB) return true;
    }
  }

  if (candidate.url && item.snapshot.url && item.snapshot.url === candidate.url) {
    return true;
  }
  return false;
}

export function isAppFavorited(
  favorites: FavoriteRecord[],
  app: { canonicalId: string; name: string; url?: string; repoUrl?: string }
): boolean {
  return favorites.some((item) =>
    matchesFavoriteItem(item, {
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      title: app.name,
      url: app.url,
      repoUrl: app.repoUrl
    })
  );
}

export function findMatchingFavorite(
  favorites: FavoriteRecord[],
  app: { canonicalId: string; name: string; url?: string; repoUrl?: string }
): FavoriteRecord | undefined {
  return favorites.find((item) =>
    matchesFavoriteItem(item, {
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      title: app.name,
      url: app.url,
      repoUrl: app.repoUrl
    })
  );
}

export function getFavorites(): FavoriteRecord[] {
  ensureMigrated();
  const list = readJson<unknown>(STORAGE_KEYS.favorites, []);
  if (!Array.isArray(list)) return [];
  const normalized = list
    .map(normalizeFavoriteItem)
    .filter((item): item is FavoriteRecord => item !== null);
  const seenIds = new Set<string>();
  const deduped: FavoriteRecord[] = [];
  for (const item of normalized) {
    const key = /^(?:ios|android|docker):gh:/i.test(item.canonicalId)
      ? item.canonicalId.toLowerCase()
      : item.canonicalId;
    if (seenIds.has(key)) continue;
    seenIds.add(key);
    deduped.push(item);
  }
  return deduped;
}

export function isFavorited(type: FavoriteType, id: string, title?: string, url?: string): boolean {
  const canonical = normalizeCanonical(type, id);
  return getFavorites().some((item) =>
    matchesFavoriteItem(item, { type, id, canonicalId: canonical, title, url })
  );
}

export function toggleFavorite(record: {
  type: FavoriteType;
  id: string;
  canonicalId?: string;
  snapshot: FavoriteRecord['snapshot'];
}): boolean | null {
  const current = getFavorites();
  const canonical = record.canonicalId || normalizeCanonical(record.type, record.id);
  const idx = current.findIndex((item) =>
    matchesFavoriteItem(item, {
      type: record.type,
      id: record.id,
      canonicalId: canonical,
      title: record.snapshot.title,
      url: record.snapshot.url,
      repoUrl: record.snapshot.repoUrl
    })
  );
  if (idx >= 0) {
    current.splice(idx, 1);
    const ok = writeJson(STORAGE_KEYS.favorites, current);
    return ok ? false : null;
  }
  const next: FavoriteRecord = {
    canonicalId: canonical,
    type: record.type,
    id: record.id,
    starred: true,
    savedAt: new Date().toISOString(),
    trackedVersion: record.snapshot.version?.trim() || undefined,
    snapshot: {
      ...record.snapshot,
      url:
        record.snapshot.url && isSafeSourceUrl(record.snapshot.url)
          ? record.snapshot.url
          : undefined
    }
  };
  const ok = writeJson(STORAGE_KEYS.favorites, [next, ...current]);
  return ok ? true : null;
}

export function removeFavorite(type: FavoriteType, id: string): void {
  const canonical = normalizeCanonical(type, id);
  const next = getFavorites().filter(
    (item) => !matchesFavoriteItem(item, { type, id, canonicalId: canonical })
  );
  writeJson(STORAGE_KEYS.favorites, next);
}

/** Auto-favorite an item on download and track downloadedVersion + downloadedAt in the same store. */
export function recordDownloadFavorite(record: {
  type: 'app' | 'docker';
  id: string;
  canonicalId: string;
  version?: string;
  snapshot: FavoriteRecord['snapshot'];
}): FavoriteRecord {
  const current = getFavorites();
  const now = new Date().toISOString();
  const canonical = record.canonicalId || normalizeCanonical(record.type, record.id);
  const idx = current.findIndex((item) =>
    matchesFavoriteItem(item, {
      type: record.type,
      id: record.id,
      canonicalId: canonical,
      title: record.snapshot.title,
      url: record.snapshot.url,
      repoUrl: record.snapshot.repoUrl
    })
  );
  const existing = idx >= 0 ? current[idx] : undefined;
  const safeUrl =
    record.snapshot.url && isSafeSourceUrl(record.snapshot.url)
      ? record.snapshot.url
      : existing?.snapshot.url;

  const nextVer = record.version?.trim() || existing?.trackedVersion || existing?.downloadedVersion;
  const updated: FavoriteRecord = {
    canonicalId: canonical,
    type: record.type,
    id: record.id,
    starred: true,
    savedAt: existing?.savedAt || now,
    trackedVersion: nextVer,
    downloadedVersion: record.version?.trim() || existing?.downloadedVersion,
    downloadedAt: now,
    ignoredVersion: record.version?.trim() ? undefined : existing?.ignoredVersion,
    pinned: existing?.pinned,
    pinnedAt: existing?.pinnedAt,
    trackingPaused: existing?.trackingPaused,
    snapshot: {
      ...(existing?.snapshot || {}),
      ...record.snapshot,
      url: safeUrl,
      ...(existing?.snapshot.iconUrl && !record.snapshot.iconUrl
        ? { iconUrl: existing.snapshot.iconUrl }
        : {}),
      ...(existing?.snapshot.feedId && !record.snapshot.feedId
        ? { feedId: existing.snapshot.feedId }
        : {}),
      ...(existing?.snapshot.targetId && !record.snapshot.targetId
        ? { targetId: existing.snapshot.targetId }
        : {})
    }
  };

  if (idx >= 0) {
    current.splice(idx, 1);
  }
  writeJson(STORAGE_KEYS.favorites, [updated, ...current]);
  return updated;
}

/** Mark a favorited app as installed at the given latest version, clearing any skipped flag. */
export function markFavoriteInstalled(canonicalId: string, latestVersion: string): boolean {
  const ver = latestVersion.trim();
  if (!canonicalId || !ver) return false;
  const current = getFavorites();
  const idx = current.findIndex((item) => item.canonicalId === canonicalId);
  if (idx < 0) return false;
  const now = new Date().toISOString();
  current[idx] = {
    ...current[idx],
    trackedVersion: ver,
    downloadedVersion: ver,
    downloadedAt: now,
    ignoredVersion: undefined
  };
  writeJson(STORAGE_KEYS.favorites, current);
  return true;
}

/** Toggle pin state for frequently watched favorites. */
export function toggleFavoritePin(canonicalId: string): boolean {
  if (!canonicalId) return false;
  const current = getFavorites();
  const idx = current.findIndex((item) => item.canonicalId === canonicalId);
  if (idx < 0) return false;
  const nextPinned = !current[idx].pinned;
  current[idx] = {
    ...current[idx],
    pinned: nextPinned,
    pinnedAt: nextPinned ? new Date().toISOString() : undefined
  };
  writeJson(STORAGE_KEYS.favorites, current);
  return nextPinned;
}

/** Toggle tracking-paused state for a favorited app; paused items stay silent across badges & notifications. */
export function toggleFavoriteTrackingPaused(canonicalId: string): boolean {
  if (!canonicalId) return false;
  const current = getFavorites();
  const idx = current.findIndex((item) => item.canonicalId === canonicalId);
  if (idx < 0) return false;
  const nextPaused = !Boolean(current[idx].trackingPaused);
  current[idx] = {
    ...current[idx],
    trackingPaused: nextPaused ? true : undefined
  };
  writeJson(STORAGE_KEYS.favorites, current);
  return nextPaused;
}

/** Skip update alerts for a specific version; newer versions will automatically alert again. */
export function skipFavoriteVersion(canonicalId: string, versionToSkip: string): boolean {
  const ver = versionToSkip.trim();
  if (!canonicalId || !ver) return false;
  const current = getFavorites();
  const idx = current.findIndex((item) => item.canonicalId === canonicalId);
  if (idx < 0) return false;
  current[idx] = {
    ...current[idx],
    ignoredVersion: ver
  };
  writeJson(STORAGE_KEYS.favorites, current);
  return true;
}

/** Batch mark multiple favorited apps as installed at their latest versions. */
export function markAllFavoritesInstalled(
  entries: Array<{ canonicalId: string; latestVersion: string }>
): number {
  if (entries.length === 0) return 0;
  const verMap = new Map<string, string>();
  for (const e of entries) {
    const v = e.latestVersion.trim();
    if (e.canonicalId && v) verMap.set(e.canonicalId, v);
  }
  if (verMap.size === 0) return 0;
  const current = getFavorites();
  const now = new Date().toISOString();
  let updatedCount = 0;
  const next = current.map((item) => {
    const targetVer = verMap.get(item.canonicalId);
    if (!targetVer) return item;
    updatedCount += 1;
    return {
      ...item,
      trackedVersion: targetVer,
      downloadedVersion: targetVer,
      downloadedAt: now,
      ignoredVersion: undefined
    };
  });
  if (updatedCount > 0) {
    writeJson(STORAGE_KEYS.favorites, next);
  }
  return updatedCount;
}

/** Local-only optional GitHub Personal Access Token (never exported in backups). */
export function getGitHubToken(): string {
  if (!isBrowser()) return '';
  try {
    return (window.localStorage.getItem(STORAGE_KEYS.githubToken) || '').trim();
  } catch {
    return '';
  }
}

export function setGitHubToken(token: string): void {
  if (!isBrowser()) return;
  const clean = token.trim();
  try {
    if (!clean) {
      window.localStorage.removeItem(STORAGE_KEYS.githubToken);
    } else {
      window.localStorage.setItem(STORAGE_KEYS.githubToken, clean);
    }
    emitStorageChange();
  } catch {
    // Ignore quota errors gracefully
  }
}

export function clearGitHubToken(): void {
  setGitHubToken('');
}

export function getPrefs(): UserPrefs {
  ensureMigrated();
  const defaults = getDefaultPrefs();
  const raw = readJson<Record<string, unknown> | null>(STORAGE_KEYS.prefs, null);
  if (!raw || typeof raw !== 'object') {
    return {
      ...defaults,
      platform: detectInitialPlatform()
    };
  }

  const theme: ThemeMode =
    raw.theme === 'dark' || raw.theme === 'light' || raw.theme === 'system'
      ? raw.theme
      : defaults.theme;

  const platform: Platform =
    raw.platform === 'ios' ||
    raw.platform === 'android' ||
    raw.platform === 'windows' ||
    raw.platform === 'macos'
      ? raw.platform
      : defaults.platform;

  const obRaw =
    raw.onboarding && typeof raw.onboarding === 'object'
      ? (raw.onboarding as Record<string, unknown>)
      : {};
  const validOb = (v: unknown) => (v === 'done' || v === 'skipped' ? v : 'pending');

  const mRaw =
    raw.mirror && typeof raw.mirror === 'object'
      ? (raw.mirror as Record<string, unknown>)
      : {};

  const tgRaw =
    raw.telegramOverride && typeof raw.telegramOverride === 'object'
      ? (raw.telegramOverride as Record<string, unknown>)
      : {};
  const validHttps = (v: unknown) => {
    const s = typeof v === 'string' ? v.trim() : '';
    return s && isSafeHttpsUrl(s) ? s : '';
  };

  const appIcon: AppIconTheme = raw.appIcon === 'piggy' ? 'piggy' : 'pro';
  const defaultSigner: IosSignerId =
    typeof raw.defaultSigner === 'string' && VALID_IOS_SIGNERS.has(raw.defaultSigner as IosSignerId)
      ? (raw.defaultSigner as IosSignerId)
      : 'lcsign';

  const defaultHomeTab: 'apps' | 'favorites' =
    raw.defaultHomeTab === 'favorites' ? 'favorites' : 'apps';

  return {
    theme,
    defaultHomeTab,
    appIcon,
    defaultSigner,
    platform,
    onboarding: {
      appsIos: validOb(obRaw.appsIos),
      appsAndroid: validOb(obRaw.appsAndroid),
      selfhost: validOb(obRaw.selfhost)
    },
    mirror: {
      enabled: typeof mRaw.enabled === 'boolean' ? mRaw.enabled : defaults.mirror.enabled,
      mode: mRaw.mode === 'manual' ? 'manual' : 'auto',
      activeMirrorId:
        typeof mRaw.activeMirrorId === 'string' && mRaw.activeMirrorId
          ? mRaw.activeMirrorId
          : defaults.mirror.activeMirrorId,
      customPrefix: typeof mRaw.customPrefix === 'string' ? mRaw.customPrefix : ''
    },
    telegramOverride: {
      channelUrl: validHttps(tgRaw.channelUrl),
      feedbackUrl: validHttps(tgRaw.feedbackUrl)
    },
    botRemindersEnabled:
      typeof raw.botRemindersEnabled === 'boolean' ? raw.botRemindersEnabled : false,
    localUpdateNotifyEnabled:
      typeof raw.localUpdateNotifyEnabled === 'boolean'
        ? raw.localUpdateNotifyEnabled
        : true,
    resignReminderEnabled:
      typeof raw.resignReminderEnabled === 'boolean'
        ? raw.resignReminderEnabled
        : false,
    lastSignedAt:
      typeof raw.lastSignedAt === 'string' && raw.lastSignedAt.trim()
        ? raw.lastSignedAt.trim()
        : undefined
  };
}

export function resolveEffectiveTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveEffectiveTheme(mode);
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.style.colorScheme = resolved;
}

export function savePrefs(partial: Partial<UserPrefs>): UserPrefs {
  const curr = getPrefs();
  const {
    onboarding: partialOnboarding,
    mirror: partialMirror,
    telegramOverride: partialTelegram,
    ...partialTop
  } = partial;
  const next: UserPrefs = {
    ...curr,
    ...stripUndefined(partialTop as Record<string, unknown>),
    onboarding: {
      ...curr.onboarding,
      ...stripUndefined(partialOnboarding as Record<string, unknown> | undefined)
    },
    mirror: {
      ...curr.mirror,
      ...stripUndefined(partialMirror as Record<string, unknown> | undefined)
    },
    telegramOverride: {
      channelUrl: curr.telegramOverride?.channelUrl || '',
      feedbackUrl: curr.telegramOverride?.feedbackUrl || '',
      ...stripUndefined(partialTelegram as Record<string, unknown> | undefined)
    }
  };
  writeJson(STORAGE_KEYS.prefs, next);
  applyThemeToDocument(next.theme);
  return next;
}

function normalizeCustomSource(raw: unknown): CustomSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const url = typeof s.url === 'string' ? s.url.trim() : '';
  if (!isSafeSourceUrl(url)) return null;

  const detected = detectCustomSourceKind(url);
  const kind: CustomSourceKind =
    typeof s.kind === 'string' && VALID_SOURCE_KINDS.has(s.kind as CustomSourceKind)
      ? (s.kind === 'newworld' ? 'polaris' : (s.kind as CustomSourceKind))
      : detected?.kind === 'newworld'
        ? 'polaris'
        : detected?.kind || 'altsource';

  const platform: Platform =
    s.platform === 'ios' || s.platform === 'android' ? s.platform : 'ios';
  const rawIcon = typeof s.iconUrl === 'string' ? s.iconUrl.trim() : '';
  const safeIcon = rawIcon ? sanitizeAvatarSrc(rawIcon) : undefined;
  const rawTint = typeof s.tintColor === 'string' ? s.tintColor.trim() : '';
  const safeTint = /^#[0-9a-f]{6}$/i.test(rawTint) ? rawTint.toLowerCase() : undefined;

  return {
    id: typeof s.id === 'string' && s.id ? s.id : generateCustomSourceId(),
    name:
      typeof s.name === 'string' && s.name.trim()
        ? s.name.trim()
        : detected?.name || new URL(url).hostname,
    url,
    kind,
    platform,
    addedAt: typeof s.addedAt === 'string' ? s.addedAt : new Date().toISOString(),
    ...(safeIcon ? { iconUrl: safeIcon } : {}),
    ...(safeTint ? { tintColor: safeTint } : {})
  };
}

function isTelegramUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 't.me' || host === 'telegram.me' || host === 'telegram.dog';
  } catch {
    return false;
  }
}

export function getCustomSources(): CustomSource[] {
  ensureMigrated();
  const storedV3 = readJson<unknown>(STORAGE_KEYS.customSources, []);
  const raw = Array.isArray(storedV3) ? storedV3 : [];
  const cleaned = raw
    .map(normalizeCustomSource)
    .filter((item): item is CustomSource => item !== null && !isTelegramUrl(item.url));
  // Proactively purge any legacy Telegram channel entries saved in localStorage
  if (isBrowser() && Array.isArray(storedV3)) {
    const hasLegacyTg = storedV3.some((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      const obj = entry as Record<string, unknown>;
      return obj.kind === 'telegram' || (typeof obj.url === 'string' && isTelegramUrl(obj.url));
    });
    if (hasLegacyTg) {
      try {
        window.localStorage.setItem(STORAGE_KEYS.customSources, JSON.stringify(cleaned));
      } catch {
        // Ignore quota errors gracefully
      }
    }
  }
  return cleaned;
}

export function addCustomSource(
  rawUrl: string,
  opts?: { name?: string; platform?: Platform; kind?: CustomSourceKind }
): { ok: true; source: CustomSource } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: '请先粘贴源地址' };
  }
  if (!isSafeSourceUrl(trimmed)) {
    return { ok: false, error: '只允许添加 https:// 或 http:// 开头的源地址' };
  }
  if (isTelegramUrl(trimmed)) {
    return {
      ok: false,
      error: '不支持添加 Telegram 频道链接，请粘贴 JSON 软件源地址'
    };
  }

  const detected = detectCustomSourceKind(trimmed);
  if (!detected) {
    return { ok: false, error: '源地址格式无效，请检查后重试' };
  }

  const current = getCustomSources();
  if (current.some((s) => s.url === trimmed)) {
    return { ok: false, error: '该源地址已经在列表中' };
  }

  const source: CustomSource = {
    id: generateCustomSourceId(),
    name: opts?.name?.trim() || detected.name,
    url: trimmed,
    kind: opts?.kind || detected.kind,
    platform: opts?.platform || 'ios',
    addedAt: new Date().toISOString()
  };
  writeJson(STORAGE_KEYS.customSources, [source, ...current]);
  return { ok: true, source };
}

export function updateCustomSourceName(id: string, name: string): void {
  const clean = name.trim();
  if (!clean) return;
  const next = getCustomSources().map((s) => (s.id === id ? { ...s, name: clean } : s));
  writeJson(STORAGE_KEYS.customSources, next);
}

export function updateCustomSourceMeta(
  id: string,
  meta: { name?: string; iconUrl?: string; tintColor?: string }
): void {
  const current = getCustomSources();
  let changed = false;
  const next = current.map((s) => {
    if (s.id !== id) return s;
    const cleanName = meta.name?.trim();
    const safeIcon = meta.iconUrl ? sanitizeAvatarSrc(meta.iconUrl) : undefined;
    const safeTint =
      meta.tintColor && /^#[0-9a-f]{6}$/i.test(meta.tintColor.trim())
        ? meta.tintColor.trim().toLowerCase()
        : undefined;
    const updated: CustomSource = {
      ...s,
      ...(cleanName && cleanName !== s.name ? { name: cleanName } : {}),
      ...(safeIcon && safeIcon !== s.iconUrl ? { iconUrl: safeIcon } : {}),
      ...(safeTint && safeTint !== s.tintColor ? { tintColor: safeTint } : {})
    };
    if (
      updated.name !== s.name ||
      updated.iconUrl !== s.iconUrl ||
      updated.tintColor !== s.tintColor
    ) {
      changed = true;
    }
    return updated;
  });
  if (changed) {
    writeJson(STORAGE_KEYS.customSources, next);
  }
}

/** Remember last selected apps sub-tab; only restores `sources` when that platform has >=1 custom source. */
export function getSavedAppsTab(platform: Platform): 'trending' | 'sources' {
  if (!isBrowser()) return 'trending';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEYS.appsTab);
    if (saved !== 'sources') return 'trending';
    const hasSources = getCustomSources().some((s) => (s.platform || 'ios') === platform);
    return hasSources ? 'sources' : 'trending';
  } catch {
    return 'trending';
  }
}

export function setSavedAppsTab(tab: 'trending' | 'sources'): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.appsTab, tab);
  } catch {
    // ignore quota errors
  }
}

export function removeCustomSource(id: string): void {
  const next = getCustomSources().filter((s) => s.id !== id);
  writeJson(STORAGE_KEYS.customSources, next);
}

export function exportBackupJson(): ExportPayloadV4 {
  return {
    app: 'polaris',
    version: 4,
    exportedAt: new Date().toISOString(),
    prefs: getPrefs(),
    syncMeta: {
      provider: 'none',
      lastSyncedAt: null
    },
    favorites: getFavorites(),
    customSources: getCustomSources().map((s) =>
      s.kind === 'newworld' ? { ...s, kind: 'polaris' as const } : s
    )
  };
}

export interface ImportResult {
  ok: boolean;
  message: string;
  warnings: string[];
  favoritesCount: number;
  sourcesCount: number;
}

export function importBackupJson(rawText: string): ImportResult {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      message: 'JSON 格式不正确，未修改当前数据',
      warnings,
      favoritesCount: 0,
      sourcesCount: 0
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      message: '备份文件内容无效',
      warnings,
      favoritesCount: 0,
      sourcesCount: 0
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1 && obj.version !== 2 && obj.version !== 3 && obj.version !== 4) {
    return {
      ok: false,
      message: '不支持的备份版本（支持 version 1 / 2 / 3 / 4）',
      warnings,
      favoritesCount: 0,
      sourcesCount: 0
    };
  }

  // Dual-read compatibility: accept both new Polaris keys and legacy nw-prefixed keys
  const hasFavoritesField = Array.isArray(obj.favorites) || Array.isArray(obj.nwFavorites);
  const rawFavorites = Array.isArray(obj.favorites)
    ? obj.favorites
    : Array.isArray(obj.nwFavorites)
      ? obj.nwFavorites
      : [];
  const nextFavorites: FavoriteRecord[] = [];
  if (hasFavoritesField) {
    for (const rawItem of rawFavorites) {
      const normalized = normalizeFavoriteItem(rawItem);
      if (normalized) {
        nextFavorites.push(normalized);
      }
    }
  }

  const hasSourcesField = Array.isArray(obj.customSources) || Array.isArray(obj.nwCustomSources);
  const rawSources = Array.isArray(obj.customSources)
    ? obj.customSources
    : Array.isArray(obj.nwCustomSources)
      ? obj.nwCustomSources
      : [];
  const nextSources: CustomSource[] = [];
  if (hasSourcesField) {
    for (const rawSrc of rawSources) {
      const normalized = normalizeCustomSource(rawSrc);
      if (normalized) {
        nextSources.push(normalized);
      } else {
        warnings.push('已自动过滤格式无效或非 https:// 的自填源');
      }
    }
  }

  const rawPrefs =
    obj.prefs && typeof obj.prefs === 'object'
      ? obj.prefs
      : obj.nwPrefs && typeof obj.nwPrefs === 'object'
        ? obj.nwPrefs
        : null;
  if (rawPrefs) {
    const p = rawPrefs as Partial<UserPrefs>;
    savePrefs({
      theme: p.theme,
      defaultHomeTab:
        p.defaultHomeTab === 'favorites' || p.defaultHomeTab === 'apps'
          ? p.defaultHomeTab
          : undefined,
      appIcon: p.appIcon === 'piggy' ? 'piggy' : p.appIcon === 'pro' ? 'pro' : undefined,
      defaultSigner:
        typeof p.defaultSigner === 'string' && VALID_IOS_SIGNERS.has(p.defaultSigner as IosSignerId)
          ? (p.defaultSigner as IosSignerId)
          : undefined,
      platform: p.platform,
      onboarding: p.onboarding,
      mirror: p.mirror,
      telegramOverride: p.telegramOverride,
      botRemindersEnabled: p.botRemindersEnabled,
      localUpdateNotifyEnabled:
        typeof p.localUpdateNotifyEnabled === 'boolean'
          ? p.localUpdateNotifyEnabled
          : undefined,
      resignReminderEnabled:
        typeof p.resignReminderEnabled === 'boolean'
          ? p.resignReminderEnabled
          : undefined,
      lastSignedAt:
        typeof p.lastSignedAt === 'string' && p.lastSignedAt.trim()
          ? p.lastSignedAt.trim()
          : undefined
    });
  }

  if (hasFavoritesField) {
    writeJson(STORAGE_KEYS.favorites, nextFavorites);
  }
  if (hasSourcesField) {
    writeJson(STORAGE_KEYS.customSources, nextSources);
  }

  const restoredParts: string[] = [];
  if (hasFavoritesField) restoredParts.push(`${nextFavorites.length} 条收藏`);
  if (hasSourcesField) restoredParts.push(`${nextSources.length} 个软件源`);
  const keptParts: string[] = [];
  if (!hasFavoritesField) keptParts.push('收藏');
  if (!hasSourcesField) keptParts.push('软件源');

  const message =
    restoredParts.length > 0
      ? `已恢复 ${restoredParts.join('与 ')}${keptParts.length > 0 ? `（保留现有${keptParts.join('、')}）` : ''}`
      : '备份未包含收藏或软件源列表，已保留现有数据';

  return {
    ok: true,
    message,
    warnings,
    favoritesCount: hasFavoritesField ? nextFavorites.length : 0,
    sourcesCount: hasSourcesField ? nextSources.length : 0
  };
}
