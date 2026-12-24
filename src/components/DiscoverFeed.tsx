import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Flame,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X
} from 'lucide-react';
import {
  fetchAndroidApps,
  fetchExtraFeedSource,
  fetchFeedLatest,
  fetchFeedSources,
  fetchIosApps
} from '@/lib/data';
import { dedupeCrossSourceItems } from '@/lib/feedDedupe';
import {
  STORAGE_CHANGE_EVENT,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  isAppFavorited,
  savePrefs,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import { sanitizeAvatarSrc, sanitizeSafeHref } from '@/lib/url';
import type {
  AppEntry,
  FavoriteRecord,
  FeedItem,
  FeedSourceCatalogItem,
  UserPrefs
} from '@/types/contract';

const PAGE_SIZE = 25;

function SourceAvatar({
  src,
  name,
  size = 16
}: {
  src?: string;
  name: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const safe = sanitizeAvatarSrc(src);
  if (safe && !failed) {
    return (
      <img
        src={safe}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="rounded-full object-cover shrink-0 border"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderColor: 'var(--nw-border)',
          backgroundColor: '#ffffff'
        }}
      />
    );
  }
  return (
    <span
      className="rounded-full shrink-0 inline-flex items-center justify-center font-semibold border leading-none"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        fontSize: `${Math.max(9, Math.round(size * 0.56))}px`,
        backgroundColor: 'var(--nw-surface)',
        borderColor: 'var(--nw-border)',
        color: 'var(--nw-muted)'
      }}
    >
      {(name || '源').slice(0, 1)}
    </span>
  );
}

function getSourceId(item: FeedItem): string {
  return item.sourceId || item.sources?.[0]?.id || 'unknown';
}

function interleaveBySource(items: FeedItem[], maxConsecutive = 1): FeedItem[] {
  const buckets = new Map<string, FeedItem[]>();
  for (const item of items) {
    const sid = getSourceId(item);
    if (!buckets.has(sid)) buckets.set(sid, []);
    buckets.get(sid)!.push(item);
  }
  const result: FeedItem[] = [];
  let lastSid = '';
  let streak = 0;

  while (result.length < items.length) {
    let pickSid = '';
    let bestTime = -1;
    for (const [sid, queue] of buckets.entries()) {
      if (queue.length === 0) continue;
      if (sid === lastSid && streak >= maxConsecutive) continue;
      const headTime = Date.parse(queue[0].publishedAt || '') || 0;
      if (!pickSid || headTime > bestTime) {
        bestTime = headTime;
        pickSid = sid;
      }
    }
    if (!pickSid) {
      for (const [sid, queue] of buckets.entries()) {
        if (queue.length > 0) {
          pickSid = sid;
          break;
        }
      }
    }
    if (!pickSid) break;
    const chosen = buckets.get(pickSid)!.shift()!;
    result.push(chosen);
    if (pickSid === lastSid) streak += 1;
    else {
      lastSid = pickSid;
      streak = 1;
    }
  }
  return result;
}

function formatHeatMetric(item: FeedItem): string {
  const raw = (item.heatLabel || '').trim();
  if (raw) {
    const isAllZero = /\d/.test(raw) && !/[1-9]/.test(raw);
    const isDuplicateRank = /^(?:推荐|热榜)\s*#\d+$/.test(raw);
    if (!isAllZero && !isDuplicateRank) return raw;
  }
  if (typeof item.views === 'number' && item.views > 0) {
    if (item.views >= 1000) return `${(item.views / 1000).toFixed(1).replace(/\.0$/, '')}K`;
    return String(item.views);
  }
  return '';
}

function getRankColor(rank: number): string {
  if (rank === 1) return 'var(--nw-gold)';
  if (rank === 2) return '#f59e0b';
  if (rank === 3) return '#d97706';
  return 'var(--nw-muted)';
}

function formatShortTime(iso: string): string {
  const rel = formatRelativeTime(iso);
  return rel || '';
}

const APP_NAME_NOISE = new Set([
  'app',
  'apps',
  'ios',
  'android',
  'mac',
  'macos',
  'windows',
  'linux',
  'open',
  'free',
  'plus',
  'lite',
  'pro',
  'mini',
  'home',
  'tool',
  'tools',
  'client',
  'player',
  'reader',
  'music',
  'video',
  'live',
  'news',
  'chat',
  'code',
  'mail',
  'file',
  'files',
  'sync',
  'cloud',
  'proxy',
  'vpn',
  'browser',
  'notes',
  'test'
]);

