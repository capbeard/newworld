import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { fetchAndParseAltSource } from '@/lib/altsource';
import {
  buildCustomSourceAppMap,
  saveCustomSourceCacheEntry
} from '@/lib/customSourceCache';
import {
  fetchAndroidApps,
  fetchIosApps,
  fetchSiteConfig
} from '@/lib/data';
import {
  checkFavoritesLiveUpdates,
  extractGitHubRepoKey,
  getCachedLiveReleases,
  getLastLiveCheckAt,
  type LiveReleaseInfo
} from '@/lib/githubReleases';
import { compareVersions, isVersionUpdatePending } from '@/lib/mirror';
import { triggerHaptic } from '@/lib/native';
import {
  STORAGE_CHANGE_EVENT,
  buildAppFavoriteSnapshot,
  getCustomSources,
  getFavoriteTrackedVersion,
  getFavorites,
  getPrefs,
  markAllFavoritesInstalled,
  removeFavorite,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import { sanitizeAvatarSrc, sanitizeHttpsUrl, sanitizeSourceUrl } from '@/lib/url';
import type {
  AppCategory,
  AppEntry,
  FavoriteRecord,
  SiteConfig,
  UserPrefs
} from '@/types/contract';
import AppCard from './apps/AppCard';

const ReviewFavoriteModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ReviewFavoriteModal }))
);

type FavFilter = 'all' | 'updatable';

function isValidAppCategory(cat?: string): cat is AppCategory {
  return (
    cat === 'media' ||
    cat === 'tool' ||
    cat === 'proxy' ||
    cat === 'game' ||
    cat === 'other'
  );
}

function buildFallbackAppEntry(fav: FavoriteRecord): AppEntry {
  const platform: 'ios' | 'android' = fav.canonicalId.startsWith('android:')
    ? 'android'
    : 'ios';
  const safeUrl = sanitizeSourceUrl(fav.snapshot.url) || '';
  const isIpa = /\.ipa($|\?)/i.test(safeUrl);
  const isApk = /\.apk($|\?)/i.test(safeUrl);
  const ghRepoMatch = safeUrl.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  const repoUrl = sanitizeHttpsUrl(fav.snapshot.repoUrl) || (ghRepoMatch ? `https://github.com/${ghRepoMatch[1]}/${ghRepoMatch[2]}` : undefined);
  const owner = fav.snapshot.author || ghRepoMatch?.[1];
  const iconUrl =
    sanitizeAvatarSrc(fav.snapshot.iconUrl) ||
    (owner && repoUrl?.includes('github.com') ? `https://github.com/${owner}.png?size=80` : undefined);
  const resolvedVer = fav.snapshot.version || fav.downloadedVersion;
  const resolvedUpdatedAt = fav.snapshot.updatedAt || fav.downloadedAt || fav.savedAt;

  return {
    canonicalId: fav.canonicalId,
    platform,
    name: fav.snapshot.title,
    ...(owner ? { author: owner } : {}),
    ...(repoUrl ? { repoUrl } : {}),
    ...(iconUrl ? { iconUrl } : {}),
    summary: fav.snapshot.summary || '来自自定义源或 GitHub 搜索的收藏应用。',
    category: isValidAppCategory(fav.snapshot.category) ? fav.snapshot.category : 'other',
    featured: false,
    isOfficial: typeof fav.snapshot.isOfficial === 'boolean' ? fav.snapshot.isOfficial : Boolean(repoUrl),
    ...(typeof fav.snapshot.stars === 'number' && fav.snapshot.stars > 0 ? { stars: fav.snapshot.stars } : {}),
    ...(resolvedVer ? { latestVersion: resolvedVer } : {}),
    versionDate: resolvedUpdatedAt,
    updatedAt: resolvedUpdatedAt,
    channels: safeUrl
      ? [
          {
            kind: repoUrl ? 'official' : 'altsource',
            action: isIpa ? 'ipa' : isApk ? 'apk' : 'page',
            label: repoUrl ? 'GitHub' : '收藏直链',
            url: safeUrl,
            ...(resolvedVer ? { version: resolvedVer } : {}),
            ...(typeof fav.snapshot.sizeBytes === 'number' && fav.snapshot.sizeBytes > 0
              ? { sizeBytes: fav.snapshot.sizeBytes }
              : {}),
            releasedAt: resolvedUpdatedAt,
            lastCheckedAt: fav.savedAt,
            status: 'ok'
          }
        ]
      : []
  };
}

