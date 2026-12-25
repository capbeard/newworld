import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  X
} from 'lucide-react';
import {
  fetchAndroidApps,
  fetchIosApps,
  fetchSiteConfig,
  sortAppsByHeat,
  sortAppsByTrending,
  sortAppsByUpdatedAt
} from '@/lib/data';
import {
  fetchGitHubRepoByFullName,
  fetchGitHubRepoRelease,
  githubHitToAppEntry,
  searchGitHubRepos,
  type GitHubRepoHit
} from '@/lib/githubSearch';
import { ensureAutoMirrorSpeedtest } from '@/lib/mirror';
import {
  SHARE_IMPORT_EVENT,
  consumePendingShareImport,
  triggerHaptic,
  type ShareImportPayload
} from '@/lib/native';
import {
  STORAGE_CHANGE_EVENT,
  buildAppFavoriteSnapshot,
  getCustomSources,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  getSavedAppsTab,
  savePrefs,
  setSavedAppsTab,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { useSwipeNavigation } from '@/lib/useSwipeTabs';
import {
  APP_CATEGORY_META,
  type AppCategory,
  type AppEntry,
  type CustomSource,
  type FavoriteRecord,
  type SiteConfig,
  type UserPrefs
} from '@/types/contract';
import AppCard from './apps/AppCard';

const CustomSourcesPanel = lazy(() => import('./apps/CustomSourcesPanel'));

type AppsTab = 'trending' | 'sources';
type CatalogSort = 'heat' | 'updated' | 'stars';

const SORT_OPTIONS: Array<{ id: CatalogSort; label: string; triggerLabel: string }> = [
  { id: 'heat', label: '热度', triggerLabel: '按热度' },
  { id: 'updated', label: '最近更新', triggerLabel: '按更新' },
  { id: 'stars', label: '高星', triggerLabel: '按高星' }
];

const APPS_PAGE_SIZE = 20;

export default function AppsHub() {
  const [hydrated, setHydrated] = useState(false);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [catalogUpdatedAt, setCatalogUpdatedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppsTab>('trending');
  const selectAppsTab = useCallback((next: AppsTab) => {
    setActiveTab(next);
    setSavedAppsTab(next);
    triggerHaptic('selection');
  }, []);
  const [selectedCategory, setSelectedCategory] = useState<'all' | AppCategory>('all');
  const [catalogSort, setCatalogSort] = useState<CatalogSort>('heat');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(APPS_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [favoritesList, setFavoritesList] = useState<FavoriteRecord[]>([]);
  const [popId, setPopId] = useState<string | null>(null);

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
  const [showLowRelGh, setShowLowRelGh] = useState(false);

  const [customSources, setCustomSources] = useState<CustomSource[]>([]);
  const [pendingImport, setPendingImport] = useState<ShareImportPayload | null>(null);
  const [focusedAppId, setFocusedAppId] = useState<string | null>(null);
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>('dark');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const loadReqIdRef = useRef(0);
  const ghReqIdRef = useRef(0);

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
    setCustomSources(getCustomSources());
    if (typeof document !== 'undefined') {
      setResolvedTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    syncLocalState();
    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const appParam = params.get('app')?.trim() || '';
      const importSource = params.get('importSource');
      const importError = params.get('importError');
      const importRepo = params.get('importRepo')?.trim() || '';
      let effectivePlatform: 'ios' | 'android' =
        getPrefs().platform === 'android' ? 'android' : 'ios';
      if (appParam) {
        setFocusedAppId(appParam);
        setActiveTab('trending');
        setSelectedCategory('all');
        if (appParam.startsWith('android:')) {
          savePrefs({ platform: 'android' });
          effectivePlatform = 'android';
        } else if (appParam.startsWith('ios:')) {
          savePrefs({ platform: 'ios' });
          effectivePlatform = 'ios';
        }
      }
      if (tabParam === 'sources' || importSource || importError) {
        setActiveTab('sources');
        if (tabParam === 'sources') setSavedAppsTab('sources');
      } else if (tabParam === 'trending') {
        setActiveTab('trending');
        setSavedAppsTab('trending');
      } else if (!appParam) {
        setActiveTab(getSavedAppsTab(effectivePlatform));
      }
      if (importRepo) {
        setActiveTab('trending');
        setSavedAppsTab('trending');
        setSearchInput(importRepo);
        const reqId = ++ghReqIdRef.current;
        setGhState({ loading: true, query: importRepo, items: [] });
        void fetchGitHubRepoByFullName(importRepo, effectivePlatform).then((hit) => {
          if (reqId !== ghReqIdRef.current) return;
          if (hit) {
            setGhState({ loading: false, query: importRepo, items: [hit] });
          } else {
            setGhState({
              loading: false,
              query: importRepo,
              items: [],
              errorMsg: `未能读取 GitHub 仓库 ${importRepo}`,
              fallbackUrl: `https://github.com/${importRepo}`
            });
          }
        });
        params.delete('importRepo');
        const nextQuery = params.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`);
      } else if (importSource || importError) {
        setPendingImport({
          kind: 'source',
          ...(importSource ? { url: importSource } : {}),
          ...(importError ? { error: importError } : {})
        });
        params.delete('importSource');
        params.delete('importError');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
      }
    } catch {
      // ignore
    }
    const handleSharePayload = (detail: ShareImportPayload) => {
      if (detail.kind === 'github-repo' && detail.repoFullName) {
        const repoName = detail.repoFullName;
        setActiveTab('trending');
        setSavedAppsTab('trending');
        setSearchInput(repoName);
        const reqId = ++ghReqIdRef.current;
        setGhState({ loading: true, query: repoName, items: [] });
        const currPlat: 'ios' | 'android' = getPrefs().platform === 'android' ? 'android' : 'ios';
        void fetchGitHubRepoByFullName(repoName, currPlat).then((hit) => {
          if (reqId !== ghReqIdRef.current) return;
          if (hit) {
            setGhState({ loading: false, query: repoName, items: [hit] });
          } else {
            setGhState({
              loading: false,
              query: repoName,
              items: [],
              errorMsg: detail.error || `未能读取 GitHub 仓库 ${repoName}`,
              fallbackUrl: `https://github.com/${repoName}`
            });
          }
        });
        return;
      }
      setActiveTab('sources');
      setPendingImport(detail);
    };
    const onShareImport = (e: Event) => {
      const detail = (e as CustomEvent<ShareImportPayload>).detail;
      consumePendingShareImport();
      if (!detail) return;
      handleSharePayload(detail);
    };
    const onChange = () => syncLocalState();
    const mqLight =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: light)')
        : null;
    const onSchemeChange = () => {
      if (typeof document !== 'undefined') {
        setResolvedTheme(
          document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
        );
      }
    };
    window.addEventListener(SHARE_IMPORT_EVENT, onShareImport);
    const pendingShare = consumePendingShareImport();
    if (pendingShare) handleSharePayload(pendingShare);
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    mqLight?.addEventListener?.('change', onSchemeChange);
    return () => {
      window.removeEventListener(SHARE_IMPORT_EVENT, onShareImport);
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
      mqLight?.removeEventListener?.('change', onSchemeChange);
    };
  }, [syncLocalState]);

  const loadData = useCallback(
    async (bypassCache = false, targetPlatform: 'ios' | 'android' = platform) => {
      const reqId = ++loadReqIdRef.current;
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [cfg, appsRes] = await Promise.all([
          fetchSiteConfig(),
          targetPlatform === 'android'
            ? fetchAndroidApps(bypassCache)
            : fetchIosApps(bypassCache)
        ]);
        if (reqId !== loadReqIdRef.current) return;
        setSiteConfig(cfg);
        setApps(appsRes.items);
        setCatalogUpdatedAt(appsRes.updatedAt || appsRes.generatedAt || '');
        if (getPrefs().mirror.enabled) {
          void ensureAutoMirrorSpeedtest(cfg, false);
        }
        if (bypassCache) {
          triggerHaptic('success');
          showToast('已刷新应用列表');
        }
      } catch (err) {
        if (reqId !== loadReqIdRef.current) return;
        setError(err instanceof Error ? err.message : '加载应用数据失败');
      } finally {
        if (reqId === loadReqIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [platform, showToast]
  );

  useEffect(() => {
    if (!hydrated) return;
    ghReqIdRef.current += 1;
    setGhState(null);
    void loadData(false, platform);
  }, [hydrated, platform, loadData]);

  const { pullDistance, readyToRefresh } = usePullToRefresh({
    tab: 'apps',
    onRefresh: () => loadData(true, platform),
    disabled: refreshing
  });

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

  const matchesSearch = useCallback(
    (app: AppEntry) => {
      if (!debouncedQuery) return true;
      return (
        app.name.toLowerCase().includes(debouncedQuery) ||
        (app.author || '').toLowerCase().includes(debouncedQuery) ||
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

  const focusedApp = useMemo(() => {
    if (!focusedAppId) return null;
    return apps.find((a) => a.canonicalId === focusedAppId) || null;
  }, [apps, focusedAppId]);

  const trendingApps = useMemo(() => {
    const base =
      catalogSort === 'stars'
        ? sortAppsByTrending(apps)
        : catalogSort === 'updated'
          ? sortAppsByUpdatedAt(apps)
          : sortAppsByHeat(apps);
    const sorted = base.filter(matchesCategoryAndSearch);
    if (!focusedApp) return sorted;
    return [focusedApp, ...sorted.filter((a) => a.canonicalId !== focusedApp.canonicalId)];
  }, [apps, catalogSort, matchesCategoryAndSearch, focusedApp]);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    const onEsc = () => setSortMenuOpen(false);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('polaris:escape', onEsc);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('polaris:escape', onEsc);
    };
  }, [sortMenuOpen]);

  useEffect(() => {
    setVisibleCount(APPS_PAGE_SIZE);
  }, [activeTab, platform, selectedCategory, catalogSort, debouncedQuery]);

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
    triggerHaptic('light');
    setPopId(app.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === app.canonicalId ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹（自动追踪新版）' : '已取消收藏');
  };

  const handleGitHubSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchInput).trim();
    if (!q) return;
    const reqId = ++ghReqIdRef.current;
    setShowLowRelGh(false);
    setGhState({ loading: true, query: q, items: [] });
    const res = await searchGitHubRepos(q, platform);
    if (reqId !== ghReqIdRef.current) return;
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

  const handleInspectGhHit = useCallback(
    (hit: GitHubRepoHit) => {
      if (hit.inspected) return;
      void fetchGitHubRepoRelease(hit.fullName, platform).then((rel) => {
        setGhState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((item) => {
              if (item.id !== hit.id) return item;
              return {
                ...item,
                inspected: true,
                hasIpa: rel.hasIpa,
                hasApk: rel.hasApk,
                releaseUrl: rel.releaseUrl || item.releaseUrl,
                releaseAssetUrl: rel.releaseAssetUrl || item.releaseAssetUrl,
                assetSize: rel.assetSize ?? item.assetSize,
                releasePublishedAt: rel.publishedAt || item.releasePublishedAt,
                releaseNotes: rel.releaseNotes || item.releaseNotes,
                latestVersion: rel.latestVersion || item.latestVersion,
                assetKind: rel.matched ? (platform === 'android' ? 'apk' : 'ipa') : item.assetKind
              };
            })
          };
        });
      });
    },
    [platform]
  );

  const tabOptions: Array<{ id: AppsTab; label: string }> = [
    { id: 'trending', label: '精选库' },
    { id: 'sources', label: '自定义源' }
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
          selectAppsTab('sources');
        }
      }
    },
    onSwipeRight: () => {
      if (activeTab === 'sources') {
        selectAppsTab('trending');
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

  return (
    <div className="space-y-3" {...swipeHandlers}>
      {(pullDistance > 0 || refreshing) && (
        <div
          className="flex items-center justify-center gap-1.5 text-[11px] overflow-hidden transition-[height] duration-150"
          style={{
            height: `${refreshing ? 34 : pullDistance}px`,
            color: readyToRefresh || refreshing ? 'var(--polaris-gold)' : 'var(--polaris-muted)'
          }}
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          <span>
            {refreshing ? '正在刷新...' : readyToRefresh ? '松手立即刷新' : '继续下拉刷新'}
          </span>
        </div>
      )}

      {/* 吸顶顶栏（2A 极简品牌头 + 高星热门/自定义源） */}
      <div
        className="polaris-glass sticky top-[env(safe-area-inset-top)] z-20 -mx-4 px-4 py-2 border-b flex items-center justify-between gap-2"
        style={{ borderColor: 'var(--polaris-glass-border)' }}
      >
        <div className="shrink-0 flex items-center gap-2 min-w-0">
          <img
            src={resolvedTheme === 'light' ? '/icons/icon-light-192.png?v=21' : '/icons/icon-192.png?v=21'}
            alt="Polaris"
            width={24}
            height={24}
            className="w-6 h-6 rounded-[7px] border object-cover shrink-0"
            style={{ borderColor: 'var(--polaris-border)', backgroundColor: 'var(--polaris-card)' }}
          />
          <h1 className="text-[15px] font-extrabold tracking-tight leading-none" style={{ color: 'var(--polaris-text)' }}>
            Polaris
          </h1>
        </div>

        <div ref={primaryTabBarRef} className="flex items-center gap-1.5 overflow-x-auto polaris-scroll-hide">
          {tabOptions.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                data-active-pill={selected ? 'true' : undefined}
                onClick={() => selectAppsTab(tab.id)}
                className="shrink-0 px-3 py-1.5 rounded-full text-xs polaris-btn-press"
                style={
                  selected
                    ? {
                        backgroundColor: 'var(--polaris-primary-bg)',
                        color: 'var(--polaris-primary-fg)',
                        fontWeight: 600
                      }
                    : {
                        backgroundColor: 'var(--polaris-pill)',
                        color: 'var(--polaris-muted)',
                        fontWeight: 500
                      }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 站内搜索 + GitHub 公开搜索栏 */}
      {activeTab === 'trending' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--polaris-muted)' }}
              />
              <input
                ref={searchInputRef}
                data-polaris-search="true"
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) {
                    ghReqIdRef.current += 1;
                    setGhState(null);
                  }
                }}
                placeholder={`搜索站内${platform === 'android' ? '安卓' : ' iOS '}应用或 GitHub 开源仓库...`}
                className="w-full pl-8 pr-8 py-2 rounded-xl border text-[16px] lg:text-xs outline-none"
                style={{
                  backgroundColor: 'var(--polaris-card)',
                  borderColor: 'var(--polaris-border)',
                  color: 'var(--polaris-text)'
                }}
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQuery('');
                    ghReqIdRef.current += 1;
                    setGhState(null);
                    setShowLowRelGh(false);
                    searchInputRef.current?.focus();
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

            {searchInput.trim() && (
              <button
                type="button"
                onClick={() => void handleGitHubSearch()}
                disabled={ghState?.loading}
                className="shrink-0 px-3 py-2 rounded-xl border text-xs font-medium disabled:opacity-60 polaris-btn-press"
                style={{
                  backgroundColor: 'var(--polaris-surface)',
                  borderColor: 'var(--polaris-border)',
                  color: 'var(--polaris-text)'
                }}
              >
                {ghState?.loading ? '搜索中' : '搜 GitHub'}
              </button>
            )}
          </div>

          {ghState && (
            <section
              className="rounded-2xl border p-3.5 space-y-2.5 text-xs overflow-x-hidden"
              style={{ backgroundColor: 'var(--polaris-surface)', borderColor: 'var(--polaris-border)' }}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="font-semibold truncate min-w-0">
                  GitHub 公开搜索：{ghState.query}
                  {ghState.fromCache ? '（缓存）' : ''}
                </span>
                <button
                  type="button"
                  aria-label="关闭 GitHub 搜索结果"
                  onClick={() => {
                    ghReqIdRef.current += 1;
                    setGhState(null);
                  }}
                  className="shrink-0 p-1 rounded border"
                  style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
                >
                  <X size={12} />
                </button>
              </div>

              {ghState.loading && (
                <p style={{ color: 'var(--polaris-muted)' }}>
                  正在直连 GitHub 检索仓库并检查最新 Release 资产...
                </p>
              )}

              {!ghState.loading && ghState.errorMsg && (
                <div className="space-y-2">
                  <p style={{ color: 'var(--polaris-muted)' }}>{ghState.errorMsg}</p>
                  {ghState.fallbackUrl && (
                    <a
                      href={ghState.fallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium"
                      style={{
                        backgroundColor: 'var(--polaris-card)',
                        borderColor: 'var(--polaris-border)',
                        color: 'var(--polaris-text)'
                      }}
                    >
                      <span>前往 GitHub 网页搜索</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              )}

              {!ghState.loading && !ghState.errorMsg && ghState.items.length === 0 && (
                <p style={{ color: 'var(--polaris-muted)' }}>未检索到相关开源仓库。</p>
              )}

              {!ghState.loading && ghState.items.length > 0 && (() => {
                const primaryHits = ghState.items.filter((i) => !i.isLowRelevance);
                const lowRelHits = ghState.items.filter((i) => i.isLowRelevance);
                const hasMixedGhPlatforms =
                  ghState.items.some((i) => i.hasIpa || i.assetKind === 'ipa') &&
                  ghState.items.some((i) => i.hasApk || i.assetKind === 'apk');
                const renderHitCard = (hit: GitHubRepoHit) => {
                  const hitApp = githubHitToAppEntry(hit, platform);
                  return (
                    <AppCard
                      key={hit.id}
                      app={hitApp}
                      prefs={prefs}
                      siteConfig={siteConfig}
                      favorites={favoritesList}
                      showCategoryBadge={false}
                      showPlatformBadge={hasMixedGhPlatforms || Boolean(hit.hasIpa && hit.hasApk)}
                      isPopping={popId === hitApp.canonicalId}
                      onExpandInspect={hit.inspected ? undefined : () => handleInspectGhHit(hit)}
                      onToggleFavorite={handleToggleFav}
                      onCopy={(text, msg) => void copyText(text, msg)}
                      onToast={showToast}
                    />
                  );
                };

                return (
                  <div className="space-y-2 min-w-0">
                    {primaryHits.length === 0 ? (
                      <p style={{ color: 'var(--polaris-muted)' }}>
                        未找到直接匹配的移动端应用仓库，已折叠 {lowRelHits.length} 个 CLI / 包管理仓库。
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                        {primaryHits.map(renderHitCard)}
                      </div>
                    )}
                    {lowRelHits.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowLowRelGh((prev) => !prev)}
                          className="w-full inline-flex items-center justify-center gap-1 py-1.5 rounded-xl border text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--polaris-card)',
                            borderColor: 'var(--polaris-border)',
                            color: 'var(--polaris-muted)'
                          }}
                        >
                          <span>
                            {showLowRelGh
                              ? `收起 ${lowRelHits.length} 个非安装包 / 工具类仓库`
                              : `查看 ${lowRelHits.length} 个非安装包 / 工具类仓库`}
                          </span>
                          {showLowRelGh ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                        {showLowRelGh && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                            {lowRelHits.map(renderHitCard)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          )}
        </div>
      )}

      {/* 二级分类快速筛选（右侧渐隐遮罩） */}
      {activeTab === 'trending' && (
        <div ref={categoryBarRef} className="flex items-center gap-1.5 overflow-x-auto polaris-scroll-hide polaris-mask-fade-r pr-6">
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
                        backgroundColor: 'var(--polaris-gold-soft)',
                        borderColor: 'var(--polaris-gold-border)',
                        color: 'var(--polaris-gold)',
                        fontWeight: 600
                      }
                    : {
                        backgroundColor: 'var(--polaris-card)',
                        borderColor: 'var(--polaris-border)',
                        color: 'var(--polaris-muted)'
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
              style={{ backgroundColor: 'var(--polaris-card)', borderColor: 'var(--polaris-border)' }}
            >
              <div className="h-4 w-1/2 rounded" style={{ backgroundColor: 'var(--polaris-surface)' }} />
              <div className="h-3 w-full rounded" style={{ backgroundColor: 'var(--polaris-surface)' }} />
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          className="rounded-2xl border p-5 text-center space-y-2.5"
          style={{ backgroundColor: 'var(--polaris-card)', borderColor: 'var(--polaris-border)' }}
        >
          <p className="text-sm font-medium">应用列表加载失败</p>
          <p className="text-xs" style={{ color: 'var(--polaris-muted)' }}>
            {error}
          </p>
          <button
            type="button"
            onClick={() => void loadData(false, platform)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--polaris-surface)',
              borderColor: 'var(--polaris-border)',
              color: 'var(--polaris-text)'
            }}
          >
            <RotateCcw size={13} />
            <span>重试</span>
          </button>
        </div>
      )}

      {/* Tab 1: 精选库（单行统计 + 内联排序下拉 + 平台切换，首屏卡片上方严格 <= 4 层） */}
      {!loading && !error && activeTab === 'trending' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--polaris-muted)' }}>
            <span className="polaris-num min-w-0 truncate">
              共 {trendingApps.length} 款
              {catalogUpdatedAt ? ` · ${formatRelativeTime(catalogUpdatedAt)}同步` : ''}
            </span>

            <div className="shrink-0 flex items-center gap-1.5">
              <div ref={sortMenuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={sortMenuOpen}
                  aria-label="切换排序方式"
                  onClick={() => setSortMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded-full border text-[11px] font-medium whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: sortMenuOpen ? 'var(--polaris-surface)' : 'var(--polaris-card)',
                    borderColor: sortMenuOpen ? 'var(--polaris-gold-border)' : 'var(--polaris-border)',
                    color: 'var(--polaris-text)'
                  }}
                >
                  <span>{SORT_OPTIONS.find((o) => o.id === catalogSort)?.triggerLabel || '按热度'}</span>
                  <ChevronDown
                    size={11}
                    className={`transition-transform duration-150 ${sortMenuOpen ? 'rotate-180' : ''}`}
                    style={{ color: 'var(--polaris-muted)' }}
                  />
                </button>

                {sortMenuOpen && (
                  <div
                    role="menu"
                    aria-label="排序方式"
                    className="absolute right-0 top-full mt-1.5 z-40 min-w-[116px] rounded-xl border p-1 shadow-lg polaris-glass"
                    style={{ borderColor: 'var(--polaris-border)' }}
                  >
                    {SORT_OPTIONS.map((opt) => {
                      const active = catalogSort === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            setSortMenuOpen(false);
                            if (catalogSort === opt.id) return;
                            triggerHaptic('selection');
                            setCatalogSort(opt.id);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 text-left transition-colors"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--polaris-nav-active-bg)',
                                  color: 'var(--polaris-text)',
                                  fontWeight: 600
                                }
                              : { color: 'var(--polaris-muted)' }
                          }
                        >
                          <span>{opt.label}</span>
                          {active && <Check size={12} style={{ color: 'var(--polaris-gold)' }} />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                role="group"
                aria-label="快速切换应用平台"
                className="inline-flex rounded-full p-0.5 border shrink-0"
                style={{ backgroundColor: 'var(--polaris-card)', borderColor: 'var(--polaris-border)' }}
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
                        triggerHaptic('selection');
                        savePrefs({ platform: opt.id });
                        showToast(opt.id === 'ios' ? '已切换至 iOS 应用' : '已切换至安卓应用');
                      }}
                      className="px-2.5 py-0.5 rounded-full text-[11px] polaris-btn-press"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--polaris-primary-bg)',
                              color: 'var(--polaris-primary-fg)',
                              fontWeight: 600
                            }
                          : { color: 'var(--polaris-muted)' }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {trendingApps.length === 0 ? (
            <div
              className="rounded-2xl border p-5 text-center space-y-2.5 text-xs"
              style={{
                backgroundColor: 'var(--polaris-card)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-muted)'
              }}
            >
              <p className="font-medium" style={{ color: 'var(--polaris-text)' }}>
                站内未找到匹配「{searchInput.trim()}」的应用
              </p>
              {searchInput.trim() && (
                <button
                  type="button"
                  onClick={() => void handleGitHubSearch()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold polaris-btn-press"
                  style={{
                    backgroundColor: 'var(--polaris-primary-bg)',
                    color: 'var(--polaris-primary-fg)'
                  }}
                >
                  <Search size={12} />
                  <span>在 GitHub 搜索「{searchInput.trim()}」</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {focusedApp && (
                <div
                  className="px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: 'var(--polaris-gold-soft)',
                    borderColor: 'var(--polaris-gold-border)',
                    color: 'var(--polaris-gold)'
                  }}
                >
                  <span className="truncate font-medium">已定位：{focusedApp.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedAppId(null);
                      try {
                        const params = new URLSearchParams(window.location.search);
                        params.delete('app');
                        const q = params.toString();
                        window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
                      } catch {
                        // ignore
                      }
                    }}
                    className="shrink-0 underline underline-offset-2 font-semibold"
                  >
                    显示全部
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                {displayedTrendingApps.map((app) => (
                  <AppCard
                    key={app.canonicalId}
                    app={app}
                    prefs={prefs}
                    siteConfig={siteConfig}
                    favorites={favoritesList}
                    showCategoryBadge={selectedCategory === 'all'}
                    isPopping={popId === app.canonicalId}
                    initialExpanded={focusedApp?.canonicalId === app.canonicalId}
                    onToggleFavorite={handleToggleFav}
                    onCopy={(text, msg) => void copyText(text, msg)}
                    onToast={showToast}
                  />
                ))}
              </div>
              <div ref={loadMoreRef} className="pt-1">
                {visibleCount < trendingApps.length ? (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + APPS_PAGE_SIZE)}
                    className="w-full py-2.5 rounded-2xl border text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--polaris-card)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-muted)'
                    }}
                  >
                    加载更多应用（已展示 {displayedTrendingApps.length} / {trendingApps.length} 款）
                  </button>
                ) : (
                  <p className="text-center py-2 text-xs" style={{ color: 'var(--polaris-muted)' }}>
                    已展示全部 {trendingApps.length} 款应用
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: 自定义源 */}
      {!loading && !error && activeTab === 'sources' && (
        <Suspense fallback={null}>
          <CustomSourcesPanel
            platform={platform}
            prefs={prefs}
            siteConfig={siteConfig}
            customSources={customSources}
            favorites={favoritesList}
            pendingImport={pendingImport}
            onClearPendingImport={() => setPendingImport(null)}
            onSearchGitHub={(q) => {
              selectAppsTab('trending');
              setSearchInput(q);
              void handleGitHubSearch(q);
            }}
            onToggleFavorite={handleToggleFav}
            onCopy={(text, msg) => void copyText(text, msg)}
            onToast={showToast}
          />
        </Suspense>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[110] polaris-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{
            borderColor: 'var(--polaris-gold-border)',
            color: 'var(--polaris-text)'
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
