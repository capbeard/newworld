import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search, Trash2 } from 'lucide-react';
import {
  fetchAndroidApps,
  fetchDockerProjects,
  fetchFeedLatest,
  fetchIosApps,
  fetchSiteConfig
} from '@/lib/data';
import { compareVersions } from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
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
  DockerProject,
  FavoriteRecord,
  FeedItem,
  SiteConfig,
  UserPrefs
} from '@/types/contract';
import AppCard from './apps/AppCard';
import DockerCard from './selfhost/DockerCard';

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
  const owner = ghRepoMatch?.[1];
  const repoUrl = ghRepoMatch ? `https://github.com/${ghRepoMatch[1]}/${ghRepoMatch[2]}` : undefined;

  return {
    canonicalId: fav.canonicalId,
    platform,
    name: fav.snapshot.title,
    ...(owner ? { author: owner } : {}),
    ...(repoUrl ? { repoUrl } : {}),
    summary: fav.snapshot.summary || '来自自定义源或 GitHub 搜索的收藏应用。',
    category: isValidAppCategory(fav.snapshot.category) ? fav.snapshot.category : 'other',
    featured: false,
    isOfficial: Boolean(repoUrl),
    ...(fav.downloadedVersion ? { latestVersion: fav.downloadedVersion } : {}),
    versionDate: fav.downloadedAt || fav.savedAt,
    updatedAt: fav.downloadedAt || fav.savedAt,
    channels: safeUrl
      ? [
          {
            kind: repoUrl ? 'official' : 'altsource',
            action: isIpa ? 'ipa' : isApk ? 'apk' : 'page',
            label: repoUrl ? 'GitHub' : '收藏直链',
            url: safeUrl,
            ...(fav.downloadedVersion ? { version: fav.downloadedVersion } : {}),
            releasedAt: fav.downloadedAt || fav.savedAt,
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
  const [dockerCatalog, setDockerCatalog] = useState<Record<string, DockerProject>>({});
  const [feedMap, setFeedMap] = useState<Record<string, FeedItem>>({});
  const [favFilter, setFavFilter] = useState<FavFilter>('all');
  const [favQuery, setFavQuery] = useState('');
  const [expandedDockerId, setExpandedDockerId] = useState<string | null>(null);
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
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncLocal]);

  useEffect(() => {
    void fetchSiteConfig().then(setSiteConfig).catch(() => {});
  }, []);

  const refreshCatalogs = useCallback(
    (bypassCache = false) => {
      void Promise.all([
        fetchIosApps(bypassCache).catch(() => null),
        fetchAndroidApps(bypassCache).catch(() => null),
        fetchDockerProjects(bypassCache).catch(() => null)
      ]).then(([iosRes, androidRes, dockerRes]) => {
        const appsMap: Record<string, AppEntry> = {};
        for (const app of [...(iosRes?.items || []), ...(androidRes?.items || [])]) {
          appsMap[app.canonicalId] = app;
        }
        const dockersMap: Record<string, DockerProject> = {};
        for (const proj of dockerRes?.items || []) {
          dockersMap[proj.canonicalId] = proj;
        }
        if (Object.keys(appsMap).length > 0) setAppCatalog(appsMap);
        if (Object.keys(dockersMap).length > 0) setDockerCatalog(dockersMap);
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
    window.addEventListener('nw:tab-refresh', onTabRefresh);
    return () => window.removeEventListener('nw:tab-refresh', onTabRefresh);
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
      const proj =
        dockerCatalog[fav.canonicalId] ||
        (fav.snapshot.targetId ? dockerCatalog[fav.snapshot.targetId] : undefined);
      if (proj) return proj.latestVersion;
      return undefined;
    },
    [appCatalog, dockerCatalog]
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
    const hasDownloaded = favorites.some((f) => Boolean(f.downloadedVersion));
    const catalogLoaded =
      Object.keys(appCatalog).length > 0 || Object.keys(dockerCatalog).length > 0;
    if (hasDownloaded && !catalogLoaded) return;
    try {
      localStorage.setItem('nw:updatable-count:v1', String(updatableCount));
      const badgeEl = document.getElementById('nw-me-badge');
      const linkEl = document.getElementById('nw-nav-me') as HTMLAnchorElement | null;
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
  }, [favorites, appCatalog, dockerCatalog, updatableCount]);

  // 排序口径：可更新优先置顶，其次按收藏时间（savedAt）倒序
  const orderedFavorites = useMemo(() => {
    const q = favQuery.trim().toLowerCase();
    const matched = favorites.filter((item) => {
      if (favFilter === 'updatable' && !isFavUpdatable(item)) return false;
      if (favFilter === 'downloaded' && !item.downloadedVersion?.trim()) return false;
      if (!q) return true;
      const resolvedApp = appCatalog[item.canonicalId];
      const resolvedDocker = dockerCatalog[item.canonicalId];
      const haystack = [
        item.snapshot.title,
        item.snapshot.summary,
        resolvedApp?.name,
        resolvedApp?.author,
        resolvedApp?.summary,
        resolvedDocker?.name,
        resolvedDocker?.author,
        resolvedDocker?.summary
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
  }, [favorites, favQuery, favFilter, isFavUpdatable, appCatalog, dockerCatalog]);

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
    const primaryUrl = sanitizeHttpsUrl(app.channels[0]?.url);
    const saved = toggleFavorite({
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      snapshot: {
        title: app.name,
        summary: app.summary,
        category: app.category,
        url: primaryUrl
      }
    });
    setPopId(app.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === app.canonicalId ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹' : '已取消收藏');
  };

  const handleToggleDockerFav = (project: DockerProject) => {
    const saved = toggleFavorite({
      type: 'docker',
      id: project.canonicalId,
      canonicalId: project.canonicalId,
      snapshot: {
        title: project.name,
        summary: project.summary,
        category: project.useCases[0] || 'other',
        url: sanitizeHttpsUrl(project.githubRepo || project.repoUrl)
      }
    });
    setPopId(project.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === project.canonicalId ? null : prev)), 260);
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
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor: favFilter === 'all' ? 'var(--nw-gold-border)' : 'var(--nw-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            已收藏
          </div>
          <div className="text-xl font-bold nw-num leading-none" style={{ color: 'var(--nw-text)' }}>
            {favorites.length}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            全部收藏
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFavFilter('downloaded')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor: favFilter === 'downloaded' ? 'var(--nw-gold-border)' : 'var(--nw-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            已下载
          </div>
          <div className="text-xl font-bold nw-num leading-none" style={{ color: 'var(--nw-text)' }}>
            {downloadedCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            已记版本
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFavFilter('updatable')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor:
              favFilter === 'updatable' || updatableCount > 0
                ? 'var(--nw-gold-border)'
                : 'var(--nw-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            可更新
          </div>
          <div
            className="text-xl font-bold nw-num leading-none"
            style={{ color: updatableCount > 0 ? 'var(--nw-gold)' : 'var(--nw-text)' }}
          >
            {updatableCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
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
                  className="px-2.5 py-1 rounded-full text-xs transition-colors nw-num"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--nw-gold)',
                          color: 'var(--nw-gold-fg)',
                          fontWeight: 600
                        }
                      : {
                          backgroundColor: 'var(--nw-pill)',
                          color: 'var(--nw-muted)'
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
              style={{ color: 'var(--nw-muted)' }}
            />
            <input
              type="search"
              value={favQuery}
              onChange={(e) => setFavQuery(e.target.value)}
              placeholder="搜索收藏..."
              className="w-full pl-7 pr-2.5 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            />
          </div>
        </div>

        {/* 收藏卡片列表（统一采用应用/私服卡片格式，按可更新置顶 + 收藏时间倒序） */}
        {orderedFavorites.length === 0 ? (
          <div
            className="nw-card border p-6 text-center space-y-1.5 text-xs"
            style={{ color: 'var(--nw-muted)' }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--nw-text)' }}>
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
                  ? '在「应用」点击下载或转 LCSign 时会自动记录版本，便于后续追踪更新。'
                  : '去「应用」或「私服」点亮星标或下载，即可在这里追踪版本更新。'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {orderedFavorites.map((fav) => {
              // 1. 应用收藏 -> 统一渲染 AppCard（含可更新胶囊、版本对比与展开中文更新说明）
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

              // 2. 容器收藏 -> 统一渲染 DockerCard（与私服页格式完全一致）
              if (fav.type === 'docker') {
                const resolvedDocker =
                  dockerCatalog[fav.canonicalId] ||
                  (fav.snapshot.targetId ? dockerCatalog[fav.snapshot.targetId] : undefined);
                if (resolvedDocker) {
                  return (
                    <DockerCard
                      key={fav.canonicalId}
                      project={resolvedDocker}
                      isExpanded={expandedDockerId === resolvedDocker.canonicalId}
                      onToggleExpand={() =>
                        setExpandedDockerId((prev) =>
                          prev === resolvedDocker.canonicalId ? null : resolvedDocker.canonicalId
                        )
                      }
                      isFav
                      favRecord={fav}
                      showDownloadedBanner
                      isPopping={popId === resolvedDocker.canonicalId}
                      onToggleFavorite={handleToggleDockerFav}
                      onCopy={(text, msg) => void copyText(text, msg)}
                    />
                  );
                }
              }

              // 3. 动态 / 教程 / 未入库容器兼容卡片
              const safeUrl = sanitizeHttpsUrl(fav.snapshot.url);
              const savedRel = formatRelativeTime(fav.savedAt);
              return (
                <article
                  key={fav.canonicalId}
                  className="nw-card border p-4 space-y-2 text-xs"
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
                            backgroundColor: 'var(--nw-surface)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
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
                        <p className="leading-relaxed line-clamp-2" style={{ color: 'var(--nw-muted)' }}>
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
                      style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 pt-2 border-t text-[11px]"
                    style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setReviewFav(fav)}
                        className="underline underline-offset-4"
                        style={{ color: 'var(--nw-text)' }}
                      >
                        回顾快照
                      </button>
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 underline underline-offset-4"
                          style={{ color: 'var(--nw-text)' }}
                        >
                          <span>原链接</span>
                          <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                    {savedRel && <span className="shrink-0 nw-num">{savedRel}</span>}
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
                ? `/apps?app=${encodeURIComponent(reviewFav.canonicalId)}`
                : dockerCatalog[reviewFav.canonicalId]
                  ? `/selfhost?project=${encodeURIComponent(reviewFav.canonicalId)}`
                  : undefined
            }
            onClose={() => setReviewFav(null)}
          />
        </Suspense>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 nw-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{ borderColor: 'var(--nw-gold-border)', color: 'var(--nw-text)' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