function getInitialFavFilter(): FavFilter {
  if (typeof window === 'undefined') return 'all';
  try {
    const f = new URLSearchParams(window.location.search).get('filter');
    if (f === 'updatable') return f;
  } catch {
    // ignore
  }
  return 'all';
}

export default function FavoritesPanel() {
  const [favorites, setFavorites] = useState<FavoriteRecord[]>(() => getFavorites());
  const [prefs, setPrefs] = useState<UserPrefs>(() => getPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [appCatalog, setAppCatalog] = useState<Record<string, AppEntry>>({});
  const [customCatalog, setCustomCatalog] = useState<Record<string, AppEntry>>(() =>
    buildCustomSourceAppMap()
  );
  const [liveReleases, setLiveReleases] = useState<Record<string, LiveReleaseInfo>>(() =>
    getCachedLiveReleases()
  );
  const [liveCheckedAt, setLiveCheckedAt] = useState<number | null>(() => getLastLiveCheckAt());
  const [checkingLive, setCheckingLive] = useState(false);
  const autoCheckedRef = useRef(false);

  const [favFilter, setFavFilter] = useState<FavFilter>(() => getInitialFavFilter());
  const [favQuery, setFavQuery] = useState('');
  const favSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [popId, setPopId] = useState<string | null>(null);
  const [reviewFav, setReviewFav] = useState<FavoriteRecord | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const syncLocal = useCallback(() => {
    setFavorites(getFavorites());
    setPrefs(getPrefs());
    setCustomCatalog(buildCustomSourceAppMap());
  }, []);

  useEffect(() => {
    const onChange = () => syncLocal();
    const onEsc = () => setReviewFav(null);
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    window.addEventListener('polaris:escape', onEsc);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
      window.removeEventListener('polaris:escape', onEsc);
    };
  }, [syncLocal]);

  useEffect(() => {
    void fetchSiteConfig().then(setSiteConfig).catch(() => {});
  }, []);

  const refreshCatalogs = useCallback((bypassCache = false) => {
    void Promise.all([
      fetchIosApps(bypassCache).catch(() => null),
      fetchAndroidApps(bypassCache).catch(() => null)
    ]).then(([iosRes, androidRes]) => {
      const appsMap: Record<string, AppEntry> = {};
      for (const app of [...(iosRes?.items || []), ...(androidRes?.items || [])]) {
        appsMap[app.canonicalId] = app;
      }
      if (Object.keys(appsMap).length > 0) setAppCatalog(appsMap);
    });
  }, []);

  useEffect(() => {
    if (favorites.length === 0) return;
    refreshCatalogs(false);
  }, [favorites.length, refreshCatalogs]);

  const buildLiveTargets = useCallback(
    (favList: FavoriteRecord[], catalogMap: Record<string, AppEntry>) => {
      const targets: Array<{ canonicalId: string; repoKey: string }> = [];
      for (const fav of favList) {
        if (fav.type !== 'app' || fav.trackingPaused) continue;
        const catalogApp =
          catalogMap[fav.canonicalId] ||
          (fav.snapshot.targetId ? catalogMap[fav.snapshot.targetId] : undefined);
        const repoKey =
          extractGitHubRepoKey(catalogApp?.repoUrl) ||
          extractGitHubRepoKey(catalogApp?.channels[0]?.url) ||
          extractGitHubRepoKey(fav.snapshot.repoUrl) ||
          extractGitHubRepoKey(fav.snapshot.url);
        if (repoKey) {
          targets.push({ canonicalId: fav.canonicalId, repoKey });
        }
      }
      return targets;
    },
    []
  );

  const runLiveCheck = useCallback(
    async (force: boolean) => {
      const favList = getFavorites();
      if (favList.length === 0) return;
      const targets = buildLiveTargets(favList, appCatalog);
      if (force) {
        refreshCatalogs(true);
        const sources = getCustomSources();
        if (sources.length > 0) {
          void Promise.all(
            sources.map(async (src) => {
              const parsed = await fetchAndParseAltSource(
                src.url,
                src.platform === 'android' ? 'android' : 'ios',
                { bypassCache: true }
              );
              if (parsed.ok) {
                saveCustomSourceCacheEntry(src.id, {
                  sourceName: parsed.sourceName,
                  sourceIconUrl: parsed.sourceIconUrl,
                  tintColor: parsed.tintColor,
                  apps: parsed.apps,
                  lastRefreshedAt: Date.now()
                });
              }
            })
          ).then(() => {
            setCustomCatalog(buildCustomSourceAppMap());
          });
        }
      }
      if (targets.length === 0) {
        if (force) showToast('收藏列表中暂无可核对的 GitHub 仓库');
        return;
      }
      setCheckingLive(true);
      try {
        const res = await checkFavoritesLiveUpdates(targets, { force });
        setLiveReleases(res.liveByRepo);
        setLiveCheckedAt(res.checkedAt);
        if (force) {
          if (res.tokenInvalid) {
            showToast('本地 GitHub Token 已失效，请前往设置→进阶重新配置或清除');
          } else if (res.rateLimited) {
            showToast('已达 GitHub 限额（60 次/时），可在设置→进阶配置本地 Token');
          } else {
            triggerHaptic('success');
            showToast(
              res.updatedCount > 0
                ? `已实时核对 GitHub 最新版本（刷新 ${res.updatedCount} 项）`
                : '已实时核对 GitHub 最新版本'
            );
          }
        }
      } finally {
        setCheckingLive(false);
      }
    },
    [appCatalog, buildLiveTargets, refreshCatalogs, showToast]
  );

  useEffect(() => {
    if (autoCheckedRef.current || favorites.length === 0) return;
    const targets = buildLiveTargets(favorites, appCatalog);
    if (targets.length === 0) return;
    // Wait for catalog only if there are favorites lacking repoUrl in snapshot
    const allHaveRepo = favorites
      .filter((f) => f.type === 'app')
      .every((f) => Boolean(extractGitHubRepoKey(f.snapshot.repoUrl) || extractGitHubRepoKey(f.snapshot.url)));
    if (!allHaveRepo && Object.keys(appCatalog).length === 0) return;
    autoCheckedRef.current = true;
    void runLiveCheck(false);
  }, [favorites, appCatalog, buildLiveTargets, runLiveCheck]);

  useEffect(() => {
    const onTabRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: string }>).detail;
      if (!detail || detail.tab !== 'favorites') return;
      void runLiveCheck(true);
    };
    window.addEventListener('polaris:tab-refresh', onTabRefresh);
    return () => window.removeEventListener('polaris:tab-refresh', onTabRefresh);
  }, [runLiveCheck]);

  const resolveAppEntryWithLive = useCallback(
    (fav: FavoriteRecord): AppEntry => {
      const base =
        appCatalog[fav.canonicalId] ||
        customCatalog[fav.canonicalId] ||
        (fav.snapshot.targetId
          ? appCatalog[fav.snapshot.targetId] || customCatalog[fav.snapshot.targetId]
          : undefined) ||
        buildFallbackAppEntry(fav);
      const repoKey =
        extractGitHubRepoKey(base.repoUrl) ||
        extractGitHubRepoKey(base.channels[0]?.url) ||
        extractGitHubRepoKey(fav.snapshot.repoUrl) ||
        extractGitHubRepoKey(fav.snapshot.url);
      const live = repoKey ? liveReleases[repoKey] : undefined;
      if (!live?.latestVersion) return base;
      const baseVer = base.latestVersion || base.channels[0]?.version;
      if (baseVer && compareVersions(baseVer, live.latestVersion) !== 'update') {
        return base;
      }
      const nextChannels =
        base.channels.length > 0
          ? base.channels.map((ch, i) =>
              i === 0
                ? {
                    ...ch,
                    version: live.latestVersion,
                    ...(live.publishedAt ? { releasedAt: live.publishedAt } : {})
                  }
                : ch
            )
          : base.channels;
      return {
        ...base,
        latestVersion: live.latestVersion,
        ...(live.publishedAt ? { versionDate: live.publishedAt, updatedAt: live.publishedAt } : {}),
        channels: nextChannels
      };
    },
    [appCatalog, customCatalog, liveReleases]
  );

  const resolveLatestVersion = useCallback(
    (fav: FavoriteRecord): string | undefined => {
      if (fav.type !== 'app') return undefined;
      const resolved = resolveAppEntryWithLive(fav);
      return resolved.latestVersion || resolved.channels[0]?.version;
    },
    [resolveAppEntryWithLive]
  );

  const isFavUpdatable = useCallback(
    (fav: FavoriteRecord): boolean => {
      if (fav.trackingPaused) return false;
      const tracked = getFavoriteTrackedVersion(fav);
      if (!tracked) return false;
      const latestVer = resolveLatestVersion(fav);
      return isVersionUpdatePending(tracked, latestVer, fav.ignoredVersion);
    },
    [resolveLatestVersion]
  );

  const updatableFavorites = useMemo(
    () => favorites.filter((f) => isFavUpdatable(f)),
    [favorites, isFavUpdatable]
  );

  const updatableCount = updatableFavorites.length;
  const hasMixedPlatforms = useMemo(() => {
    let hasIos = false;
    let hasAndroid = false;
    for (const f of favorites) {
      if (f.type !== 'app') continue;
      if (f.canonicalId.startsWith('android:')) hasAndroid = true;
      else hasIos = true;
      if (hasIos && hasAndroid) return true;
    }
    return false;
  }, [favorites]);

  useEffect(() => {
    const hasTracked = favorites.some(
      (f) => f.type === 'app' && !f.trackingPaused && Boolean(getFavoriteTrackedVersion(f))
    );
    const catalogLoaded = Object.keys(appCatalog).length > 0 || Object.keys(customCatalog).length > 0;
    if (hasTracked && !catalogLoaded && Object.keys(liveReleases).length === 0) return;
    try {
      localStorage.setItem('polaris:updatable-count:v1', String(updatableCount));
      const badgeEl = document.getElementById('polaris-fav-badge');
      const linkEl = document.getElementById('polaris-nav-favorites') as HTMLAnchorElement | null;
      if (badgeEl) badgeEl.classList.toggle('hidden', updatableCount <= 0);
      if (linkEl) {
        linkEl.setAttribute(
          'href',
          updatableCount > 0 ? '/favorites?filter=updatable' : '/favorites'
        );
      }
    } catch {
      // ignore
    }
  }, [favorites, appCatalog, customCatalog, liveReleases, updatableCount]);

  // 排序口径：可更新（按更新时间倒序）→ 已置顶（按置顶时间倒序）→ 普通收藏（按收藏时间倒序）
  const orderedFavorites = useMemo(() => {
    const q = favQuery.trim().toLowerCase();
    const matched = favorites.filter((item) => {
      if (item.type === 'docker') return false;
      if (favFilter === 'updatable' && !isFavUpdatable(item)) return false;
      if (!q) return true;
      const resolvedApp = appCatalog[item.canonicalId];
      const haystack = [
        item.snapshot.title,
        item.snapshot.summary,
        resolvedApp?.name,
        resolvedApp?.author,
        resolvedApp?.summary
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...matched].sort((a, b) => {
      const aUp = isFavUpdatable(a) ? 1 : 0;
      const bUp = isFavUpdatable(b) ? 1 : 0;
      if (aUp !== bUp) return bUp - aUp;
      if (aUp && bUp) {
        const appA = a.type === 'app' ? resolveAppEntryWithLive(a) : null;
        const appB = b.type === 'app' ? resolveAppEntryWithLive(b) : null;
        const tA = appA?.versionDate || appA?.updatedAt || a.snapshot.updatedAt || a.savedAt || '';
        const tB = appB?.versionDate || appB?.updatedAt || b.snapshot.updatedAt || b.savedAt || '';
        const uDiff = String(tB).localeCompare(String(tA));
        if (uDiff !== 0) return uDiff;
      }

      const aPin = a.pinned ? 1 : 0;
      const bPin = b.pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      if (aPin && bPin) {
        const pDiff = String(b.pinnedAt || '').localeCompare(String(a.pinnedAt || ''));
        if (pDiff !== 0) return pDiff;
      }

      return String(b.savedAt || '').localeCompare(String(a.savedAt || ''));
    });
  }, [favorites, favQuery, favFilter, isFavUpdatable, appCatalog, resolveAppEntryWithLive]);

  const favSwipeHandlers = useSwipeTabs(
    ['all', 'updatable'] as const,
    favFilter,
    setFavFilter
  );

  const copyText = async (text: string, msg: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      triggerHaptic('light');
      showToast(msg);
    } catch {
      showToast('已生成内容，请手动复制');
    }
  };

  const handleToggleAppFav = (e: React.MouseEvent, app: AppEntry) => {
    e.stopPropagation();
    const saved = toggleFavorite({
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      snapshot: buildAppFavoriteSnapshot(app)
    });
    if (saved === null) {
      showToast('本地存储空间不足，可清理部分自定义源后重试');
      return;
    }
    setPopId(app.canonicalId);
    triggerHaptic('light');
    setTimeout(() => setPopId((prev) => (prev === app.canonicalId ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹' : '已取消收藏');
  };

  const handleMarkAllInstalled = () => {
    const entries = updatableFavorites
      .map((fav) => {
        const latestVer = resolveLatestVersion(fav);
        return latestVer ? { canonicalId: fav.canonicalId, latestVersion: latestVer } : null;
      })
      .filter((x): x is { canonicalId: string; latestVersion: string } => x !== null);
    const updated = markAllFavoritesInstalled(entries);
    if (updated > 0) {
      triggerHaptic('medium');
      showToast(`已将 ${updated} 款应用标为已装`);
    }
  };

  const hasAnyFavorites = favorites.some((f) => f.type !== 'docker');

  const segments: Array<{
    id: FavFilter;
    label: string;
    count: number;
    highlightGold?: boolean;
  }> = [
    { id: 'all', label: '全部', count: favorites.filter((f) => f.type !== 'docker').length },
    {
      id: 'updatable',
      label: '可更新',
      count: updatableCount,
      highlightGold: updatableCount > 0
    }
  ];

  return (
    <div className="space-y-3 pt-1">
      {!hasAnyFavorites ? (
        <section
          className="polaris-card border p-8 text-center space-y-3 text-xs mt-4"
          style={{ color: 'var(--polaris-muted)' }}
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold" style={{ color: 'var(--polaris-text)' }}>
              还没有收藏应用
            </p>
            <p className="leading-relaxed">
              去「应用」点亮星标或下载，即可在这里实时追踪 GitHub 新版本。
            </p>
          </div>
          <a
            href="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-full text-xs font-semibold transition-transform active:scale-95"
            style={{
              backgroundColor: 'var(--polaris-primary-bg)',
              color: 'var(--polaris-primary-fg)'
            }}
          >
            前往应用目录
          </a>
        </section>
      ) : (
        <>
          {/* 单行 2 格紧凑分段条（高 44px）+ 右侧并排检查更新按钮 */}
          <div className="flex items-center gap-2">
            <section
              role="tablist"
              aria-label="收藏统计与筛选"
              className="flex-1 min-w-0 polaris-glass rounded-2xl border p-1 grid grid-cols-2 h-[44px] items-stretch"
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              {segments.map((seg) => {
                const active = favFilter === seg.id;
                const countColor = active
                  ? seg.highlightGold
                    ? 'var(--polaris-amber-on-primary)'
                    : 'var(--polaris-segment-active-fg)'
                  : seg.highlightGold
                    ? 'var(--polaris-amber)'
                    : seg.count === 0
                      ? 'var(--polaris-muted)'
                      : 'var(--polaris-text)';

                return (
                  <button
                    key={seg.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      if (favFilter === seg.id) return;
                      triggerHaptic('selection');
                      setFavFilter(seg.id);
                    }}
                    className="relative flex items-center justify-center gap-1.5 rounded-xl text-xs polaris-btn-press"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--polaris-segment-active-bg)',
                            color: 'var(--polaris-segment-active-fg)',
                            boxShadow: '0 1px 4px rgba(0,0,0,0.14)',
                            fontWeight: 600
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--polaris-muted)',
                            fontWeight: 500
                          }
                    }
                  >
                    <span>{seg.label}</span>
                    <span
                      className={`tabular-nums polaris-num font-semibold ${
                        seg.count === 0 && !seg.highlightGold && !active ? 'opacity-50' : ''
                      }`}
                      style={{ color: countColor }}
                    >
                      {seg.count}
                    </span>
                    {seg.highlightGold && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: active
                            ? 'var(--polaris-amber-on-primary)'
                            : 'var(--polaris-amber)'
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </section>

            <button
              type="button"
              aria-label="检查更新"
              title={
                liveCheckedAt
                  ? `上次核对：${formatRelativeTime(new Date(liveCheckedAt).toISOString())}（点击立即检查）`
                  : '检查更新（ETag 实时核对 GitHub）'
              }
              disabled={checkingLive}
              onClick={() => void runLiveCheck(true)}
              className="shrink-0 w-[44px] h-[44px] rounded-2xl border polaris-glass inline-flex items-center justify-center polaris-btn-press disabled:opacity-60"
              style={{
                borderColor: 'var(--polaris-glass-border)',
                color: 'var(--polaris-text)'
              }}
            >
              <RefreshCw size={15} className={checkingLive ? 'animate-spin' : ''} />
            </button>
          </div>

          {/* 搜索栏 + 待更新批量操作 */}
          <section {...favSwipeHandlers} className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--polaris-muted)' }}
                />
                <input
                  ref={favSearchInputRef}
                  data-polaris-search="true"
                  type="search"
                  value={favQuery}
                  onChange={(e) => setFavQuery(e.target.value)}
                  placeholder="搜索收藏..."
                  className="w-full pl-8 pr-8 py-1.5 rounded-xl border text-[16px] lg:text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--polaris-card)',
                    borderColor: 'var(--polaris-border)',
                    color: 'var(--polaris-text)'
                  }}
                />
                {favQuery && (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setFavQuery('');
                      favSearchInputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full inline-flex items-center justify-center transition-opacity hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--polaris-pill)',
                      color: 'var(--polaris-muted)'
                    }}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              {favFilter === 'updatable' && updatableCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllInstalled}
                  className="shrink-0 px-2.5 py-1.5 text-[11px] font-medium hover:opacity-80 polaris-btn-press"
                  style={{ color: 'var(--polaris-muted)' }}
                >
                  全部标为已装
                </button>
              )}
            </div>

            {/* 收藏卡片列表 */}
            {orderedFavorites.length === 0 ? (
              <div
                className="polaris-card border p-6 text-center space-y-1.5 text-xs"
                style={{ color: 'var(--polaris-muted)' }}
              >
                <p className="text-sm font-medium" style={{ color: 'var(--polaris-text)' }}>
                  {favFilter === 'updatable'
                    ? '当前没有检测到待更新应用'
                    : '未找到匹配的收藏'}
                </p>
                <p>
                  {favFilter === 'updatable'
                    ? '已追踪版本的收藏应用均已是最新（或已跳过当前版本）。'
                    : '试试清空搜索关键词或切换上方分段查看。'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                {orderedFavorites.map((fav) => {
                  if (fav.type === 'app') {
                    const resolvedApp = resolveAppEntryWithLive(fav);
                    const repoKey =
                      extractGitHubRepoKey(resolvedApp.repoUrl) ||
                      extractGitHubRepoKey(resolvedApp.channels[0]?.url) ||
                      extractGitHubRepoKey(fav.snapshot.repoUrl) ||
                      extractGitHubRepoKey(fav.snapshot.url);
                    return (
                      <AppCard
                        key={fav.canonicalId}
                        app={resolvedApp}
                        prefs={prefs}
                        siteConfig={siteConfig}
                        favorites={favorites}
                        showCategoryBadge
                        showPlatformBadge={hasMixedPlatforms}
                        showPinButton
                        showDownloadedBanner
                        liveReleaseNotes={repoKey ? liveReleases[repoKey]?.releaseBody : undefined}
                        isPopping={popId === resolvedApp.canonicalId}
                        onToggleFavorite={handleToggleAppFav}
                        onCopy={(text, msg) => void copyText(text, msg)}
                        onToast={showToast}
                      />
                    );
                  }

                  const safeUrl = sanitizeHttpsUrl(fav.snapshot.url);
                  const savedRel = formatRelativeTime(fav.savedAt);
                  return (
                    <article
                      key={fav.canonicalId}
                      className="polaris-card border p-4 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setReviewFav(fav)}
                              className="text-sm font-semibold leading-snug text-left hover:underline underline-offset-4"
                            >
                              {fav.snapshot.title}
                            </button>
                            <span
                              className="px-1.5 py-0.5 rounded-full border text-[10px]"
                              style={{
                                backgroundColor: 'var(--polaris-surface)',
                                borderColor: 'var(--polaris-border)',
                                color: 'var(--polaris-muted)'
                              }}
                            >
                              {fav.type === 'feed' ? '动态' : '收藏'}
                            </span>
                          </div>
                          {fav.snapshot.summary && (
                            <p className="leading-relaxed line-clamp-2" style={{ color: 'var(--polaris-muted)' }}>
                              {fav.snapshot.summary}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`移除 ${fav.snapshot.title}`}
                          onClick={() => {
                            removeFavorite(fav.type, fav.id);
                            showToast('已取消收藏');
                          }}
                          className="shrink-0 p-1.5 rounded-lg border"
                          style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div
                        className="flex items-center justify-between gap-2 pt-2 border-t text-[11px]"
                        style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => setReviewFav(fav)}
                            className="underline underline-offset-4"
                            style={{ color: 'var(--polaris-text)' }}
                          >
                            回顾快照
                          </button>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 underline underline-offset-4"
                              style={{ color: 'var(--polaris-text)' }}
                            >
                              <span>原链接</span>
                              <ExternalLink size={10} />
                            </a>
                          )}
                        </div>
                        {savedRel && <span className="shrink-0 polaris-num">{savedRel}</span>}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {reviewFav && (
        <Suspense fallback={null}>
          <ReviewFavoriteModal
            fav={reviewFav}
            latestHref={
              appCatalog[reviewFav.canonicalId]
                ? `/?app=${encodeURIComponent(reviewFav.canonicalId)}`
                : undefined
            }
            onClose={() => setReviewFav(null)}
          />
        </Suspense>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[110] polaris-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{ borderColor: 'var(--polaris-gold-border)', color: 'var(--polaris-text)' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
