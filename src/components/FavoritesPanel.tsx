import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search, Trash2 } from 'lucide-react';
import {
  fetchAndroidApps,
  fetchFeedLatest,
  fetchIosApps,
  fetchSiteConfig
} from '@/lib/data';
import { compareVersions } from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  buildAppFavoriteSnapshot,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  removeFavorite,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import { sanitizeHttpsUrl } from '@/lib/url';
import type {
  AppCategory,
  AppEntry,
  FavoriteRecord,
  FeedItem,
  SiteConfig,
  UserPrefs
} from '@/types/contract';
import AppCard from './apps/AppCard';

const ReviewFavoriteModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ReviewFavoriteModal }))
);

type FavFilter = 'all' | 'downloaded' | 'updatable';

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
  const safeUrl = sanitizeHttpsUrl(fav.snapshot.url) || '';
  const isIpa = /\.ipa($|\?)/i.test(safeUrl);
  const isApk = /\.apk($|\?)/i.test(safeUrl);
  const ghRepoMatch = safeUrl.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  const repoUrl = sanitizeHttpsUrl(fav.snapshot.repoUrl) || (ghRepoMatch ? `https://github.com/${ghRepoMatch[1]}/${ghRepoMatch[2]}` : undefined);
  const owner = fav.snapshot.author || ghRepoMatch?.[1];
  const iconUrl =
    sanitizeHttpsUrl(fav.snapshot.iconUrl) ||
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

