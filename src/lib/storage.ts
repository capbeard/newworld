import {
  DEFAULT_FOLLOWED_CATEGORIES,
  type CustomSource,
  type ExportPayloadV2,
  type FavoriteRecord,
  type FeedCategory,
  type ThemeMode,
  type UserPrefs
} from '@/types/contract';
import { isSafeHttpsUrl } from './url';

export const STORAGE_KEYS = {
  favorites: 'nw:favorites:v2',
  prefs: 'nw:prefs:v2',
  customSources: 'nw:custom-sources:v2'
} as const;

export const STORAGE_CHANGE_EVENT = 'nw:storage-change';

const VALID_CATEGORIES = new Set<FeedCategory>([
  'media',
  'selfhost',
  'proxy',
  'sideload',
  'game',
  'ai'
]);

const VALID_FAVORITE_TYPES = new Set(['feed', 'app', 'guide', 'docker']);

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

function writeJson<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    emitStorageChange();
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getDefaultPrefs(): UserPrefs {
  return {
    theme: 'dark',
    followedCategories: [...DEFAULT_FOLLOWED_CATEGORIES],
    botRemindersEnabled: true
  };
}

export function getFavorites(): FavoriteRecord[] {
  const list = readJson<unknown>(STORAGE_KEYS.favorites, []);
  if (!Array.isArray(list)) return [];
  return list.filter((item): item is FavoriteRecord => {
    if (!item || typeof item !== 'object') return false;
    const rec = item as Partial<FavoriteRecord>;
    return (
      typeof rec.id === 'string' &&
      typeof rec.type === 'string' &&
      VALID_FAVORITE_TYPES.has(rec.type) &&
      typeof rec.savedAt === 'string' &&
      Boolean(rec.snapshot && typeof rec.snapshot.title === 'string')
    );
  });
}

export function isFavorited(type: FavoriteRecord['type'], id: string): boolean {
  return getFavorites().some((item) => item.type === type && item.id === id);
}

export function toggleFavorite(record: Omit<FavoriteRecord, 'savedAt'>): boolean {
  const current = getFavorites();
  const idx = current.findIndex((item) => item.type === record.type && item.id === record.id);
  if (idx >= 0) {
    current.splice(idx, 1);
    writeJson(STORAGE_KEYS.favorites, current);
    return false;
  }
  const next: FavoriteRecord = {
    ...record,
    savedAt: new Date().toISOString(),
    snapshot: {
      ...record.snapshot,
      url: record.snapshot.url && isSafeHttpsUrl(record.snapshot.url) ? record.snapshot.url : undefined
    }
  };
  writeJson(STORAGE_KEYS.favorites, [next, ...current]);
  return true;
}

export function removeFavorite(type: FavoriteRecord['type'], id: string): void {
  const next = getFavorites().filter((item) => !(item.type === type && item.id === id));
  writeJson(STORAGE_KEYS.favorites, next);
}

