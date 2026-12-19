import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  X
} from 'lucide-react';
import {
  fetchAndroidApps,
  fetchEnhancements,
  fetchIosApps,
  fetchSiteConfig,
  sortAppsByTrending,
  sortAppsByUpdatedAt
} from '@/lib/data';
import { searchGitHubRepos, type GitHubRepoHit } from '@/lib/githubSearch';
import { applyMirrorUrl, compareVersions } from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  findMatchingFavorite,
  getCustomSources,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  isAppFavorited,
  recordDownloadFavorite,
  savePrefs,
  toggleFavorite
} from '@/lib/storage';
import { formatGitHubStars } from '@/lib/format';
import { formatRelativeTime } from '@/lib/time';
import { useSwipeNavigation } from '@/lib/useSwipeTabs';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  APP_CATEGORY_META,
  type AppCategory,
  type AppEntry,
  type CustomSource,
  type EnhancementEntry,
  type FavoriteRecord,
  type SiteConfig,
  type UserPrefs
} from '@/types/contract';

const AppDetailModal = lazy(() => import('./apps/AppDetailModal'));
const CustomSourcesPanel = lazy(() => import('./apps/CustomSourcesPanel'));
const EnhancementsPanel = lazy(() => import('./apps/EnhancementsPanel'));
const OnboardingModal = lazy(() => import('./OnboardingModal'));

type AppsTab = 'trending' | 'sources' | 'enhancements';

const APPS_PAGE_SIZE = 20;

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatPackageSize(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb < 1) return `${Math.round(bytes / 1024)} KB`;
  return `${mb.toFixed(1)} MB`;
}

