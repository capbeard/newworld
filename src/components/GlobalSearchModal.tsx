import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown, ChevronUp, ExternalLink, Search, X } from 'lucide-react';
import ModalPortal from '@/components/ModalPortal';
import AppCard from '@/components/apps/AppCard';
import {
  readCustomSourceCache,
  type CachedCustomSourceData
} from '@/lib/customSourceCache';
import { fetchAndroidApps, fetchIosApps, fetchSiteConfig } from '@/lib/data';
import {
  extractGitHubRepoKey,
  getCachedLiveReleases,
  type LiveReleaseInfo
} from '@/lib/githubReleases';
import {
  fetchGitHubRepoRelease,
  githubHitToAppEntry,
  searchGitHubRepos,
  type GitHubRepoHit
} from '@/lib/githubSearch';
import { compareVersions } from '@/lib/mirror';
import { triggerHaptic } from '@/lib/native';
import {
  STORAGE_CHANGE_EVENT,
  buildAppFavoriteSnapshot,
  getCustomSources,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  toggleFavorite
} from '@/lib/storage';
import { sanitizeAvatarSrc, sanitizeHttpsUrl, sanitizeSourceUrl } from '@/lib/url';
import type {
  AppCategory,
  AppEntry,
  CustomSource,
  FavoriteRecord,
  SiteConfig,
  UserPrefs
} from '@/types/contract';

declare global {
  interface Window {
    __polarisOpenSearch?: (opts?: { initialQuery?: string }) => void;
  }
}

const CATALOG_PAGE_SIZE = 20;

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
  const ghRepoMatch = safeUrl.match(
    /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i
  );
  const repoUrl =
    sanitizeHttpsUrl(fav.snapshot.repoUrl) ||
    (ghRepoMatch ? `https://github.com/${ghRepoMatch[1]}/${ghRepoMatch[2]}` : undefined);
  const owner = fav.snapshot.author || ghRepoMatch?.[1];
  const iconUrl =
    sanitizeAvatarSrc(fav.snapshot.iconUrl) ||
    (owner && repoUrl?.includes('github.com')
      ? `https://github.com/${owner}.png?size=80`
      : undefined);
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
    isOfficial:
      typeof fav.snapshot.isOfficial === 'boolean' ? fav.snapshot.isOfficial : Boolean(repoUrl),
    ...(typeof fav.snapshot.stars === 'number' && fav.snapshot.stars > 0
      ? { stars: fav.snapshot.stars }
      : {}),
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