export function getPrefs(): UserPrefs {
  const defaults = getDefaultPrefs();
  const raw = readJson<Partial<UserPrefs> | null>(STORAGE_KEYS.prefs, null);
  if (!raw || typeof raw !== 'object') return defaults;

  const theme: ThemeMode =
    raw.theme === 'dark' || raw.theme === 'light' || raw.theme === 'system'
      ? raw.theme
      : defaults.theme;

  const cats = Array.isArray(raw.followedCategories)
    ? raw.followedCategories.filter((c): c is FeedCategory => VALID_CATEGORIES.has(c))
    : defaults.followedCategories;

  return {
    theme,
    followedCategories: cats,
    botRemindersEnabled:
      typeof raw.botRemindersEnabled === 'boolean'
        ? raw.botRemindersEnabled
        : defaults.botRemindersEnabled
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
}

export function savePrefs(partial: Partial<UserPrefs>): UserPrefs {
  const next: UserPrefs = {
    ...getPrefs(),
    ...partial
  };
  writeJson(STORAGE_KEYS.prefs, next);
  applyThemeToDocument(next.theme);
  return next;
}

export function getCustomSources(): CustomSource[] {
  const raw = readJson<unknown>(STORAGE_KEYS.customSources, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is CustomSource => {
    if (!item || typeof item !== 'object') return false;
    const s = item as Partial<CustomSource>;
    return (
      typeof s.id === 'string' &&
      typeof s.name === 'string' &&
      typeof s.url === 'string' &&
      isSafeHttpsUrl(s.url) &&
      typeof s.addedAt === 'string'
    );
  });
}

export function addCustomSource(
  url: string,
  name?: string
): { ok: true; source: CustomSource } | { ok: false; error: string } {
  const trimmed = url.trim();
  if (!isSafeHttpsUrl(trimmed)) {
    return { ok: false, error: '只允许添加 https:// 开头的安全地址' };
  }
  const current = getCustomSources();
  if (current.some((s) => s.url === trimmed)) {
    return { ok: false, error: '该源地址已经在列表中' };
  }
  const parsed = new URL(trimmed);
  const source: CustomSource = {
    id: `src-${Date.now()}`,
    name: (name && name.trim()) || parsed.hostname,
    url: trimmed,
    addedAt: new Date().toISOString()
  };
  writeJson(STORAGE_KEYS.customSources, [source, ...current]);
  return { ok: true, source };
}

export function removeCustomSource(id: string): void {
  const next = getCustomSources().filter((s) => s.id !== id);
  writeJson(STORAGE_KEYS.customSources, next);
}

export function exportBackupJson(): ExportPayloadV2 {
  const prefs = getPrefs();
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    favorites: getFavorites(),
    followedCategories: prefs.followedCategories,
    customSources: getCustomSources()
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
  if (obj.version !== 1 && obj.version !== 2) {
    return {
      ok: false,
      message: '不支持的备份版本（仅支持 version 1 或 2）',
      warnings,
      favoritesCount: 0,
      sourcesCount: 0
    };
  }

  const nextFavorites: FavoriteRecord[] = [];
  if (Array.isArray(obj.favorites)) {
    for (const rawItem of obj.favorites) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Record<string, unknown>;
      const type =
        typeof item.type === 'string' && VALID_FAVORITE_TYPES.has(item.type)
          ? (item.type as FavoriteRecord['type'])
          : null;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      if (!type || !id) continue;

      const snapRaw =
        item.snapshot && typeof item.snapshot === 'object'
          ? (item.snapshot as Record<string, unknown>)
          : {};
      const rawUrl = typeof snapRaw.url === 'string' ? snapRaw.url.trim() : '';
      let safeUrl: string | undefined;
      if (rawUrl) {
        if (isSafeHttpsUrl(rawUrl)) {
          safeUrl = rawUrl;
        } else {
          warnings.push(`已过滤收藏「${id}」中的非 https 链接`);
        }
      }

      nextFavorites.push({
        type,
        id,
        savedAt: typeof item.savedAt === 'string' ? item.savedAt : new Date().toISOString(),
        snapshot: {
          title: typeof snapRaw.title === 'string' && snapRaw.title ? snapRaw.title : id,
          summary: typeof snapRaw.summary === 'string' ? snapRaw.summary : '',
          category: typeof snapRaw.category === 'string' ? snapRaw.category : 'selfhost',
          url: safeUrl,
          archiveMonth:
            typeof snapRaw.archiveMonth === 'string' ? snapRaw.archiveMonth : undefined
        }
      });
    }
  }

  const nextCategories = Array.isArray(obj.followedCategories)
    ? obj.followedCategories.filter(
        (c): c is FeedCategory => typeof c === 'string' && VALID_CATEGORIES.has(c as FeedCategory)
      )
    : [...DEFAULT_FOLLOWED_CATEGORIES];

  const nextSources: CustomSource[] = [];
  if (Array.isArray(obj.customSources)) {
    for (const rawSrc of obj.customSources) {
      if (!rawSrc || typeof rawSrc !== 'object') continue;
      const src = rawSrc as Record<string, unknown>;
      const url = typeof src.url === 'string' ? src.url.trim() : '';
      if (!isSafeHttpsUrl(url)) {
        warnings.push(`已过滤非法自填源地址：${url || '空地址'}`);
        continue;
      }
      const parsedUrl = new URL(url);
      nextSources.push({
        id:
          typeof src.id === 'string' && src.id
            ? src.id
            : `src-${Date.now()}-${nextSources.length}`,
        name: typeof src.name === 'string' && src.name ? src.name : parsedUrl.hostname,
        url,
        addedAt: typeof src.addedAt === 'string' ? src.addedAt : new Date().toISOString()
      });
    }
  }

  writeJson(STORAGE_KEYS.favorites, nextFavorites);
  writeJson(STORAGE_KEYS.customSources, nextSources);
  savePrefs({
    followedCategories: nextCategories.length ? nextCategories : [...DEFAULT_FOLLOWED_CATEGORIES]
  });

  return {
    ok: true,
    message: `已恢复 ${nextFavorites.length} 条收藏与 ${nextSources.length} 个自填源`,
    warnings,
    favoritesCount: nextFavorites.length,
    sourcesCount: nextSources.length
  };
}