export default function AppsHub() {
  const [hydrated, setHydrated] = useState(false);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [enhancements, setEnhancements] = useState<EnhancementEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppsTab>('trending');
  const [selectedCategory, setSelectedCategory] = useState<'all' | AppCategory>('all');
  const [sortBy, setSortBy] = useState<'stars' | 'updated'>('stars');
  const [visibleCount, setVisibleCount] = useState<number>(APPS_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const enhLoadedRef = useRef(false);
  const [activeApp, setActiveApp] = useState<AppEntry | null>(null);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [favoritesList, setFavoritesList] = useState<FavoriteRecord[]>([]);
  const [popId, setPopId] = useState<string | null>(null);
  const handledDeepLinkRef = useRef(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [ghState, setGhState] = useState<{
    loading: boolean;
    query: string;
    items: GitHubRepoHit[];
    fromCache?: boolean;
    errorMsg?: string;
    fallbackUrl?: string;
  } | null>(null);

  const [customSources, setCustomSources] = useState<CustomSource[]>([]);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const platform: 'ios' | 'android' = prefs.platform === 'android' ? 'android' : 'ios';

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const syncLocalState = useCallback(() => {
    const nextPrefs = getPrefs();
    setPrefs(nextPrefs);
    setFavoritesList(getFavorites());

    const nextPlatform = nextPrefs.platform === 'android' ? 'android' : 'ios';
    const srcs = getCustomSources().filter(
      (s) => (s.platform || 'ios') === nextPlatform
    );
    setCustomSources(srcs);
    setHydrated(true);
  }, []);

  useEffect(() => {
    syncLocalState();
    const onChange = () => syncLocalState();
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncLocalState]);

  const loadData = useCallback(
    async (bypassCache = false, targetPlatform: 'ios' | 'android' = platform) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const shouldRefreshEnh = enhLoadedRef.current || activeTab === 'enhancements';
        const [cfg, appsRes, enhRes] = await Promise.all([
          fetchSiteConfig(),
          targetPlatform === 'android'
            ? fetchAndroidApps(bypassCache)
            : fetchIosApps(bypassCache),
          shouldRefreshEnh
            ? fetchEnhancements(bypassCache).catch(() => null)
            : Promise.resolve(null)
        ]);
        setSiteConfig(cfg);
        setApps(appsRes.items);
        if (enhRes) {
          enhLoadedRef.current = true;
          setEnhancements(enhRes.items);
        }

        if (!handledDeepLinkRef.current && typeof window !== 'undefined') {
          handledDeepLinkRef.current = true;
          const rawTarget = new URLSearchParams(window.location.search).get('app');
          if (rawTarget) {
            const normalized = rawTarget.includes(':')
              ? rawTarget
              : `${targetPlatform}:${rawTarget}`;
            if (normalized.startsWith('android:') && targetPlatform !== 'android') {
              savePrefs({ platform: 'android' });
            } else if (normalized.startsWith('ios:') && targetPlatform !== 'ios') {
              savePrefs({ platform: 'ios' });
            }
            const matched = appsRes.items.find(
              (a) => a.canonicalId === normalized || a.canonicalId === rawTarget
            );
            if (matched) {
              setActiveApp(matched);
            }
          }
        }
        if (bypassCache) showToast('已刷新应用列表');
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载应用数据失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [platform, activeTab, showToast]
  );

  useEffect(() => {
    if (!hydrated) return;
    setGhState(null);
    void loadData(false, platform);
  }, [hydrated, platform, loadData]);

  useEffect(() => {
    if (!hydrated || activeTab !== 'enhancements' || enhLoadedRef.current) {
      return;
    }
    enhLoadedRef.current = true;
    void fetchEnhancements(false)
      .then((res) => setEnhancements(res.items))
      .catch(() => {});
  }, [hydrated, activeTab]);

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

  const matchesSearch = useCallback(
    (app: AppEntry) => {
      if (!debouncedQuery) return true;
      return (
        app.name.toLowerCase().includes(debouncedQuery) ||
        app.summary.toLowerCase().includes(debouncedQuery) ||
        (app.bundleId || '').toLowerCase().includes(debouncedQuery)
      );
    },
    [debouncedQuery]
  );

  const matchesCategoryAndSearch = useCallback(
    (app: AppEntry) => {
      if (selectedCategory !== 'all' && app.category !== selectedCategory) return false;
      return matchesSearch(app);
    },
    [selectedCategory, matchesSearch]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | AppCategory, number> = {
      all: apps.length,
      media: 0,
      tool: 0,
      proxy: 0,
      game: 0,
      other: 0
    };
    for (const a of apps) {
      counts[a.category] = (counts[a.category] || 0) + 1;
    }
    return counts;
  }, [apps]);

  const availableCategories = useMemo(
    () =>
      (['all', 'media', 'tool', 'proxy', 'game', 'other'] as const).filter(
        (c) => c === 'all' || categoryCounts[c] > 0
      ),
    [categoryCounts]
  );

  const trendingApps = useMemo(() => {
    const sorted = sortBy === 'updated' ? sortAppsByUpdatedAt(apps) : sortAppsByTrending(apps);
    return sorted.filter(matchesCategoryAndSearch);
  }, [apps, sortBy, matchesCategoryAndSearch]);

  useEffect(() => {
    setVisibleCount(APPS_PAGE_SIZE);
  }, [activeTab, platform, selectedCategory, sortBy, debouncedQuery]);

  const displayedTrendingApps = useMemo(
    () => trendingApps.slice(0, visibleCount),
    [trendingApps, visibleCount]
  );
  const hasMoreApps = activeTab === 'trending' && visibleCount < trendingApps.length;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || error || !hasMoreApps) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => prev + APPS_PAGE_SIZE);
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, error, hasMoreApps]);

  const handleToggleFav = (e: React.MouseEvent, app: AppEntry) => {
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
    showToast(saved ? '已加入收藏夹（含离线快照）' : '已取消收藏');
  };

  const handleShareApp = async (app: AppEntry) => {
    const primary = app.channels[0];
    const ver = primary?.version || app.latestVersion;
    const rawDirectUrl =
      sanitizeHttpsUrl(primary?.url) || sanitizeHttpsUrl(primary?.releaseUrl);
    const directUrl = rawDirectUrl
      ? applyMirrorUrl(rawDirectUrl, prefs, siteConfig).url
      : `${window.location.origin}/apps?app=${encodeURIComponent(app.canonicalId)}`;
    const shareTitle = `${app.name}${ver ? ` v${ver}` : ''}`;
    const shareText = `${shareTitle}\n${directUrl}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: shareText });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await copyText(shareText, '已复制应用下载直链');
  };

  const handleToggleGhFav = (hit: GitHubRepoHit) => {
    const cid = `${platform}:gh:${hit.fullName}`;
    const saved = toggleFavorite({
      type: 'app',
      id: cid,
      canonicalId: cid,
      snapshot: {
        title: hit.name,
        summary: hit.description,
        category: 'other',
        url: hit.releaseUrl || hit.htmlUrl
      }
    });
    showToast(saved ? '已加入收藏夹' : '已取消收藏');
  };

  const handleGitHubSearch = async () => {
    const q = searchInput.trim();
    if (!q) return;
    setGhState({ loading: true, query: q, items: [] });
    const res = await searchGitHubRepos(q, platform);
    if (res.ok) {
      setGhState({
        loading: false,
        query: q,
        items: res.items,
        fromCache: res.fromCache
      });
      return;
    }
    setGhState({
      loading: false,
      query: q,
      items: [],
      errorMsg: res.message,
      fallbackUrl: res.fallbackUrl
    });
  };

  const renderAppCard = (app: AppEntry) => {
    const primary = app.channels[0];
    const catMeta = APP_CATEGORY_META[app.category] || APP_CATEGORY_META.other;
    const safeIcon = sanitizeHttpsUrl(app.iconUrl);
    const showIcon = Boolean(safeIcon && !failedIcons[app.canonicalId]);
    const favLookup = { canonicalId: app.canonicalId, name: app.name, url: sanitizeHttpsUrl(primary?.url) };
    const isFav = isAppFavorited(favoritesList, favLookup);
    const favRecord = findMatchingFavorite(favoritesList, favLookup);
    const hasUpdate =
      compareVersions(favRecord?.downloadedVersion, app.latestVersion || primary?.version) ===
      'update';
    const timeSource =
      app.versionDate || app.updatedAt || primary?.releasedAt || primary?.lastCheckedAt;
    const shortDate = formatShortDate(timeSource);
    const sizeText = formatPackageSize(primary?.sizeBytes);
    const starsText = formatGitHubStars(app.stars);
    const rawVersion = primary?.version || app.latestVersion || '';
    const versionText = rawVersion
      ? `版本 ${/^v/i.test(rawVersion) ? rawVersion : `v${rawVersion}`}`
      : '版本见发布页';
    const metaLine = [
      versionText,
      sizeText ? `体积 ${sizeText}` : '体积见发布页',
      timeSource ? `${formatRelativeTime(timeSource)}${shortDate ? `（${shortDate}）` : ''}` : ''
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <article
        key={app.canonicalId}
        className="nw-card nw-card-press border p-4 space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            {showIcon ? (
              <img
                src={safeIcon}
                alt={app.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedIcons((prev) => ({ ...prev, [app.canonicalId]: true }))
                }
                className="w-10 h-10 rounded-xl border object-cover shrink-0"
                style={{ borderColor: 'var(--nw-border)', backgroundColor: 'var(--nw-surface)' }}
              />
            ) : (
              <div
                className="w-10 h-10 rounded-xl border flex items-center justify-center text-sm font-bold shrink-0"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                {app.name.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-sm font-semibold">{app.name}</h2>
                {selectedCategory === 'all' && (
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-medium border"
                    style={{
                      backgroundColor: catMeta.bg,
                      color: catMeta.fg,
                      borderColor: catMeta.border
                    }}
                  >
                    {catMeta.label}
                  </span>
                )}
                {app.isOfficial && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs border"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }}
                  >
                    <ShieldCheck size={11} />
                    <span>官方</span>
                  </span>
                )}
                {hasUpdate && (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-xs border font-medium"
                    style={{
                      backgroundColor: 'var(--nw-gold-soft)',
                      borderColor: 'var(--nw-gold-border)',
                      color: 'var(--nw-gold)'
                    }}
                  >
                    有新版
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                {app.summary}
              </p>
            </div>
          </div>

          {starsText && (
            <span
              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium nw-num"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
              title={`GitHub 星标 ${starsText}`}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.91c.58.11.79-.25.79-.55v-2.14c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.42.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
              </svg>
              <span>{starsText}</span>
            </span>
          )}
        </div>

        <div className="text-xs truncate nw-num" style={{ color: 'var(--nw-muted)' }}>
          {metaLine}
        </div>

        <div
          className="flex items-center justify-between gap-2 pt-2 border-t text-xs"
          style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              aria-label={`分享 ${app.name}`}
              onClick={() => void handleShareApp(app)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              <Share2 size={11} />
              <span>分享</span>
            </button>
            <button
              type="button"
              aria-label={isFav ? '取消收藏应用' : '收藏应用'}
              onClick={(e) => handleToggleFav(e, app)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                popId === app.canonicalId ? 'nw-pop' : ''
              }`}
              style={
                isFav
                  ? {
                      backgroundColor: 'var(--nw-gold-soft)',
                      borderColor: 'var(--nw-gold-border)',
                      color: 'var(--nw-gold)'
                    }
                  : {
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }
              }
            >
              <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
              <span>{isFav ? '已收藏' : '收藏'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveApp(app)}
            className="shrink-0 px-3.5 py-1 rounded-full text-xs font-semibold shadow-sm transition-transform active:scale-95"
            style={{
              backgroundColor: 'var(--nw-gold)',
              color: 'var(--nw-gold-fg)'
            }}
          >
            获取
          </button>
        </div>
      </article>
    );
  };

  const tabOptions: Array<{ id: AppsTab; label: string }> = [
    { id: 'trending', label: '高星热门' },
    { id: 'sources', label: '我的软件源' },
    { id: 'enhancements', label: '功能增强' }
  ];

  const primaryTabBarRef = useRef<HTMLDivElement | null>(null);
  const categoryBarRef = useRef<HTMLDivElement | null>(null);

  const swipeHandlers = useSwipeNavigation({
    onSwipeLeft: () => {
      if (activeTab === 'trending') {
        const idx = availableCategories.indexOf(selectedCategory);
        if (idx !== -1 && idx < availableCategories.length - 1) {
          setSelectedCategory(availableCategories[idx + 1]);
        } else {
          setActiveTab('sources');
        }
      } else if (activeTab === 'sources') {
        setActiveTab('enhancements');
      }
    },
    onSwipeRight: () => {
      if (activeTab === 'enhancements') {
        setActiveTab('sources');
      } else if (activeTab === 'sources') {
        setActiveTab('trending');
      } else if (activeTab === 'trending') {
        const idx = availableCategories.indexOf(selectedCategory);
        if (idx > 0) {
          setSelectedCategory(availableCategories[idx - 1]);
        }
      }
    }
  });

  useEffect(() => {
    primaryTabBarRef.current
      ?.querySelector<HTMLElement>('[data-active-pill="true"]')
      ?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    categoryBarRef.current
      ?.querySelector<HTMLElement>('[data-active-pill="true"]')
      ?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeTab, selectedCategory]);

  const currentObKey = platform === 'android' ? 'appsAndroid' : 'appsIos';
  const showOnboarding = hydrated && prefs.onboarding[currentObKey] === 'pending';

  return (
    <div className="space-y-3" {...swipeHandlers}>
      {/* 吸顶横向分类标签栏 */}
      <div
        className="nw-glass sticky top-0 z-20 -mx-4 px-4 py-2.5 border-b flex items-center gap-2"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        <div ref={primaryTabBarRef} className="flex-1 flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
          {tabOptions.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                data-active-pill={selected ? 'true' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className="shrink-0 px-3 py-1.5 rounded-full text-xs transition-colors"
                style={
                  selected
                    ? {
                        backgroundColor: 'var(--nw-gold)',
                        color: 'var(--nw-gold-fg)',
                        fontWeight: 600
                      }
                    : {
                        backgroundColor: 'var(--nw-pill)',
                        color: 'var(--nw-muted)',
                        fontWeight: 500
                      }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'trending' && (
          <button
            type="button"
            aria-label="切换应用排序方式"
            onClick={() => setSortBy((s) => (s === 'stars' ? 'updated' : 'stars'))}
            className="shrink-0 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            {sortBy === 'updated' ? '按时间' : '按热度'}
          </button>
        )}
      </div>

      {/* 站内搜索 + GitHub 公开搜索栏 */}
      {activeTab === 'trending' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--nw-muted)' }}
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setGhState(null);
                }}
                placeholder={`搜索站内${platform === 'android' ? '安卓' : ' iOS '}应用或 GitHub 开源仓库...`}
                className="w-full pl-8 pr-3 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              />
            </div>

            {searchInput.trim() && (
              <button
                type="button"
                onClick={() => void handleGitHubSearch()}
                disabled={ghState?.loading}
                className="shrink-0 px-3 py-2 rounded-xl border text-xs font-medium disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                {ghState?.loading ? '搜索中' : '搜 GitHub'}
              </button>
            )}
          </div>

          {ghState && (
            <section
              className="rounded-2xl border p-3.5 space-y-2.5 text-xs"
              style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  GitHub 公开搜索：{ghState.query}
                  {ghState.fromCache ? '（缓存）' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setGhState(null)}
                  className="p-1 rounded border"
                  style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                >
                  <X size={12} />
                </button>
              </div>

              {ghState.loading && (
                <p style={{ color: 'var(--nw-muted)' }}>
                  正在直连 GitHub 检索仓库并检查最新 Release 资产...
                </p>
              )}

              {!ghState.loading && ghState.errorMsg && (
                <div className="space-y-2">
                  <p style={{ color: 'var(--nw-muted)' }}>{ghState.errorMsg}</p>
                  {ghState.fallbackUrl && (
                    <a
                      href={ghState.fallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium"
                      style={{
                        backgroundColor: 'var(--nw-card)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <span>前往 GitHub 网页搜索</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              )}

              {!ghState.loading && !ghState.errorMsg && ghState.items.length === 0 && (
                <p style={{ color: 'var(--nw-muted)' }}>未检索到相关开源仓库。</p>
              )}

              {!ghState.loading && ghState.items.length > 0 && (
                <div className="space-y-2">
                  {ghState.items.map((hit) => {
                    const cid = `${platform}:gh:${hit.fullName}`;
                    const isFav = isAppFavorited(favoritesList, {
                      canonicalId: cid,
                      name: hit.name,
                      url: hit.releaseUrl || hit.htmlUrl
                    });
                    const assetUrl = hit.releaseAssetUrl
                      ? applyMirrorUrl(hit.releaseAssetUrl, prefs, siteConfig)
                      : null;

                    return (
                      <div
                        key={hit.id}
                        className="rounded-xl border p-2.5 space-y-1.5"
                        style={{
                          backgroundColor: 'var(--nw-card)',
                          borderColor: 'var(--nw-border)'
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold truncate">{hit.fullName}</span>
                              {(hit.assetKind === 'ipa' || hit.assetKind === 'apk') && (
                                <span
                                  className="px-1.5 py-0.5 rounded-full border text-xs"
                                  style={{
                                    backgroundColor: 'var(--nw-gold-soft)',
                                    color: 'var(--nw-gold)',
                                    borderColor: 'var(--nw-gold-border)'
                                  }}
                                >
                                  含 Release {hit.assetKind.toUpperCase()}
                                </span>
                              )}
                            </div>
                            <p style={{ color: 'var(--nw-muted)' }}>{hit.description}</p>
                          </div>

                          <button
                            type="button"
                            aria-label="收藏 GitHub 仓库"
                            onClick={() => handleToggleGhFav(hit)}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium"
                            style={
                              isFav
                                ? {
                                    backgroundColor: 'var(--nw-gold-soft)',
                                    borderColor: 'var(--nw-gold-border)',
                                    color: 'var(--nw-gold)'
                                  }
                                : {
                                    backgroundColor: 'var(--nw-surface)',
                                    borderColor: 'var(--nw-border)',
                                    color: 'var(--nw-muted)'
                                  }
                            }
                          >
                            <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
                            <span>{isFav ? '已收藏' : '收藏'}</span>
                          </button>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-between gap-2 pt-1"
                          style={{ color: 'var(--nw-muted)' }}
                        >
                          <span>
                            {hit.stars.toLocaleString()} 星标
                            {hit.updatedAt ? ` · ${formatRelativeTime(hit.updatedAt)}` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            {assetUrl && (
                              <a
                                href={assetUrl.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() =>
                                  recordDownloadFavorite({
                                    type: 'app',
                                    id: cid,
                                    canonicalId: cid,
                                    version: hit.latestVersion,
                                    snapshot: {
                                      title: hit.name,
                                      summary: hit.description,
                                      category: 'other',
                                      url: hit.releaseAssetUrl
                                    }
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold"
                                style={{
                                  backgroundColor: 'var(--nw-gold)',
                                  color: 'var(--nw-gold-fg)'
                                }}
                              >
                                <span>下载包</span>
                                <ExternalLink size={11} />
                              </a>
                            )}
                            <a
                              href={hit.releaseUrl || hit.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 underline underline-offset-4"
                              style={{ color: 'var(--nw-text)' }}
                            >
                              <span>仓库主页</span>
                              <ExternalLink size={11} />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* 二级分类快速筛选（高星热门，无右侧排序遮挡） */}
      {activeTab === 'trending' && (
        <div ref={categoryBarRef} className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
          {availableCategories.map((cat) => {
              const active = selectedCategory === cat;
              const label = cat === 'all' ? '全部分类' : APP_CATEGORY_META[cat].label;
              return (
                <button
                  key={cat}
                  type="button"
                  data-active-pill={active ? 'true' : undefined}
                  onClick={() => setSelectedCategory(cat)}
                  className="shrink-0 px-2.5 py-1 rounded-full border text-xs transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--nw-gold-soft)',
                          borderColor: 'var(--nw-gold-border)',
                          color: 'var(--nw-gold)',
                          fontWeight: 600
                        }
                      : {
                          backgroundColor: 'var(--nw-card)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-muted)'
                        }
                  }
                >
                  {label} ({categoryCounts[cat]})
                </button>
              );
            })}
        </div>
      )}

      {/* 加载与错误 */}
      {loading && (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border p-3.5 space-y-2 animate-pulse"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              <div className="h-4 w-1/2 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
              <div className="h-3 w-full rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          className="rounded-2xl border p-5 text-center space-y-2.5"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <p className="text-sm font-medium">应用列表加载失败</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            {error}
          </p>
          <button
            type="button"
            onClick={() => void loadData(false, platform)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            <RotateCcw size={13} />
            <span>重试</span>
          </button>
        </div>
      )}

      {/* Tab 1: 高星热门 */}
      {!loading && !error && activeTab === 'trending' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
            <span>
              共 {trendingApps.length} 款（{sortBy === 'updated' ? '最近更新优先' : '高星热度优先'}）
            </span>
            <div
              role="group"
              aria-label="快速切换应用平台"
              className="inline-flex rounded-full p-0.5 border shrink-0"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              {(
                [
                  { id: 'ios', label: 'iOS' },
                  { id: 'android', label: '安卓' }
                ] as const
              ).map((opt) => {
                const active = platform === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (platform === opt.id) return;
                      savePrefs({ platform: opt.id });
                      showToast(opt.id === 'ios' ? '已切换至 iOS 应用' : '已切换至安卓应用');
                    }}
                    className="px-2.5 py-0.5 rounded-full text-[11px] transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--nw-gold)',
                            color: 'var(--nw-gold-fg)',
                            fontWeight: 600
                          }
                        : { color: 'var(--nw-muted)' }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {trendingApps.length === 0 ? (
            <div
              className="rounded-2xl border p-5 text-center space-y-2.5 text-xs"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
            >
              <p className="font-medium" style={{ color: 'var(--nw-text)' }}>
                站内未找到匹配「{searchInput.trim()}」的应用
              </p>
              {searchInput.trim() && (
                <button
                  type="button"
                  onClick={() => void handleGitHubSearch()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--nw-gold)',
                    color: 'var(--nw-gold-fg)'
                  }}
                >
                  <Search size={12} />
                  <span>在 GitHub 搜索「{searchInput.trim()}」</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {displayedTrendingApps.map(renderAppCard)}
              <div ref={loadMoreRef} className="pt-1">
                {visibleCount < trendingApps.length ? (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + APPS_PAGE_SIZE)}
                    className="w-full py-2.5 rounded-2xl border text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--nw-card)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }}
                  >
                    加载更多应用（已展示 {displayedTrendingApps.length} / {trendingApps.length} 款）
                  </button>
                ) : (
                  <p className="text-center py-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
                    已展示全部 {trendingApps.length} 款应用
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: 我的软件源 */}
      {!loading && !error && activeTab === 'sources' && (
        <Suspense fallback={null}>
          <CustomSourcesPanel
            platform={platform}
            siteConfig={siteConfig}
            customSources={customSources}
            favorites={favoritesList}
            onSelectApp={setActiveApp}
            onToggleFavorite={handleToggleFav}
            onCopy={(text, msg) => void copyText(text, msg)}
            onToast={showToast}
          />
        </Suspense>
      )}

      {/* Tab 4: 功能增强（iOS 与安卓共用，需配合对应代理工具） */}
      {!loading && !error && activeTab === 'enhancements' && (
        <Suspense fallback={null}>
          <EnhancementsPanel
            enhancements={enhancements}
            siteConfig={siteConfig}
            onCopy={(text, msg) => void copyText(text, msg)}
          />
        </Suspense>
      )}

      {/* 获取抽屉（含镜像开关标注、失败兜底与自动收藏） */}
      {activeApp && (
        <Suspense fallback={null}>
          <AppDetailModal
            app={activeApp}
            prefs={prefs}
            siteConfig={siteConfig}
            onClose={() => setActiveApp(null)}
            onCopy={(text, msg) => void copyText(text, msg)}
            onToast={showToast}
          />
        </Suspense>
      )}

      {/* 首次四步新手引导弹窗 */}
      {showOnboarding && (
        <Suspense fallback={null}>
          <OnboardingModal
            flow={currentObKey}
            siteConfig={siteConfig}
            onFinish={() => {
              savePrefs({
                onboarding: { ...prefs.onboarding, [currentObKey]: 'done' }
              });
              setActiveTab('trending');
            }}
            onSkip={() => {
              savePrefs({
                onboarding: { ...prefs.onboarding, [currentObKey]: 'skipped' }
              });
            }}
          />
        </Suspense>
      )}

      {/* 右下角圆形悬浮刷新按钮 */}
      <button
        type="button"
        onClick={() => void loadData(true, platform)}
        disabled={refreshing}
        aria-label="刷新应用列表"
        title="刷新应用列表"
        className="fixed right-[max(1rem,calc(50%-224px))] bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 w-11 h-11 rounded-full nw-glass border flex items-center justify-center shadow-lg transition-transform active:scale-95 disabled:opacity-60"
        style={{
          borderColor: 'var(--nw-border)',
          color: refreshing ? 'var(--nw-gold)' : 'var(--nw-text)'
        }}
      >
        <RefreshCw size={17} className={refreshing ? 'animate-spin' : ''} />
      </button>

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 nw-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{
            borderColor: 'var(--nw-gold-border)',
            color: 'var(--nw-text)'
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