export default function GlobalSearchModal() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [catalogLimit, setCatalogLimit] = useState(CATALOG_PAGE_SIZE);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [customSources, setCustomSources] = useState<CustomSource[]>([]);
  const [sourceCache, setSourceCache] = useState<Record<string, CachedCustomSourceData>>({});
  const [iosApps, setIosApps] = useState<AppEntry[]>([]);
  const [androidApps, setAndroidApps] = useState<AppEntry[]>([]);
  const [liveReleases, setLiveReleases] = useState<Record<string, LiveReleaseInfo>>({});
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [popId, setPopId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [showLowRelGh, setShowLowRelGh] = useState(false);
  const [ghState, setGhState] = useState<{
    loading: boolean;
    query: string;
    items: GitHubRepoHit[];
    fromCache?: boolean;
    errorMsg?: string;
    fallbackUrl?: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const ghReqIdRef = useRef(0);
  const loadingCatalogRef = useRef(false);

  const platform: 'ios' | 'android' = prefs.platform === 'android' ? 'android' : 'ios';

  const syncLocal = useCallback(() => {
    setPrefs(getPrefs());
    setFavorites(getFavorites());
    setCustomSources(getCustomSources());
    setSourceCache(readCustomSourceCache());
    setLiveReleases(getCachedLiveReleases());
  }, []);

  const ensureCatalogsLoaded = useCallback(async () => {
    if (catalogLoaded || loadingCatalogRef.current) return;
    loadingCatalogRef.current = true;
    setCatalogLoading(true);
    try {
      const [cfg, iosRes, androidRes] = await Promise.all([
        fetchSiteConfig().catch(() => null),
        fetchIosApps(false).catch(() => null),
        fetchAndroidApps(false).catch(() => null)
      ]);
      if (cfg) setSiteConfig(cfg);
      if (iosRes?.items) setIosApps(iosRes.items);
      if (androidRes?.items) setAndroidApps(androidRes.items);
      setCatalogLoaded(true);
    } finally {
      loadingCatalogRef.current = false;
      setCatalogLoading(false);
    }
  }, [catalogLoaded]);

  const closeModal = useCallback(() => {
    ghReqIdRef.current += 1;
    setOpen(false);
    setGhState(null);
    setShowLowRelGh(false);
    setCatalogLimit(CATALOG_PAGE_SIZE);
  }, []);

  const openModalSync = useCallback(
    (opts?: { initialQuery?: string }) => {
      syncLocal();
      flushSync(() => {
        if (typeof opts?.initialQuery === 'string') {
          setQuery(opts.initialQuery);
        }
        setCatalogLimit(CATALOG_PAGE_SIZE);
        setOpen(true);
      });
      inputRef.current?.focus();
      void ensureCatalogsLoaded();
    },
    [syncLocal, ensureCatalogsLoaded]
  );

  useEffect(() => {
    syncLocal();
    const onChange = () => syncLocal();
    const onOpenEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ initialQuery?: string }>).detail;
      openModalSync(detail);
    };
    const onEsc = () => {
      setOpen((prev) => {
        if (!prev) return prev;
        ghReqIdRef.current += 1;
        setGhState(null);
        setShowLowRelGh(false);
        return false;
      });
    };

    window.__polarisOpenSearch = openModalSync;
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    window.addEventListener('polaris:open-search', onOpenEvent);
    window.addEventListener('polaris:escape', onEsc);

    const triggerBtn = document.getElementById('polaris-global-search-trigger');
    const onTriggerClick = () => {
      triggerHaptic('selection');
      openModalSync();
    };
    triggerBtn?.addEventListener('click', onTriggerClick);

    return () => {
      if (window.__polarisOpenSearch === openModalSync) {
        delete window.__polarisOpenSearch;
      }
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
      window.removeEventListener('polaris:open-search', onOpenEvent);
      window.removeEventListener('polaris:escape', onEsc);
      triggerBtn?.removeEventListener('click', onTriggerClick);
    };
  }, [syncLocal, openModalSync]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const copyText = useCallback(async (text: string, msg: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      triggerHaptic('light');
      setToastMsg(msg);
    } catch {
      setToastMsg('已生成内容，请手动复制');
    }
  }, []);

  const handleToggleFav = useCallback((e: React.MouseEvent, app: AppEntry) => {
    e.stopPropagation();
    const saved = toggleFavorite({
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      snapshot: buildAppFavoriteSnapshot(app)
    });
    if (saved === null) {
      setToastMsg('本地存储空间不足，可清理部分自定义源后重试');
      return;
    }
    triggerHaptic('light');
    setPopId(app.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === app.canonicalId ? null : prev)), 260);
    setToastMsg(saved ? '已加入收藏夹（自动追踪新版）' : '已取消收藏');
  }, []);

  const handleGitHubSearch = useCallback(
    async (overrideQuery?: string) => {
      const q = (overrideQuery ?? query).trim();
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
    },
    [query, platform]
  );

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

  const trimmedQuery = query.trim().toLowerCase();

  const catalogMap = useMemo(() => {
    const map: Record<string, AppEntry> = {};
    for (const app of iosApps) map[app.canonicalId] = app;
    for (const app of androidApps) map[app.canonicalId] = app;
    return map;
  }, [iosApps, androidApps]);

  const customAppMap = useMemo(() => {
    const map: Record<string, AppEntry> = {};
    for (const entry of Object.values(sourceCache)) {
      if (!entry || !Array.isArray(entry.apps)) continue;
      for (const app of entry.apps) {
        if (app?.canonicalId && !map[app.canonicalId]) {
          map[app.canonicalId] = app;
        }
      }
    }
    return map;
  }, [sourceCache]);

  const favoriteMatches = useMemo(() => {
    if (!trimmedQuery) return [];
    const matched: Array<{ fav: FavoriteRecord; app: AppEntry; repoKey: string | null }> = [];
    for (const fav of favorites) {
      if (fav.type !== 'app') continue;
      const base =
        catalogMap[fav.canonicalId] ||
        customAppMap[fav.canonicalId] ||
        (fav.snapshot.targetId
          ? catalogMap[fav.snapshot.targetId] || customAppMap[fav.snapshot.targetId]
          : undefined) ||
        buildFallbackAppEntry(fav);
      const haystack = [
        fav.snapshot.title,
        fav.snapshot.summary,
        fav.snapshot.author,
        base.name,
        base.author,
        base.summary,
        base.bundleId
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(trimmedQuery)) continue;
      const repoKey =
        extractGitHubRepoKey(base.repoUrl) ||
        extractGitHubRepoKey(base.channels[0]?.url) ||
        extractGitHubRepoKey(fav.snapshot.repoUrl) ||
        extractGitHubRepoKey(fav.snapshot.url);
      const live = repoKey ? liveReleases[repoKey] : undefined;
      let resolved = base;
      if (live?.latestVersion) {
        const baseVer = base.latestVersion || base.channels[0]?.version;
        if (!baseVer || compareVersions(baseVer, live.latestVersion) === 'update') {
          resolved = {
            ...base,
            latestVersion: live.latestVersion,
            ...(live.publishedAt ? { versionDate: live.publishedAt, updatedAt: live.publishedAt } : {}),
            channels: base.channels.map((ch, i) =>
              i === 0
                ? {
                    ...ch,
                    version: live.latestVersion,
                    ...(live.publishedAt ? { releasedAt: live.publishedAt } : {})
                  }
                : ch
            )
          };
        }
      }
      matched.push({ fav, app: resolved, repoKey });
    }
    return matched;
  }, [trimmedQuery, favorites, catalogMap, customAppMap, liveReleases]);

  const customSourceMatches = useMemo(() => {
    if (!trimmedQuery) return [];
    const results: Array<{ key: string; app: AppEntry; sourceName: string }> = [];
    for (const src of customSources) {
      const entry = sourceCache[src.id];
      const srcName = entry?.sourceName || src.name;
      const srcNameHit = srcName.toLowerCase().includes(trimmedQuery);
      for (const app of entry?.apps || []) {
        const hit =
          srcNameHit ||
          app.name.toLowerCase().includes(trimmedQuery) ||
          (app.author || '').toLowerCase().includes(trimmedQuery) ||
          (app.bundleId || '').toLowerCase().includes(trimmedQuery) ||
          app.summary.toLowerCase().includes(trimmedQuery);
        if (hit) {
          results.push({
            key: `${src.id}:${app.canonicalId}`,
            app,
            sourceName: srcName
          });
        }
      }
    }
    return results;
  }, [trimmedQuery, customSources, sourceCache]);

  const catalogMatches = useMemo(() => {
    if (!trimmedQuery) return [];
    const ordered =
      platform === 'android'
        ? [...androidApps, ...iosApps]
        : [...iosApps, ...androidApps];
    return ordered.filter((app) => {
      return (
        app.name.toLowerCase().includes(trimmedQuery) ||
        (app.author || '').toLowerCase().includes(trimmedQuery) ||
        app.summary.toLowerCase().includes(trimmedQuery) ||
        (app.bundleId || '').toLowerCase().includes(trimmedQuery)
      );
    });
  }, [trimmedQuery, platform, iosApps, androidApps]);

  const hasLocalResults =
    favoriteMatches.length > 0 || customSourceMatches.length > 0 || catalogMatches.length > 0;

  if (!open) return null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="全站聚合搜索"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeModal();
        }}
        className="fixed inset-0 z-[100] flex flex-col"
        style={{ backgroundColor: 'var(--polaris-bg)' }}
      >
        {/* 顶部液态玻璃搜索栏（仅固定头层使用 backdrop-filter，保证列表 120Hz 滚动） */}
        <div
          className="polaris-glass shrink-0 border-b px-4 pb-3"
          style={{
            borderColor: 'var(--polaris-glass-border)',
            paddingTop: 'calc(0.75rem + env(safe-area-inset-top))'
          }}
        >
          <div className="mx-auto w-full max-w-[480px] lg:max-w-[880px] flex items-center gap-2.5">
            <form
              className="relative flex-1 min-w-0"
              onSubmit={(e) => {
                e.preventDefault();
                void handleGitHubSearch();
              }}
            >
              <Search
                size={16}
                strokeWidth={2}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--polaris-muted)' }}
              />
              <input
                ref={inputRef}
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  setCatalogLimit(CATALOG_PAGE_SIZE);
                  if (!next.trim()) {
                    ghReqIdRef.current += 1;
                    setGhState(null);
                    setShowLowRelGh(false);
                  }
                }}
                placeholder="搜收藏、自定义源、精选库或 GitHub 仓库…"
                className="w-full h-10 pl-10 pr-9 rounded-2xl border text-[16px] lg:text-sm outline-none"
                style={{
                  backgroundColor: 'var(--polaris-card)',
                  borderColor: 'var(--polaris-border)',
                  color: 'var(--polaris-text)'
                }}
              />
              {query && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    ghReqIdRef.current += 1;
                    setQuery('');
                    setGhState(null);
                    setShowLowRelGh(false);
                    setCatalogLimit(CATALOG_PAGE_SIZE);
                    inputRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full inline-flex items-center justify-center polaris-btn-press"
                  style={{
                    backgroundColor: 'var(--polaris-pill)',
                    color: 'var(--polaris-muted)'
                  }}
                >
                  <X size={11} />
                </button>
              )}
            </form>

            <button
              type="button"
              onClick={closeModal}
              className="shrink-0 px-2 py-2 text-sm font-medium whitespace-nowrap polaris-btn-press"
              style={{ color: 'var(--polaris-text)' }}
            >
              取消
            </button>
          </div>
        </div>

        {/* 可滚动聚合结果区 */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))' }}
        >
          <div className="mx-auto w-full max-w-[480px] lg:max-w-[880px] space-y-5">
            {!trimmedQuery && !ghState && (
              <p
                className="text-center text-xs py-12"
                style={{ color: 'var(--polaris-muted)' }}
              >
                输入应用名、作者或关键词，一次检索收藏、自定义源与精选库
              </p>
            )}

            {trimmedQuery && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                  {catalogLoading && !hasLocalResults ? '正在加载精选库…' : '回车或点击右侧检索 GitHub 开源仓库'}
                </span>
                <button
                  type="button"
                  disabled={ghState?.loading}
                  onClick={() => void handleGitHubSearch()}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold polaris-btn-press disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--polaris-primary-bg)',
                    color: 'var(--polaris-primary-fg)'
                  }}
                >
                  <Search size={12} />
                  <span>{ghState?.loading ? '搜索中…' : '搜 GitHub'}</span>
                </button>
              </div>
            )}

            {/* 分组 1：收藏 */}
            {favoriteMatches.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5 text-xs">
                  <h2 className="font-semibold" style={{ color: 'var(--polaris-text)' }}>
                    收藏
                  </h2>
                  <span className="polaris-num" style={{ color: 'var(--polaris-muted)' }}>
                    {favoriteMatches.length} 项
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                  {favoriteMatches.map(({ fav, app, repoKey }) => (
                    <AppCard
                      key={`fav:${fav.canonicalId}`}
                      app={app}
                      prefs={prefs}
                      siteConfig={siteConfig}
                      favorites={favorites}
                      showCategoryBadge
                      showPlatformBadge
                      showDownloadedBanner
                      liveReleaseNotes={repoKey ? liveReleases[repoKey]?.releaseBody : undefined}
                      isPopping={popId === app.canonicalId}
                      onToggleFavorite={handleToggleFav}
                      onCopy={(text, msg) => void copyText(text, msg)}
                      onToast={setToastMsg}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 分组 2：已订自定义源 */}
            {customSourceMatches.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5 text-xs">
                  <h2 className="font-semibold" style={{ color: 'var(--polaris-text)' }}>
                    已订自定义源
                  </h2>
                  <span className="polaris-num" style={{ color: 'var(--polaris-muted)' }}>
                    {customSourceMatches.length} 项
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                  {customSourceMatches.map((entry) => (
                    <AppCard
                      key={`cs:${entry.key}`}
                      app={entry.app}
                      prefs={prefs}
                      siteConfig={siteConfig}
                      favorites={favorites}
                      sourceBadgeLabel={entry.sourceName}
                      showCategoryBadge
                      showPlatformBadge
                      isPopping={popId === entry.app.canonicalId}
                      onToggleFavorite={handleToggleFav}
                      onCopy={(text, msg) => void copyText(text, msg)}
                      onToast={setToastMsg}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 分组 3：精选库 */}
            {catalogMatches.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5 text-xs">
                  <h2 className="font-semibold" style={{ color: 'var(--polaris-text)' }}>
                    精选库
                  </h2>
                  <span className="polaris-num" style={{ color: 'var(--polaris-muted)' }}>
                    {catalogMatches.length} 项
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                  {catalogMatches.slice(0, catalogLimit).map((app) => (
                    <AppCard
                      key={`cat:${app.canonicalId}`}
                      app={app}
                      prefs={prefs}
                      siteConfig={siteConfig}
                      favorites={favorites}
                      showCategoryBadge
                      showPlatformBadge
                      isPopping={popId === app.canonicalId}
                      onToggleFavorite={handleToggleFav}
                      onCopy={(text, msg) => void copyText(text, msg)}
                      onToast={setToastMsg}
                    />
                  ))}
                </div>
                {catalogMatches.length > catalogLimit && (
                  <button
                    type="button"
                    onClick={() => setCatalogLimit((prev) => prev + CATALOG_PAGE_SIZE)}
                    className="w-full py-2 rounded-2xl border text-xs font-medium polaris-btn-press"
                    style={{
                      backgroundColor: 'var(--polaris-card)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-muted)'
                    }}
                  >
                    展开更多精选应用（已显示 {Math.min(catalogLimit, catalogMatches.length)} / {catalogMatches.length}）
                  </button>
                )}
              </section>
            )}

            {/* 分组 4：GitHub 公开仓库 */}
            {ghState && (
              <section className="space-y-2.5 overflow-x-hidden">
                <div className="flex items-center justify-between gap-2 px-0.5 text-xs min-w-0">
                  <h2 className="font-semibold truncate min-w-0" style={{ color: 'var(--polaris-text)' }}>
                    GitHub 公开仓库
                    {ghState.fromCache ? '（缓存）' : ''}
                  </h2>
                  <span className="shrink-0 polaris-num" style={{ color: 'var(--polaris-muted)' }}>
                    {ghState.loading ? '检索中…' : `${ghState.items.length} 项`}
                  </span>
                </div>

                {ghState.loading && (
                  <p className="text-xs px-0.5" style={{ color: 'var(--polaris-muted)' }}>
                    正在直连 GitHub 检索仓库并检查最新 Release 资产…
                  </p>
                )}

                {!ghState.loading && ghState.errorMsg && (
                  <div className="polaris-card border p-4 space-y-2 text-xs">
                    <p style={{ color: 'var(--polaris-muted)' }}>{ghState.errorMsg}</p>
                    {ghState.fallbackUrl && (
                      <a
                        href={ghState.fallbackUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium polaris-btn-press"
                        style={{
                          backgroundColor: 'var(--polaris-action-bg)',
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
                  <p className="text-xs px-0.5" style={{ color: 'var(--polaris-muted)' }}>
                    未在 GitHub 检索到相关开源仓库。
                  </p>
                )}

                {!ghState.loading && ghState.items.length > 0 && (() => {
                  const primaryHits = ghState.items.filter((i) => !i.isLowRelevance);
                  const lowRelHits = ghState.items.filter((i) => i.isLowRelevance);
                  const hasMixedGhPlatforms =
                    ghState.items.some((i) => i.hasIpa || i.assetKind === 'ipa') &&
                    ghState.items.some((i) => i.hasApk || i.assetKind === 'apk');
                  const renderHit = (hit: GitHubRepoHit) => {
                    const hitApp = githubHitToAppEntry(hit, platform);
                    return (
                      <AppCard
                        key={`gh:${hit.id}`}
                        app={hitApp}
                        prefs={prefs}
                        siteConfig={siteConfig}
                        favorites={favorites}
                        showCategoryBadge={false}
                        showPlatformBadge={hasMixedGhPlatforms || Boolean(hit.hasIpa && hit.hasApk)}
                        isPopping={popId === hitApp.canonicalId}
                        onExpandInspect={hit.inspected ? undefined : () => handleInspectGhHit(hit)}
                        onToggleFavorite={handleToggleFav}
                        onCopy={(text, msg) => void copyText(text, msg)}
                        onToast={setToastMsg}
                      />
                    );
                  };

                  return (
                    <div className="space-y-2.5 min-w-0">
                      {primaryHits.length === 0 ? (
                        <p className="text-xs px-0.5" style={{ color: 'var(--polaris-muted)' }}>
                          未找到直接匹配的移动端应用仓库，已折叠 {lowRelHits.length} 个工具类仓库。
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                          {primaryHits.map(renderHit)}
                        </div>
                      )}
                      {lowRelHits.length > 0 && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => setShowLowRelGh((prev) => !prev)}
                            className="w-full inline-flex items-center justify-center gap-1 py-1.5 rounded-xl border text-[11px] font-medium polaris-btn-press"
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
                              {lowRelHits.map(renderHit)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </section>
            )}

            {trimmedQuery && !catalogLoading && !hasLocalResults && !ghState && (
              <div
                className="polaris-card border p-6 text-center space-y-3 text-xs"
                style={{ color: 'var(--polaris-muted)' }}
              >
                <p className="font-medium" style={{ color: 'var(--polaris-text)' }}>
                  本地暂未找到匹配「{query.trim()}」的应用
                </p>
                <button
                  type="button"
                  onClick={() => void handleGitHubSearch()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold polaris-btn-press"
                  style={{
                    backgroundColor: 'var(--polaris-primary-bg)',
                    color: 'var(--polaris-primary-fg)'
                  }}
                >
                  <Search size={12} />
                  <span>在 GitHub 搜索「{query.trim()}」</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {toastMsg && (
          <div
            role="status"
            className="fixed bottom-[calc(2rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[120] polaris-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
            style={{
              borderColor: 'var(--polaris-gold-border)',
              color: 'var(--polaris-text)'
            }}
          >
            {toastMsg}
          </div>
        )}
      </div>
    </ModalPortal>
  );
}
