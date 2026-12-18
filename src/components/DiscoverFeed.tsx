import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';
import { fetchFeedArchive, fetchFeedLatest } from '@/lib/data';
import { STORAGE_CHANGE_EVENT, getDefaultPrefs, getFavorites, getPrefs } from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import { sanitizeAvatarSrc, sanitizeHttpsUrl, sanitizeSafeHref } from '@/lib/url';
import type {
  FavoriteRecord,
  FeedCategory,
  FeedItem,
  UserPrefs
} from '@/types/contract';

const FEED_PAGE_SIZE = 20;

const FILTER_TABS: Array<{ id: FeedCategory; label: string }> = [
  { id: 'news', label: '科技新闻' },
  { id: 'app', label: '应用动态' },
  { id: 'docker', label: 'Docker 动态' }
];

const NEWS_SOURCE_ORDER = [
  '在花科技圈',
  '小声逼逼',
  '小众软件推荐',
  '吾爱破解今日热榜',
  'V2EX 技术社区'
];

type SortMode = 'time' | 'heat';

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatCompactCount(num?: number): string | null {
  if (typeof num !== 'number' || num <= 0) return null;
  if (num >= 100000000) return `${(num / 100000000).toFixed(1)}亿`;
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  return num.toLocaleString();
}

function formatBodySummary(raw?: string, title?: string): string {
  let clean = String(raw || '')
    .replace(/^.+?（(?:iOS|安卓开源)）(?:同步新版本[^：:]*|保持活跃维护)[：:]\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanTitle = String(title || '').replace(/[。！？!?…:：]+$/g, '').trim();
  if (clean && cleanTitle && cleanTitle.length >= 4 && clean.startsWith(cleanTitle)) {
    const stripped = clean
      .slice(cleanTitle.length)
      .replace(/^[。！？!?:：，,;；\s…\-—]+/, '')
      .trim();
    if (stripped.length >= 16) clean = stripped;
  }
  if (!clean) return '';
  return clean.length > 120 ? `${clean.slice(0, 118)}…` : clean;
}

function formatFullBody(raw?: string, title?: string): string {
  let clean = String(raw || '')
    .replace(/^.+?（(?:iOS|安卓开源)）(?:同步新版本[^：:]*|保持活跃维护)[：:]\s*/u, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const cleanTitle = String(title || '').replace(/[。！？!?…:：]+$/g, '').trim();
  if (clean && cleanTitle && cleanTitle.length >= 4 && clean.startsWith(cleanTitle)) {
    const stripped = clean
      .slice(cleanTitle.length)
      .replace(/^[。！？!?:：，,;；\s…\-—]+/, '')
      .trim();
    if (stripped.length >= 16) clean = stripped;
  }
  return clean;
}

function buildFollowLookup(favs: FavoriteRecord[]): Map<string, { downloaded: boolean }> {
  const map = new Map<string, { downloaded: boolean }>();
  for (const f of favs) {
    const downloaded = Boolean(f.downloadedVersion?.trim());
    const keys = [f.canonicalId, f.id, f.snapshot.targetId].filter(
      (k): k is string => Boolean(k && typeof k === 'string')
    );
    for (const k of keys) {
      const prev = map.get(k);
      if (!prev || (!prev.downloaded && downloaded)) {
        map.set(k, { downloaded });
      }
      const stripped = k.replace(/^(ios|android|docker):/, '');
      if (stripped !== k) {
        const prevStripped = map.get(stripped);
        if (!prevStripped || (!prevStripped.downloaded && downloaded)) {
          map.set(stripped, { downloaded });
        }
      }
    }
  }
  return map;
}

function getItemFollowState(
  item: FeedItem,
  followLookup: Map<string, { downloaded: boolean }>
): { downloaded: boolean } | null {
  const candidates = [item.targetId, item.appId].filter(
    (k): k is string => Boolean(k && typeof k === 'string')
  );
  for (const c of candidates) {
    const hit = followLookup.get(c) || followLookup.get(c.replace(/^(ios|android|docker):/, ''));
    if (hit) return hit;
  }
  return null;
}

function getSourceBucketKey(item: FeedItem): string {
  const s = item.sources?.[0];
  if (item.category === 'news') {
    return s?.id || s?.name || item.id;
  }
  return s?.name || s?.id || item.id;
}

function spreadSameSource(sorted: FeedItem[], maxConsecutive = 2): FeedItem[] {
  const remaining = [...sorted];
  const result: FeedItem[] = [];
  let lastKey = '';
  let streak = 0;

  while (remaining.length > 0) {
    let pickIdx = 0;
    if (streak >= maxConsecutive) {
      const altIdx = remaining.findIndex((x) => getSourceBucketKey(x) !== lastKey);
      if (altIdx !== -1) pickIdx = altIdx;
    }
    const [picked] = remaining.splice(pickIdx, 1);
    const key = getSourceBucketKey(picked);
    if (key === lastKey) {
      streak += 1;
    } else {
      lastKey = key;
      streak = 1;
    }
    result.push(picked);
  }
  return result;
}

export default function DiscoverFeed() {
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [feedUpdatedAt, setFeedUpdatedAt] = useState<string>('');
  const [archives, setArchives] = useState<string[]>([]);
  const [loadedArchives, setLoadedArchives] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<FeedCategory>('news');
  const [selectedNewsSource, setSelectedNewsSource] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('time');
  const [visibleCount, setVisibleCount] = useState<number>(FEED_PAGE_SIZE);
  const prevItemIdsRef = useRef<Set<string>>(new Set());
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const categoryBarRef = useRef<HTMLDivElement | null>(null);
  const [hiddenImages, setHiddenImages] = useState<Record<string, boolean>>({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const swipeHandlers = useSwipeTabs(
    FILTER_TABS.map((t) => t.id),
    selectedCategory,
    setSelectedCategory
  );

  useEffect(() => {
    const activeEl = categoryBarRef.current?.querySelector<HTMLElement>('[data-active-pill="true"]');
    activeEl?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [selectedCategory]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const syncLocalState = useCallback(() => {
    setPrefs(getPrefs());
    setFavorites(getFavorites());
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

  const loadFeed = useCallback(
    async (bypassCache = false) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const data = await fetchFeedLatest(bypassCache);
        const prevIds = prevItemIdsRef.current;
        const addedCount =
          bypassCache && prevIds.size > 0
            ? data.items.filter((x) => !prevIds.has(x.id)).length
            : 0;

        setItems(data.items);
        prevItemIdsRef.current = new Set(data.items.map((x) => x.id));
        setFeedUpdatedAt(data.updatedAt || new Date().toISOString());
        setArchives(data.archives);
        setLoadedArchives([]);
        setVisibleCount(FEED_PAGE_SIZE);

        if (bypassCache) {
          const msg =
            addedCount > 0 ? `已刷新，新增 ${addedCount} 条动态` : '已是最新，暂无新增动态';
          showToast(msg);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载信息流失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  const activePlatform: 'ios' | 'android' =
    prefs.platform === 'android' ? 'android' : 'ios';

  const followLookup = useMemo(() => buildFollowLookup(favorites), [favorites]);

  const newsSourceOptions = useMemo(() => {
    const names = new Set<string>();
    for (const item of items) {
      if (item.category !== 'news') continue;
      const srcName = item.sources?.[0]?.name?.trim();
      if (srcName) names.add(srcName);
    }
    return [...names].sort((a, b) => {
      const ia = NEWS_SOURCE_ORDER.indexOf(a);
      const ib = NEWS_SOURCE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [items]);

  useEffect(() => {
    if (selectedNewsSource !== 'all' && newsSourceOptions.length > 0 && !newsSourceOptions.includes(selectedNewsSource)) {
      setSelectedNewsSource('all');
    }
  }, [selectedNewsSource, newsSourceOptions]);

  const orderedItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (item.category !== selectedCategory) return false;
      if (selectedCategory === 'news' && selectedNewsSource !== 'all') {
        return (item.sources?.[0]?.name?.trim() || '') === selectedNewsSource;
      }
      if (selectedCategory === 'app') {
        return (item.platform || 'ios') === activePlatform;
      }
      return true;
    });

    const getHeatScore = (item: FeedItem): number => {
      if (item.category === 'docker') {
        const stars = item.stars ?? 0;
        const pulls = item.pulls ?? 0;
        return (
          item.popularityScore ??
          Math.round(stars + (pulls > 0 ? Math.log10(pulls + 1) * 500 : 0))
        );
      }
      if (item.category === 'app') {
        return item.stars ?? item.popularityScore ?? 0;
      }
      return item.popularityScore ?? 0;
    };

    const compareBase = (a: FeedItem, b: FeedItem): number => {
      if (sortMode === 'heat') {
        const heatDiff = getHeatScore(b) - getHeatScore(a);
        if (heatDiff !== 0) return heatDiff;
        return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
      }
      const timeDiff = String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
      if (timeDiff !== 0) return timeDiff;
      return getHeatScore(b) - getHeatScore(a);
    };

    if (selectedCategory === 'app' || selectedCategory === 'docker') {
      const followed: FeedItem[] = [];
      const others: FeedItem[] = [];
      for (const it of filtered) {
        if (getItemFollowState(it, followLookup)) followed.push(it);
        else others.push(it);
      }
      followed.sort((a, b) => {
        const fa = getItemFollowState(a, followLookup);
        const fb = getItemFollowState(b, followLookup);
        const dlDiff = Number(Boolean(fb?.downloaded)) - Number(Boolean(fa?.downloaded));
        if (dlDiff !== 0) return dlDiff;
        return compareBase(a, b);
      });
      others.sort(compareBase);
      return [...spreadSameSource(followed, 2), ...spreadSameSource(others, 2)];
    }

    const sorted = [...filtered].sort(compareBase);
    return spreadSameSource(sorted, 2);
  }, [items, selectedCategory, selectedNewsSource, activePlatform, sortMode, followLookup]);

  const nextArchiveMonth = useMemo(() => {
    return archives.find((m) => !loadedArchives.includes(m));
  }, [archives, loadedArchives]);

  const handleLoadArchive = useCallback(async () => {
    if (!nextArchiveMonth || loadingArchive) return;
    setLoadingArchive(true);
    try {
      const res = await fetchFeedArchive(nextArchiveMonth);
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const extra = res.items.filter((x) => !seen.has(x.id));
        for (const x of extra) prevItemIdsRef.current.add(x.id);
        return [...prev, ...extra];
      });
      setLoadedArchives((prev) => [...prev, nextArchiveMonth]);
      setVisibleCount((prev) => prev + FEED_PAGE_SIZE);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载归档失败');
    } finally {
      setLoadingArchive(false);
    }
  }, [nextArchiveMonth, loadingArchive, showToast]);

  useEffect(() => {
    setVisibleCount(FEED_PAGE_SIZE);
  }, [selectedCategory, selectedNewsSource, activePlatform, sortMode]);

  const displayedItems = useMemo(
    () => orderedItems.slice(0, visibleCount),
    [orderedItems, visibleCount]
  );
  const hasMoreLocal = visibleCount < orderedItems.length;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || error) return;
    if (!hasMoreLocal && !nextArchiveMonth) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (visibleCount < orderedItems.length) {
          setVisibleCount((prev) => prev + FEED_PAGE_SIZE);
        } else if (nextArchiveMonth && !loadingArchive) {
          void handleLoadArchive();
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    loading,
    error,
    hasMoreLocal,
    nextArchiveMonth,
    visibleCount,
    orderedItems.length,
    loadingArchive,
    handleLoadArchive
  ]);

  const getTargetHref = (item: FeedItem): { href: string; label: string } | null => {
    const tid = item.targetId || item.appId;
    if (tid?.startsWith('docker:')) {
      return { href: `/selfhost?project=${encodeURIComponent(tid)}`, label: '去私服部署' };
    }
    if (tid && (tid.startsWith('ios:') || tid.startsWith('android:') || item.category === 'app')) {
      return { href: `/apps?app=${encodeURIComponent(tid)}`, label: '获取' };
    }
    if (item.guideSlug) {
      return { href: `/guides/${item.guideSlug}`, label: '看关联教程' };
    }
    return null;
  };

  return (
    <div className="space-y-3.5" {...swipeHandlers}>
      {/* 吸顶三分类筛选栏 + 单按钮排序切换 + 科技新闻二级来源筛选 */}
      <div
        className="nw-glass sticky top-0 z-20 -mx-4 px-4 py-2.5 border-b space-y-2"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div ref={categoryBarRef} className="flex-1 flex items-center gap-2 overflow-x-auto nw-scroll-hide">
            {FILTER_TABS.map((opt) => {
              const selected = opt.id === selectedCategory;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-active-pill={selected ? 'true' : undefined}
                  onClick={() => setSelectedCategory(opt.id)}
                  className="shrink-0 px-3.5 py-1.5 rounded-full text-xs transition-all active:scale-95"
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
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="切换排序方式"
            onClick={() => setSortMode((s) => (s === 'time' ? 'heat' : 'time'))}
            className="shrink-0 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            {sortMode === 'time' ? '按时间' : '按热度'}
          </button>
        </div>

        {selectedCategory === 'news' && newsSourceOptions.length > 0 && (
          <div
            className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide"
            aria-label="科技新闻来源筛选"
          >
            {(
              [{ id: 'all', label: '全部来源' }, ...newsSourceOptions.map((n) => ({ id: n, label: n }))]
            ).map((srcOpt) => {
              const active = selectedNewsSource === srcOpt.id;
              return (
                <button
                  key={srcOpt.id}
                  type="button"
                  onClick={() => setSelectedNewsSource(srcOpt.id)}
                  className="shrink-0 px-2.5 py-1 rounded-full border text-[11px] transition-colors"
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
                  {srcOpt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 加载骨架屏 */}
      {loading && (
        <div className="space-y-2.5" aria-label="加载中">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="nw-card border p-4 space-y-2.5 animate-pulse"
            >
              <div className="h-4 w-1/3 rounded-full" style={{ backgroundColor: 'var(--nw-surface)' }} />
              <div className="h-4 w-4/5 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
              <div className="h-3 w-full rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
            </div>
          ))}
        </div>
      )}

      {/* 错误状态 */}
      {!loading && error && (
        <div className="nw-card border p-5 text-center space-y-3">
          <p className="text-sm font-medium">信息流暂时加载失败</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            {error}
          </p>
          <button
            type="button"
            onClick={() => void loadFeed(false)}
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
      {!loading && !error && orderedItems.length === 0 && (
        <div className="nw-card border p-6 text-center space-y-2">
          <p className="text-sm font-medium">该分类下暂时没有新动态</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            当前展示 {activePlatform === 'android' ? '安卓' : 'iOS'} 平台动态，可在「我的」切换平台或点上方刷新。
          </p>
        </div>
      )}

      {/* 卡片列表：无收藏/置顶、无展开弹层，直接展示约 40 字更新总结 */}
      {!loading && !error && orderedItems.length > 0 && (
        <div className="space-y-2.5">
          {displayedItems.map((item) => {
            const primarySource = item.sources[0];
            const safeSourceLink = sanitizeSafeHref(primarySource?.url);
            const safeImg = sanitizeHttpsUrl(item.imageUrl);
            const showImg = Boolean(safeImg && !hiddenImages[item.id]);
            const safeAvatar = sanitizeAvatarSrc(item.sourceAvatar || item.channelAvatar);
            const avatarKey = `avatar-${item.id}`;
            const showAvatar = Boolean(safeAvatar && !hiddenImages[avatarKey]);
            const targetLink = getTargetHref(item);
            const isExpanded = Boolean(expandedIds[item.id]);
            const bodySummary = formatBodySummary(item.summary || item.updateSummary, item.title);
            const fullBody =
              item.category === 'news' || item.category === 'app'
                ? formatFullBody(item.detail || item.summary || item.updateSummary, item.title)
                : bodySummary;
            const versionPoints =
              item.category === 'app' || item.category === 'docker'
                ? (item.keyPoints || []).filter(Boolean).slice(0, 3)
                : [];
            const canExpand =
              item.category === 'news'
                ? fullBody.length > 0 &&
                  (fullBody.length > bodySummary.length ||
                    bodySummary.endsWith('…') ||
                    bodySummary.length >= 90)
                : item.category === 'app' &&
                  Boolean(
                    (fullBody && fullBody.length > bodySummary.length) ||
                      versionPoints.length > 0 ||
                      item.background
                  );
            const followState =
              item.category === 'app' || item.category === 'docker'
                ? getItemFollowState(item, followLookup)
                : null;
            const heatBadge =
              item.heatLabel ||
              (item.category === 'app' && formatCompactCount(item.stars)
                ? `${formatCompactCount(item.stars)} 星`
                : item.category === 'docker' && formatCompactCount(item.pulls)
                  ? `${formatCompactCount(item.pulls)} 拉取`
                  : item.category === 'docker' && formatCompactCount(item.stars)
                    ? `${formatCompactCount(item.stars)} 星`
                    : '');

            return (
              <article
                key={item.id}
                aria-expanded={canExpand ? isExpanded : undefined}
                onClick={(e) => {
                  if (!canExpand) return;
                  if ((e.target as HTMLElement | null)?.closest('a, button, input, textarea, select')) {
                    return;
                  }
                  if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                    return;
                  }
                  setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                }}
                className={`nw-card border p-4 flex flex-col gap-2.5 ${
                  canExpand ? 'cursor-pointer' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {followState && (
                      <span
                        className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                        style={{
                          backgroundColor: 'var(--nw-gold-soft)',
                          borderColor: 'var(--nw-gold-border)',
                          color: 'var(--nw-gold)'
                        }}
                      >
                        {followState.downloaded ? '已下载' : '已收藏'}
                      </span>
                    )}

                    {showAvatar ? (
                      <img
                        src={safeAvatar}
                        alt={primarySource?.name || '来源头像'}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setHiddenImages((prev) => ({ ...prev, [avatarKey]: true }))
                        }
                        className="w-5 h-5 rounded-full object-cover shrink-0 border"
                        style={{
                          borderColor: 'var(--nw-border)',
                          backgroundColor: '#ffffff'
                        }}
                      />
                    ) : (
                      <span
                        className="w-5 h-5 rounded-full shrink-0 inline-flex items-center justify-center text-xs font-semibold border"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-muted)'
                        }}
                      >
                        {(primarySource?.name || '源').slice(0, 1)}
                      </span>
                    )}

                    <span className="text-xs truncate" style={{ color: 'var(--nw-muted)' }}>
                      {primarySource?.name || '外部来源'}
                    </span>
                  </div>

                  {heatBadge && (
                    <span
                      className="shrink-0 px-2 py-0.5 rounded-full border text-[11px] font-medium nw-num"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-muted)'
                      }}
                    >
                      {heatBadge}
                    </span>
                  )}
                </div>

                {showImg && (
                  <div
                    className="overflow-hidden rounded-xl border"
                    style={{ borderColor: 'var(--nw-border)' }}
                  >
                    <img
                      src={safeImg}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => setHiddenImages((prev) => ({ ...prev, [item.id]: true }))}
                      className="w-full h-36 object-cover"
                    />
                  </div>
                )}

                <div className="space-y-2 flex-1">
                  <h2 className="text-sm font-semibold leading-snug line-clamp-2">{item.title}</h2>
                  {(isExpanded ? fullBody : bodySummary) && (
                    <p
                      className={
                        isExpanded
                          ? 'text-xs leading-relaxed whitespace-pre-line'
                          : 'text-xs leading-relaxed line-clamp-4 min-h-[3.25rem]'
                      }
                      style={{ color: 'var(--nw-muted)' }}
                    >
                      {isExpanded ? fullBody : bodySummary}
                    </p>
                  )}
                  {versionPoints.length > 0 && (
                    <ul
                      className="rounded-xl border px-3 py-2 space-y-1 text-xs"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-muted)'
                      }}
                    >
                      {versionPoints.map((kp, idx) => (
                        <li key={idx} className="flex items-start gap-1.5 leading-snug">
                          <span
                            className="mt-1.5 w-1 h-1 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--nw-gold)' }}
                          />
                          <span className={isExpanded ? 'leading-relaxed' : 'line-clamp-1'}>{kp}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {item.category === 'app' && isExpanded && item.background && (
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                      {item.background}
                    </p>
                  )}
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-1 text-xs"
                  style={{ color: 'var(--nw-muted)' }}
                >
                  <span className="truncate nw-num">
                    {formatRelativeTime(item.publishedAt)} · {formatShortDate(item.publishedAt)}
                  </span>

                  <div className="flex items-center gap-3 shrink-0">
                    {targetLink && (
                      <a
                        href={targetLink.href}
                        className="inline-flex items-center gap-0.5 font-medium hover:underline underline-offset-4"
                        style={{ color: 'var(--nw-text)' }}
                      >
                        <span>{targetLink.label}</span>
                        <ChevronRight size={13} />
                      </a>
                    )}
                    {safeSourceLink && safeSourceLink.external && (
                      <a
                        href={safeSourceLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 hover:underline underline-offset-4"
                        style={{ color: targetLink ? 'var(--nw-muted)' : 'var(--nw-text)' }}
                      >
                        <span>原帖</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          <div ref={loadMoreRef} className="pt-1">
            {hasMoreLocal ? (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + FEED_PAGE_SIZE)}
                className="w-full py-2.5 rounded-2xl border text-xs font-medium"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                加载更多动态（已展示 {displayedItems.length} / {orderedItems.length} 条）
              </button>
            ) : nextArchiveMonth ? (
              <button
                type="button"
                onClick={() => void handleLoadArchive()}
                disabled={loadingArchive}
                className="w-full py-2.5 rounded-2xl border text-xs font-medium disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                {loadingArchive ? '正在加载归档...' : `下拉或点击加载更早归档（${nextArchiveMonth}）`}
              </button>
            ) : (
              <p className="text-center py-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
                已展示全部 {orderedItems.length} 条动态
              </p>
            )}
          </div>
        </div>
      )}

      {/* 右下角圆形悬浮刷新按钮 */}
      <button
        type="button"
        onClick={() => void loadFeed(true)}
        disabled={refreshing}
        aria-label="刷新信息流"
        title={feedUpdatedAt ? `更新于 ${formatRelativeTime(feedUpdatedAt)} · 点击刷新` : '刷新信息流'}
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