function extractGitHubOwnerRepo(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    if (u.hostname.toLowerCase() !== 'github.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return `${parts[0]}/${parts[1]}`.toLowerCase();
  } catch {
    return null;
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchCatalogApp(
  item: FeedItem,
  catalogApps: AppEntry[],
  repoIndex: Map<string, AppEntry>,
  idIndex: Map<string, AppEntry>
): AppEntry | null {
  const target = (item.targetId || item.appId || '').trim();
  if (target) {
    const byId = idIndex.get(target) || idIndex.get(`ios:${target}`) || idIndex.get(`android:${target}`);
    if (byId) return byId;
  }

  const linkRepo = extractGitHubOwnerRepo(item.sources?.[0]?.url);
  if (linkRepo) {
    const byRepo = repoIndex.get(linkRepo);
    if (byRepo) return byRepo;
  }

  const hay = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
  if (!hay.trim()) return null;

  for (const app of catalogApps) {
    const name = (app.name || '').trim();
    const lower = name.toLowerCase();
    if (lower.length < 4 || APP_NAME_NOISE.has(lower)) continue;
    if (/^[a-z0-9._-]+$/i.test(lower)) {
      const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(lower)}(?![a-z0-9])`, 'i');
      if (re.test(hay)) return app;
    } else if (hay.includes(lower)) {
      return app;
    }
  }
  return null;
}

export default function DiscoverFeed() {
  const [hydrated, setHydrated] = useState(false);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [catalog, setCatalog] = useState<FeedSourceCatalogItem[]>([]);
  const [feedUpdatedAt, setFeedUpdatedAt] = useState<string>('');
  const [defaultItems, setDefaultItems] = useState<FeedItem[]>([]);
  const [extraItemsMap, setExtraItemsMap] = useState<Record<string, FeedItem[]>>({});
  const [loadingExtras, setLoadingExtras] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showSourceSheet, setShowSourceSheet] = useState(false);
  const [catalogApps, setCatalogApps] = useState<AppEntry[]>([]);
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const tabBarRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const fetchedExtrasRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => {
      setToastMsg(null);
    }, 2200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const syncPrefs = useCallback(() => {
    setPrefs(getPrefs());
    setFavorites(getFavorites());
    setHydrated(true);
  }, []);

  useEffect(() => {
    syncPrefs();
    const onChange = () => {
      setPrefs(getPrefs());
      setFavorites(getFavorites());
    };
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncPrefs]);

  // Background non-blocking load of app catalog for direct jump & one-tap favorite
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchIosApps(false).catch(() => null),
      fetchAndroidApps(false).catch(() => null)
    ]).then(([iosRes, androidRes]) => {
      if (!active) return;
      const merged = [...(iosRes?.items || []), ...(androidRes?.items || [])];
      if (merged.length > 0) setCatalogApps(merged);
    });
    return () => {
      active = false;
    };
  }, []);

  const { appIdIndex, appRepoIndex } = useMemo(() => {
    const idMap = new Map<string, AppEntry>();
    const repoMap = new Map<string, AppEntry>();
    for (const app of catalogApps) {
      idMap.set(app.canonicalId, app);
      const r1 = extractGitHubOwnerRepo(app.repoUrl);
      if (r1 && !repoMap.has(r1)) repoMap.set(r1, app);
      const r2 = extractGitHubOwnerRepo(app.channels?.[0]?.releaseUrl || app.channels?.[0]?.url);
      if (r2 && !repoMap.has(r2)) repoMap.set(r2, app);
    }
    return { appIdIndex: idMap, appRepoIndex: repoMap };
  }, [catalogApps]);

  const handleToggleItemFav = useCallback(
    (e: React.MouseEvent, item: FeedItem, matchedApp: AppEntry | null, srcName: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (matchedApp) {
        const added = toggleFavorite({
          type: 'app',
          id: matchedApp.canonicalId,
          canonicalId: matchedApp.canonicalId,
          snapshot: {
            title: matchedApp.name,
            summary: matchedApp.summary,
            category: matchedApp.category,
            url: matchedApp.channels?.[0]?.url || matchedApp.repoUrl
          }
        });
        showToast(added ? `已收藏应用：${matchedApp.name}` : `已取消收藏：${matchedApp.name}`);
        return;
      }
      const added = toggleFavorite({
        type: 'feed',
        id: item.id,
        canonicalId: `feed:${item.id}`,
        snapshot: {
          title: item.title,
          summary: (item.summary || item.detail || '').slice(0, 140),
          category: item.category,
          url: item.sources?.[0]?.url,
          sourceName: srcName,
          publishedAt: item.publishedAt,
          feedId: item.id
        }
      });
      showToast(added ? '已收藏这条动态' : '已取消收藏');
    },
    [showToast]
  );

  const loadExtraSource = useCallback(
    async (sourceId: string, bypassCache = false) => {
      if (!bypassCache && fetchedExtrasRef.current.has(sourceId)) return;
      fetchedExtrasRef.current.add(sourceId);
      setLoadingExtras((prev) => ({ ...prev, [sourceId]: true }));
      try {
        const res = await fetchExtraFeedSource(sourceId, bypassCache);
        setExtraItemsMap((prev) => ({ ...prev, [sourceId]: res.items }));
      } catch {
        fetchedExtrasRef.current.delete(sourceId);
      } finally {
        setLoadingExtras((prev) => ({ ...prev, [sourceId]: false }));
      }
    },
    []
  );

  const loadBaseData = useCallback(
    async (bypassCache = false) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [sourcesRes, latestRes] = await Promise.all([
          fetchFeedSources(bypassCache),
          fetchFeedLatest(bypassCache)
        ]);
        setCatalog(sourcesRes.items);
        setFeedUpdatedAt(latestRes.updatedAt || sourcesRes.updatedAt || '');
        setDefaultItems(latestRes.items.filter((it) => it.category === 'news'));

        if (bypassCache) {
          const currPrefs = getPrefs();
          const enabledIds = currPrefs.enabledFeedSources;
          const activeOptionals = sourcesRes.items.filter(
            (s) => s.group === 'optional' && enabledIds?.includes(s.id)
          );
          if (activeOptionals.length > 0) {
            await Promise.all(activeOptionals.map((s) => loadExtraSource(s.id, true)));
          }
          showToast('已刷新最新热榜');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载热榜失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadExtraSource, showToast]
  );

  useEffect(() => {
    void loadBaseData(false);
  }, [loadBaseData]);

  const { pullDistance, readyToRefresh } = usePullToRefresh({
    tab: 'discover',
    onRefresh: () => loadBaseData(true),
    disabled: refreshing || showSourceSheet
  });

  const defaultSources = useMemo(
    () => catalog.filter((s) => s.group === 'default'),
    [catalog]
  );
  const optionalSources = useMemo(
    () => catalog.filter((s) => s.group === 'optional'),
    [catalog]
  );
  const optionalTechSources = useMemo(
    () => optionalSources.filter((s) => s.kind !== 'telegram'),
    [optionalSources]
  );
  const optionalTgSources = useMemo(
    () => optionalSources.filter((s) => s.kind === 'telegram'),
    [optionalSources]
  );

  const enabledSourceIds = useMemo(() => {
    if (!hydrated || catalog.length === 0) {
      return new Set(defaultSources.map((s) => s.id));
    }
    if (Array.isArray(prefs.enabledFeedSources) && prefs.enabledFeedSources.length > 0) {
      const validIds = new Set(catalog.map((s) => s.id));
      const matched = prefs.enabledFeedSources.filter((id) => validIds.has(id));
      if (matched.length > 0) return new Set(matched);
    }
    return new Set(defaultSources.map((s) => s.id));
  }, [hydrated, catalog, defaultSources, prefs.enabledFeedSources]);

  const enabledSources = useMemo(
    () => catalog.filter((s) => enabledSourceIds.has(s.id)),
    [catalog, enabledSourceIds]
  );

  const enabledOptionalCount = useMemo(
    () => optionalSources.filter((s) => enabledSourceIds.has(s.id)).length,
    [optionalSources, enabledSourceIds]
  );

  // Lazy-fetch enabled optional shards
  useEffect(() => {
    if (!hydrated || catalog.length === 0) return;
    for (const src of optionalSources) {
      if (enabledSourceIds.has(src.id) && !extraItemsMap[src.id] && !fetchedExtrasRef.current.has(src.id)) {
        void loadExtraSource(src.id, false);
      }
    }
  }, [hydrated, catalog, optionalSources, enabledSourceIds, extraItemsMap, loadExtraSource]);

  // Keep activeTab valid if user disables the currently viewed source
  useEffect(() => {
    if (activeTab !== 'all' && catalog.length > 0 && !enabledSourceIds.has(activeTab)) {
      setActiveTab('all');
    }
  }, [activeTab, catalog, enabledSourceIds]);

  const catalogById = useMemo(() => {
    const map = new Map<string, FeedSourceCatalogItem>();
    for (const s of catalog) map.set(s.id, s);
    return map;
  }, [catalog]);

  const tabOrder = useMemo(
    () => ['all', ...enabledSources.map((s) => s.id)],
    [enabledSources]
  );
  const swipeHandlers = useSwipeTabs(tabOrder, activeTab, setActiveTab);

  useEffect(() => {
    const activeEl = tabBarRef.current?.querySelector<HTMLElement>('[data-active-pill="true"]');
    activeEl?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeTab]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeTab]);

  const orderedItems = useMemo(() => {
    const allEnabledItems: FeedItem[] = [];
    for (const it of defaultItems) {
      if (enabledSourceIds.has(getSourceId(it))) {
        allEnabledItems.push(it);
      }
    }
    for (const src of optionalSources) {
      if (enabledSourceIds.has(src.id) && extraItemsMap[src.id]) {
        for (const it of extraItemsMap[src.id]) {
          allEnabledItems.push(it);
        }
      }
    }

    if (allEnabledItems.length === 0 && defaultItems.length > 0) {
      allEnabledItems.push(...defaultItems);
    }

    if (activeTab === 'all') {
      // 综合：纯最新时间倒序 + 跨源标题相似度去重 + 单源轮转打散
      const byTime = [...allEnabledItems].sort((a, b) =>
        String(b.publishedAt).localeCompare(String(a.publishedAt))
      );
      const deduped = dedupeCrossSourceItems(byTime, 0.62);
      return interleaveBySource(deduped, 1);
    }

    const filtered = allEnabledItems.filter((it) => getSourceId(it) === activeTab);
    return [...filtered].sort((a, b) => {
      const tDiff = String(b.publishedAt).localeCompare(String(a.publishedAt));
      if (tDiff !== 0) return tDiff;
      return (a.rank || 999) - (b.rank || 999);
    });
  }, [defaultItems, optionalSources, extraItemsMap, enabledSourceIds, activeTab]);

  const displayedItems = useMemo(
    () => orderedItems.slice(0, visibleCount),
    [orderedItems, visibleCount]
  );
  const hasMore = visibleCount < orderedItems.length;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || error || !hasMore) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => prev + PAGE_SIZE);
        }
      },
      { rootMargin: '220px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [loading, error, hasMore]);

  const handleToggleSource = (src: FeedSourceCatalogItem) => {
    const next = new Set(enabledSourceIds);
    if (next.has(src.id)) {
      if (next.size <= 1) {
        showToast('至少保留 1 个开启的来源');
        return;
      }
      next.delete(src.id);
    } else {
      next.add(src.id);
      if (src.group === 'optional') {
        void loadExtraSource(src.id, false);
      }
    }
    const orderedIds = catalog.map((s) => s.id).filter((id) => next.has(id));
    savePrefs({ enabledFeedSources: orderedIds });
  };

  const handleResetSources = () => {
    savePrefs({ enabledFeedSources: undefined });
    setActiveTab('all');
    showToast('已恢复默认 4 个软件精选源');
  };

  const isLoadingActiveTab = activeTab !== 'all' && Boolean(loadingExtras[activeTab]);

  return (
    <div className="space-y-2.5" {...swipeHandlers}>
      {(pullDistance > 0 || refreshing) && (
        <div
          className="flex items-center justify-center gap-1.5 text-[11px] overflow-hidden transition-[height] duration-150"
          style={{
            height: `${refreshing ? 34 : pullDistance}px`,
            color: readyToRefresh || refreshing ? 'var(--nw-gold)' : 'var(--nw-muted)'
          }}
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          <span>
            {refreshing
              ? '正在刷新...'
              : readyToRefresh
                ? '松手立即刷新'
                : '继续下拉刷新'}
          </span>
        </div>
      )}

      {/* 顶部吸顶来源胶囊栏（带图标）+ 单源排序 + 管理来源 */}
      <div
        className="nw-glass sticky top-[env(safe-area-inset-top)] z-20 -mx-4 px-4 py-2 border-b flex items-center gap-2"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        <div
          ref={tabBarRef}
          className="flex-1 flex items-center gap-1.5 overflow-x-auto nw-scroll-hide"
        >
          <button
            type="button"
            data-active-pill={activeTab === 'all' ? 'true' : undefined}
            onClick={() => setActiveTab('all')}
            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs transition-all active:scale-95"
            style={
              activeTab === 'all'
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
            <Flame size={12} />
            <span>综合</span>
          </button>

          {enabledSources.map((src) => {
            const selected = activeTab === src.id;
            return (
              <button
                key={src.id}
                type="button"
                data-active-pill={selected ? 'true' : undefined}
                onClick={() => setActiveTab(src.id)}
                className="shrink-0 inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full text-xs transition-all active:scale-95"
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
                <SourceAvatar src={src.avatarUrl} name={src.shortName} size={16} />
                <span>{src.shortName}</span>
              </button>
            );
          })}
        </div>

        <div className="shrink-0 flex items-center gap-1">
          <button
            type="button"
            aria-label="管理订阅来源"
            onClick={() => setShowSourceSheet(true)}
            className="relative p-1.5 rounded-full border transition-colors"
            style={{
              backgroundColor:
                enabledOptionalCount > 0 ? 'var(--nw-gold-soft)' : 'var(--nw-surface)',
              borderColor:
                enabledOptionalCount > 0 ? 'var(--nw-gold-border)' : 'var(--nw-border)',
              color: enabledOptionalCount > 0 ? 'var(--nw-gold)' : 'var(--nw-text)'
            }}
          >
            <SlidersHorizontal size={13} />
            {enabledOptionalCount > 0 && (
              <span
                className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full text-[9px] font-bold flex items-center justify-center nw-num"
                style={{
                  backgroundColor: 'var(--nw-gold)',
                  color: 'var(--nw-gold-fg)'
                }}
              >
                +{enabledOptionalCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 更新时间轻量状态条 */}
      {!loading && !error && feedUpdatedAt && (
        <div
          className="px-1 flex items-center justify-between text-[11px] nw-num"
          style={{ color: 'var(--nw-muted)' }}
        >
          <span>更新于 {formatRelativeTime(feedUpdatedAt)} · 每小时自动同步</span>
          <span>已开 {enabledSources.length} 源</span>
        </div>
      )}

      {/* 加载骨架屏 */}
      {(loading || isLoadingActiveTab) && (
        <div
          className="nw-card border overflow-hidden divide-y"
          style={{ borderColor: 'var(--nw-border)' }}
          aria-label="加载中"
        >
          {[1, 2, 3, 4, 5, 6, 7].map((idx) => (
            <div key={idx} className="px-3.5 py-3 flex items-center gap-3 animate-pulse">
              <div className="w-5 h-4 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-4/5 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
                <div className="h-2.5 w-1/3 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
              </div>
              <div className="w-10 h-3 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
            </div>
          ))}
        </div>
      )}

      {/* 错误状态 */}
      {!loading && error && (
        <div className="nw-card border p-6 text-center space-y-3">
          <p className="text-sm font-medium">热榜加载失败</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            {error}
          </p>
          <button
            type="button"
            onClick={() => void loadBaseData(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-medium"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            <RotateCcw size={13} />
            <span>重新加载</span>
          </button>
        </div>
      )}

      {/* 空状态 */}
      {!loading && !isLoadingActiveTab && !error && orderedItems.length === 0 && (
        <div className="nw-card border p-6 text-center space-y-2">
          <p className="text-sm font-medium">该来源暂时没有新内容</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            可下拉页面或点击底栏「发现」图标刷新重试，也可点右上角管理开启的来源。
          </p>
        </div>
      )}

      {/* rebang 风格紧凑热榜列表：序号 + 标题 + 热度 */}
      {!loading && !isLoadingActiveTab && !error && orderedItems.length > 0 && (
        <div
          className="nw-card border overflow-hidden divide-y"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          {displayedItems.map((item, idx) => {
            const displayRank = activeTab === 'all' ? idx + 1 : item.rank || idx + 1;
            const sid = getSourceId(item);
            const srcMeta = catalogById.get(sid);
            const srcName = srcMeta?.shortName || item.sources?.[0]?.name || '来源';
            const srcAvatar = item.sourceAvatar || srcMeta?.avatarUrl;
            const safeLink = sanitizeSafeHref(item.sources?.[0]?.url);
            const isTelegram = item.sourceType === 'telegram';
            const isExpanded = Boolean(expandedIds[item.id]);
            const heatText = formatHeatMetric(item);
            const relTime = formatShortTime(item.publishedAt);
            const fullBody = (item.detail || item.summary || '').trim();
            const matchedApp =
              catalogApps.length > 0
                ? matchCatalogApp(item, catalogApps, appRepoIndex, appIdIndex)
                : null;
            const isItemFav = matchedApp
              ? isAppFavorited(favorites, {
                  canonicalId: matchedApp.canonicalId,
                  name: matchedApp.name,
                  url: matchedApp.channels?.[0]?.url
                })
              : favorites.some((f) => f.canonicalId === `feed:${item.id}` || (f.type === 'feed' && f.id === item.id));

            const actionChips = (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {matchedApp && (
                  <a
                    href={`/apps?app=${encodeURIComponent(matchedApp.canonicalId)}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-medium"
                    style={{
                      backgroundColor: 'var(--nw-gold-soft)',
                      borderColor: 'var(--nw-gold-border)',
                      color: 'var(--nw-gold)'
                    }}
                  >
                    <span className="truncate max-w-[140px]">直达 {matchedApp.name}</span>
                  </a>
                )}
                <button
                  type="button"
                  aria-label={isItemFav ? '取消收藏' : '一键收藏'}
                  onClick={(e) => handleToggleItemFav(e, item, matchedApp, srcName)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-medium transition-colors"
                  style={
                    isItemFav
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
                  <Bookmark size={10} fill={isItemFav ? 'currentColor' : 'none'} />
                  <span>{isItemFav ? '已收藏' : '收藏'}</span>
                </button>
              </div>
            );

            if (isTelegram) {
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={(e) => {
                    if ((e.target as HTMLElement | null)?.closest('a, button')) return;
                    if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                      return;
                    }
                    setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                    }
                  }}
                  className="px-3.5 py-2.5 flex items-start gap-2.5 cursor-pointer transition-colors hover:bg-[var(--nw-surface)]"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  <span
                    className="w-5 shrink-0 text-center font-bold text-sm leading-5 nw-num"
                    style={{ color: getRankColor(displayRank) }}
                  >
                    {displayRank}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <h2
                      className={`text-[13.5px] font-medium leading-snug ${
                        isExpanded ? '' : 'line-clamp-2'
                      }`}
                      style={{ color: 'var(--nw-text)' }}
                    >
                      {item.title}
                    </h2>

                    {fullBody && (
                      <div className="nw-collapse" data-open={isExpanded ? 'true' : 'false'}>
                        <div className="nw-collapse-inner">
                          <p
                            className="text-xs leading-relaxed whitespace-pre-line pt-0.5"
                            style={{ color: 'var(--nw-muted)' }}
                          >
                            {fullBody}
                          </p>
                        </div>
                      </div>
                    )}

                    <div
                      className="flex items-center gap-1.5 text-[11px] nw-num min-w-0"
                      style={{ color: 'var(--nw-muted)' }}
                    >
                      {activeTab === 'all' &&
                        (safeLink?.external ? (
                          <>
                            <a
                              href={safeLink.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`前往 ${srcName} 原帖`}
                              className="inline-flex items-center gap-1 min-w-0 hover:underline underline-offset-2"
                              style={{ color: 'var(--nw-muted)' }}
                            >
                              <SourceAvatar src={srcAvatar} name={srcName} size={13} />
                              <span className="truncate">{srcName}</span>
                              <ExternalLink size={10} className="shrink-0 opacity-75" />
                            </a>
                            <span>·</span>
                          </>
                        ) : (
                          <>
                            <SourceAvatar src={srcAvatar} name={srcName} size={13} />
                            <span className="truncate">{srcName}</span>
                            <span>·</span>
                          </>
                        ))}
                      <span className="shrink-0">{relTime}</span>
                      {activeTab !== 'all' && safeLink?.external && (
                        <>
                          <span>·</span>
                          <a
                            href={safeLink.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 inline-flex items-center gap-0.5 hover:underline underline-offset-2"
                            style={{ color: 'var(--nw-muted)' }}
                          >
                            <span>原帖</span>
                            <ExternalLink size={10} />
                          </a>
                        </>
                      )}
                    </div>
                    {actionChips}
                  </div>

                  <span
                    className="shrink-0 pt-0.5 text-[11px] font-medium nw-num text-right"
                    style={{ color: 'var(--nw-muted)' }}
                  >
                    {heatText || relTime}
                  </span>
                </div>
              );
            }

            const authorHint =
              !isTelegram && item.summary?.startsWith('作者 ') ? item.summary : '';

            const rowContent = (
              <>
                <span
                  className="w-5 shrink-0 text-center font-bold text-sm leading-5 nw-num"
                  style={{ color: getRankColor(displayRank) }}
                >
                  {displayRank}
                </span>

                <div className="min-w-0 flex-1 space-y-1">
                  <h2
                    className="text-[13.5px] font-medium leading-snug line-clamp-2"
                    style={{ color: 'var(--nw-text)' }}
                  >
                    {item.title}
                  </h2>

                  {(activeTab === 'all' || heatText || authorHint) && (
                    <div
                      className="flex items-center gap-1.5 text-[11px] nw-num min-w-0"
                      style={{ color: 'var(--nw-muted)' }}
                    >
                      {activeTab === 'all' && (
                        <>
                          <SourceAvatar src={srcAvatar} name={srcName} size={13} />
                          <span className="truncate">{srcName}</span>
                        </>
                      )}
                      {authorHint && (
                        <>
                          {activeTab === 'all' && <span>·</span>}
                          <span className="truncate">{authorHint}</span>
                        </>
                      )}
                      {heatText && relTime && (
                        <>
                          {(activeTab === 'all' || authorHint) && <span>·</span>}
                          <span className="shrink-0">{relTime}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <span
                  className="shrink-0 pt-0.5 text-[11px] font-medium nw-num text-right"
                  style={{ color: 'var(--nw-muted)' }}
                >
                  {heatText || relTime}
                </span>
              </>
            );

            return (
              <div
                key={item.id}
                className="px-3.5 py-2.5 space-y-1.5 transition-colors hover:bg-[var(--nw-surface)]"
                style={{ borderColor: 'var(--nw-border)' }}
              >
                {safeLink?.external ? (
                  <a
                    href={safeLink.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-0 flex items-start gap-2.5"
                  >
                    {rowContent}
                  </a>
                ) : (
                  <div className="flex-1 min-w-0 flex items-start gap-2.5">{rowContent}</div>
                )}
                <div className="pl-[30px]">{actionChips}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* 加载更多触发器 */}
      {!loading && !isLoadingActiveTab && !error && orderedItems.length > 0 && (
        <div ref={loadMoreRef} className="pt-0.5">
          {hasMore ? (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              className="w-full py-2.5 rounded-2xl border text-xs font-medium"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
            >
              加载更多（已展示 {displayedItems.length} / {orderedItems.length} 条）
            </button>
          ) : (
            <p className="text-center text-[11px] py-2" style={{ color: 'var(--nw-muted)' }}>
              已展示全部 {orderedItems.length} 条内容
            </p>
          )}
        </div>
      )}

      {/* 管理来源底部抽屉 */}
      {showSourceSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSourceSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="管理发现页来源"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[82vh] rounded-t-3xl sm:rounded-3xl border flex flex-col overflow-hidden"
            style={{
              backgroundColor: 'var(--nw-card)',
              borderColor: 'var(--nw-border)'
            }}
          >
            <div
              className="px-4 py-3.5 border-b flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <div>
                <h2 className="text-sm font-semibold">管理发现页来源</h2>
                <p className="text-[11px]" style={{ color: 'var(--nw-muted)' }}>
                  默认开启 4 个免代理软件精选源，可按需开启更多中文科技榜或 TG 频道
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setShowSourceSheet(false)}
                className="p-1.5 rounded-full"
                style={{ backgroundColor: 'var(--nw-pill)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold" style={{ color: 'var(--nw-muted)' }}>
                  默认软件精选（{defaultSources.length} 个）
                </div>
                <div
                  className="rounded-2xl border overflow-hidden divide-y"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  {defaultSources.map((src) => {
                    const checked = enabledSourceIds.has(src.id);
                    return (
                      <button
                        key={src.id}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() => handleToggleSource(src)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)'
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SourceAvatar src={src.avatarUrl} name={src.name} size={24} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <span className="truncate">{src.name}</span>
                              <span className="font-normal nw-num" style={{ color: 'var(--nw-muted)' }}>
                                {src.itemCount}
                              </span>
                            </div>
                            <p className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
                              {src.summary}
                            </p>
                          </div>
                        </div>
                        <span
                          className="shrink-0 w-10 h-6 rounded-full p-0.5 transition-colors flex items-center"
                          style={{
                            backgroundColor: checked ? 'var(--nw-gold)' : 'var(--nw-pill)',
                            justifyContent: checked ? 'flex-end' : 'flex-start'
                          }}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold" style={{ color: 'var(--nw-muted)' }}>
                  更多中文科技热榜（可选 · {optionalTechSources.length} 个）
                </div>
                <div
                  className="rounded-2xl border overflow-hidden divide-y"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  {optionalTechSources.map((src) => {
                    const checked = enabledSourceIds.has(src.id);
                    return (
                      <button
                        key={src.id}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() => handleToggleSource(src)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)'
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SourceAvatar src={src.avatarUrl} name={src.name} size={24} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <span className="truncate">{src.name}</span>
                              <span className="font-normal nw-num" style={{ color: 'var(--nw-muted)' }}>
                                {src.itemCount}
                              </span>
                            </div>
                            <p className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
                              {src.summary}
                            </p>
                          </div>
                        </div>
                        <span
                          className="shrink-0 w-10 h-6 rounded-full p-0.5 transition-colors flex items-center"
                          style={{
                            backgroundColor: checked ? 'var(--nw-gold)' : 'var(--nw-pill)',
                            justifyContent: checked ? 'flex-end' : 'flex-start'
                          }}
                        >
                          <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {optionalTgSources.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold" style={{ color: 'var(--nw-muted)' }}>
                    Telegram 频道（可选 · {optionalTgSources.length} 个，原帖需代理）
                  </div>
                  <div
                    className="rounded-2xl border overflow-hidden divide-y"
                    style={{ borderColor: 'var(--nw-border)' }}
                  >
                    {optionalTgSources.map((src) => {
                      const checked = enabledSourceIds.has(src.id);
                      return (
                        <button
                          key={src.id}
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          onClick={() => handleToggleSource(src)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left"
                          style={{
                            backgroundColor: 'var(--nw-surface)',
                            borderColor: 'var(--nw-border)'
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SourceAvatar src={src.avatarUrl} name={src.name} size={24} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-semibold">
                                <span className="truncate">{src.name}</span>
                                <span className="font-normal nw-num" style={{ color: 'var(--nw-muted)' }}>
                                  {src.itemCount}
                                </span>
                              </div>
                              <p className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
                                {src.summary}
                              </p>
                            </div>
                          </div>
                          <span
                            className="shrink-0 w-10 h-6 rounded-full p-0.5 transition-colors flex items-center"
                            style={{
                              backgroundColor: checked ? 'var(--nw-gold)' : 'var(--nw-pill)',
                              justifyContent: checked ? 'flex-end' : 'flex-start'
                            }}
                          >
                            <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div
              className="px-4 py-3 border-t flex items-center justify-between gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <button
                type="button"
                onClick={handleResetSources}
                className="px-3 py-2 rounded-xl border text-xs font-medium"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                恢复默认
              </button>
              <button
                type="button"
                onClick={() => setShowSourceSheet(false)}
                className="px-5 py-2 rounded-xl text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--nw-gold)',
                  color: 'var(--nw-gold-fg)'
                }}
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 轻提示 */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full border text-xs font-medium shadow-lg nw-glass whitespace-nowrap"
          style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-text)' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