export default function FavoritesPanel() {
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [appCatalog, setAppCatalog] = useState<Record<string, AppEntry>>({});
  const [feedMap, setFeedMap] = useState<Record<string, FeedItem>>({});
  const [favFilter, setFavFilter] = useState<FavFilter>('all');
  const [favQuery, setFavQuery] = useState('');
  const [popId, setPopId] = useState<string | null>(null);
  const [reviewFav, setReviewFav] = useState<FavoriteRecord | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const syncLocal = useCallback(() => {
    setFavorites(getFavorites());
    setPrefs(getPrefs());
  }, []);

  useEffect(() => {
    syncLocal();
    try {
      const filterParam = new URLSearchParams(window.location.search).get('filter');
      if (filterParam === 'updatable' || filterParam === 'downloaded') {
        setFavFilter(filterParam);
      }
    } catch {
      // ignore
    }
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

  const refreshCatalogs = useCallback(
    (bypassCache = false) => {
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
    },
    []
  );

  useEffect(() => {
    if (favorites.length === 0) return;
    refreshCatalogs(false);
  }, [favorites.length, refreshCatalogs]);

  useEffect(() => {
    const onTabRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: string }>).detail;
      if (!detail || detail.tab !== 'favorites') return;
      refreshCatalogs(true);
    };
    window.addEventListener('polaris:tab-refresh', onTabRefresh);
    return () => window.removeEventListener('polaris:tab-refresh', onTabRefresh);
  }, [refreshCatalogs]);

  useEffect(() => {
    if (!reviewFav || Object.keys(feedMap).length > 0) return;
    if (reviewFav.type !== 'feed' && !reviewFav.snapshot.feedId) return;
    void fetchFeedLatest()
      .then((feedRes) => {
        const fMap: Record<string, FeedItem> = {};
        for (const item of feedRes.items || []) {
          fMap[item.id] = item;
          if (item.targetId) fMap[item.targetId] = item;
        }
        setFeedMap(fMap);
      })
      .catch(() => {});
  }, [reviewFav, feedMap]);

  const resolveLatestVersion = useCallback(
    (fav: FavoriteRecord): string | undefined => {
      const app =
        appCatalog[fav.canonicalId] ||
        (fav.snapshot.targetId ? appCatalog[fav.snapshot.targetId] : undefined);
      if (app) return app.latestVersion || app.channels[0]?.version;
      return undefined;
    },
    [appCatalog]
  );

  const isFavUpdatable = useCallback(
    (fav: FavoriteRecord): boolean => {
      if (!fav.downloadedVersion) return false;
      const latestVer = resolveLatestVersion(fav);
      if (!latestVer) return false;
      return compareVersions(fav.downloadedVersion, latestVer) === 'update';
    },
    [resolveLatestVersion]
  );

  const downloadedCount = useMemo(
    () => favorites.filter((f) => Boolean(f.downloadedVersion?.trim())).length,
    [favorites]
  );

  const updatableCount = useMemo(
    () => favorites.filter((f) => isFavUpdatable(f)).length,
    [favorites, isFavUpdatable]
  );

  useEffect(() => {
    const hasDownloaded = favorites.some((f) => f.type === 'app' && Boolean(f.downloadedVersion));
    const catalogLoaded = Object.keys(appCatalog).length > 0;
    if (hasDownloaded && !catalogLoaded) return;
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
  }, [favorites, appCatalog, updatableCount]);

  // 排序口径：可更新优先置顶，其次按收藏时间（savedAt）倒序
  const orderedFavorites = useMemo(() => {
    const q = favQuery.trim().toLowerCase();
    const matched = favorites.filter((item) => {
      if (item.type === 'docker') return false;
      if (favFilter === 'updatable' && !isFavUpdatable(item)) return false;
      if (favFilter === 'downloaded' && !item.downloadedVersion?.trim()) return false;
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
      return String(b.savedAt || '').localeCompare(String(a.savedAt || ''));
    });
  }, [favorites, favQuery, favFilter, isFavUpdatable, appCatalog]);

  const favSwipeHandlers = useSwipeTabs(
    ['all', 'downloaded', 'updatable'] as const,
    favFilter,
    setFavFilter
  );

  const copyText = async (text: string, msg: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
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
    setPopId(app.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === app.canonicalId ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹' : '已取消收藏');
  };

  const resolvedReviewFeed = reviewFav
    ? feedMap[reviewFav.snapshot.feedId || reviewFav.id] || feedMap[reviewFav.canonicalId]
    : undefined;

  return (
    <div className="space-y-3.5">
      {/* 顶部三格数据统计卡：已收藏 / 已下载 / 可更新 */}
      <section className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setFavFilter('all')}
          className="polaris-card polaris-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor: favFilter === 'all' ? 'var(--polaris-gold-border)' : 'var(--polaris-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--polaris-muted)' }}>
            已收藏
          </div>
          <div className="text-xl font-bold polaris-num leading-none" style={{ color: 'var(--polaris-text)' }}>
            {favorites.length}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
            全部收藏
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFavFilter('downloaded')}
          className="polaris-card polaris-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor: favFilter === 'downloaded' ? 'var(--polaris-gold-border)' : 'var(--polaris-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--polaris-muted)' }}>
            已下载
          </div>
          <div className="text-xl font-bold polaris-num leading-none" style={{ color: 'var(--polaris-text)' }}>
            {downloadedCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
            已记版本
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFavFilter('updatable')}
          className="polaris-card polaris-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor:
              favFilter === 'updatable' || updatableCount > 0
                ? 'var(--polaris-gold-border)'
                : 'var(--polaris-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--polaris-muted)' }}>
            可更新
          </div>
          <div
            className="text-xl font-bold polaris-num leading-none"
            style={{ color: updatableCount > 0 ? 'var(--polaris-gold)' : 'var(--polaris-text)' }}
          >
            {updatableCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
            {updatableCount > 0 ? '点此查看' : '均已最新'}
          </div>
        </button>
      </section>

      {/* 筛选胶囊 + 搜索 */}
      <section {...favSwipeHandlers} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `全部（${favorites.length}）` },
                { id: 'downloaded', label: `已下载（${downloadedCount}）` },
                { id: 'updatable', label: `待更新（${updatableCount}）` }
              ] as const
            ).map((opt) => {
              const active = favFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFavFilter(opt.id)}
                  className="px-2.5 py-1 rounded-full text-xs transition-colors polaris-num"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--polaris-gold)',
                          color: 'var(--polaris-gold-fg)',
                          fontWeight: 600
                        }
                      : {
                          backgroundColor: 'var(--polaris-pill)',
                          color: 'var(--polaris-muted)'
                        }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 min-w-[140px]">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--polaris-muted)' }}
            />
            <input
              data-polaris-search="true"
              type="search"
              value={favQuery}
              onChange={(e) => setFavQuery(e.target.value)}
              placeholder="搜索收藏..."
              className="w-full pl-7 pr-2.5 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--polaris-card)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-text)'
              }}
            />
          </div>
        </div>

        {/* 收藏卡片列表（复用 AppCard 展示完整图标、版本、Star 与体积，按可更新置顶 + 收藏时间倒序） */}
        {orderedFavorites.length === 0 ? (
          <div
            className="polaris-card border p-6 text-center space-y-1.5 text-xs"
            style={{ color: 'var(--polaris-muted)' }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--polaris-text)' }}>
              {favFilter === 'updatable'
                ? '当前没有检测到待更新应用'
                : favFilter === 'downloaded'
                  ? '当前还没有记录已下载的应用'
                  : '还没有收藏条目'}
            </p>
            <p>
              {favFilter === 'updatable'
                ? '已记录下载版本的条目均已是目录最新版本。'
                : favFilter === 'downloaded'
                  ? '在「应用」点击下载或唤起签名工具时会自动记录版本，便于后续追踪更新。'
                  : '去「应用」点亮星标或下载，即可在这里追踪版本更新。'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
            {orderedFavorites.map((fav) => {
              // 1. 应用收藏 -> 统一渲染 AppCard（完整图标、版本、Star、体积与可更新提示）
              if (fav.type === 'app') {
                const resolvedApp =
                  appCatalog[fav.canonicalId] ||
                  (fav.snapshot.targetId ? appCatalog[fav.snapshot.targetId] : undefined) ||
                  buildFallbackAppEntry(fav);
                return (
                  <AppCard
                    key={fav.canonicalId}
                    app={resolvedApp}
                    prefs={prefs}
                    siteConfig={siteConfig}
                    favorites={favorites}
                    showCategoryBadge
                    showDownloadedBanner
                    isPopping={popId === resolvedApp.canonicalId}
                    onToggleFavorite={handleToggleAppFav}
                    onCopy={(text, msg) => void copyText(text, msg)}
                    onToast={showToast}
                  />
                );
              }

              // 2. 动态 / 教程兼容卡片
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
                          {fav.type === 'docker'
                            ? '容器'
                            : fav.type === 'feed'
                              ? '动态'
                              : '收藏'}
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

      {reviewFav && (
        <Suspense fallback={null}>
          <ReviewFavoriteModal
            fav={reviewFav}
            resolvedFeed={resolvedReviewFeed}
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
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 polaris-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{ borderColor: 'var(--polaris-gold-border)', color: 'var(--polaris-text)' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
