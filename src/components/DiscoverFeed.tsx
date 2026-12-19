import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';
import { fetchFeedArchive, fetchFeedLatest } from '@/lib/data';
import { STORAGE_CHANGE_EVENT, getDefaultPrefs, getFavorites, getPrefs } from '@/lib/storage';
import { formatDockerPulls, formatGitHubStars } from '@/lib/format';
import { formatRelativeTime } from '@/lib/time';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import { sanitizeAvatarSrc, sanitizeHttpsUrl, sanitizeSafeHref } from '@/lib/url';
import {
  APP_CATEGORY_META,
  type FavoriteRecord,
  type FeedCategory,
  type FeedItem,
  type UserPrefs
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

const CATEGORY_STYLE_BY_LABEL: Record<string, { bg: string; fg: string; border: string }> =
  Object.fromEntries(
    Object.values(APP_CATEGORY_META).map((m) => [m.label, { bg: m.bg, fg: m.fg, border: m.border }])
  );

function extractCardPills(item: FeedItem): {
  pills: Array<{
    label: string;
    mono?: boolean;
    style?: { bg: string; fg: string; border: string };
  }>;
  extraNotes: string[];
} {
  const pills: Array<{
    label: string;
    mono?: boolean;
    style?: { bg: string; fg: string; border: string };
  }> = [];
  const extraNotes: string[] = [];
  if (item.category !== 'app' && item.category !== 'docker') {
    return { pills, extraNotes };
  }

  for (const raw of item.keyPoints || []) {
    const kp = String(raw || '').trim();
    if (!kp) continue;
    if (/^(?:避坑提醒|避坑)[：:]/.test(kp)) {
      extraNotes.push(kp.replace(/^避坑提醒[：:]/, '避坑：'));
      continue;
    }
    const verMatch = kp.match(/^(?:最新版本|当前版本|版本与包体|版本)[：:]\s*(v?[\d.][\w.+-]*)/i);
    if (verMatch?.[1]) {
      const v = /^v/i.test(verMatch[1]) ? verMatch[1] : `v${verMatch[1]}`;
      pills.push({ label: `版本 ${v}` });
      continue;
    }
    const catMatch = kp.match(/^(?:软件分类|分类)[：:]\s*(.+)/);
    if (catMatch?.[1]) {
      const catName = catMatch[1].trim();
      pills.push({ label: catName, style: CATEGORY_STYLE_BY_LABEL[catName] });
      continue;
    }
    const sizeMatch = kp.match(/^(?:包体|体积)[：:\s]*([\d.]+\s*(?:KB|MB|GB))/i);
    if (sizeMatch?.[1]) {
      pills.push({ label: `体积 ${sizeMatch[1]}` });
      continue;
    }
    const imgMatch = kp.match(/^(?:镜像标识|镜像)[：:]\s*([^\s·]+)/);
    if (imgMatch?.[1]) {
      pills.push({ label: imgMatch[1], mono: true });
    }
  }
  return { pills, extraNotes };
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
            const { pills: metaPills, extraNotes } = extractCardPills(item);
            const canExpand =
              (item.category === 'news' || item.category === 'app')
                ? fullBody.length > 0 &&
                  (fullBody.length > bodySummary.length ||
                    bodySummary.endsWith('…') ||
                    bodySummary.length >= 90)
                : extraNotes.length > 0;
            const followState =
              item.category === 'app' || item.category === 'docker'
                ? getItemFollowState(item, followLookup)
                : null;
            const ghStarsText = formatGitHubStars(item.stars);
            const dockerPullsText =
              item.category === 'docker' ? formatDockerPulls(item.pulls) : null;
            const newsHeatBadge = item.category === 'news' ? item.heatLabel || '' : '';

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

                    {safeSourceLink && safeSourceLink.external ? (
                      <a
                        href={safeSourceLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-w-0 hover:underline underline-offset-4"
                        style={{ color: 'var(--nw-muted)' }}
                        title={`前往来源：${primarySource?.name || '原帖'}`}
                      >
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
                        <span className="text-xs truncate">{primarySource?.name || '外部来源'}</span>
                        <ExternalLink size={11} className="shrink-0 opacity-70" />
                      </a>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 min-w-0">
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
                    )}
                  </div>

                  <div className="shrink-0 flex items-center gap-1">
                    {newsHeatBadge && (
                      <span
                        className="px-2 py-0.5 rounded-full border text-[11px] font-medium nw-num"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-muted)'
                        }}
                      >
                        {newsHeatBadge}
                      </span>
                    )}
                    {(item.category === 'app' || item.category === 'docker') && ghStarsText && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium nw-num"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-muted)'
                        }}
                        title={`GitHub 星标 ${ghStarsText}`}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.91c.58.11.79-.25.79-.55v-2.14c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.42.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                        </svg>
                        <span>{ghStarsText}</span>
                      </span>
                    )}
                    {item.category === 'docker' && dockerPullsText && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium nw-num"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-muted)'
                        }}
                        title={`Docker Hub 拉取 ${dockerPullsText}`}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="#2496ED" aria-hidden="true">
                          <path d="M13.98 11.08h2.12v2.09h-2.12v-2.09Zm-2.9 0h2.12v2.09h-2.12v-2.09Zm-2.91 0h2.12v2.09H8.17v-2.09Zm-2.9 0h2.12v2.09H5.27v-2.09Zm2.9-2.85h2.12v2.09H8.17V8.23Zm2.91 0h2.12v2.09h-2.12V8.23Zm2.9 0h2.12v2.09h-2.12V8.23Zm-2.9-2.86h2.12v2.09h-2.12V5.37Zm10.74 6.66c-.45-.3-1.48-.41-2.28-.26-.1-.76-.52-1.42-1.31-2.02l-.45-.3-.29.45c-.37.57-.49 1.38-.42 2.04.04.35.16.71.36 1.01-.34.19-.76.33-1.18.39H2.28l-.07.4c-.16.95-.03 1.91.36 2.8.56 1.24 1.49 2.13 2.74 2.68 1.42.62 3.16.86 5.01.86 1.65 0 3.31-.26 4.78-.89 1.22-.52 2.27-1.26 3.09-2.23.96-1.13 1.54-2.51 1.79-3.95l.19-.01c.71 0 1.43-.28 1.88-.93.26-.37.4-.8.45-1.22l-.1-.64-.58-.16Z" />
                        </svg>
                        <span>{dockerPullsText}</span>
                      </span>
                    )}
                  </div>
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
                  {metaPills.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {metaPills.map((pill, idx) => (
                        <span
                          key={idx}
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-medium nw-num truncate max-w-full ${
                            pill.mono ? 'font-mono' : ''
                          }`}
                          style={
                            pill.style
                              ? {
                                  backgroundColor: pill.style.bg,
                                  color: pill.style.fg,
                                  borderColor: pill.style.border
                                }
                              : {
                                  backgroundColor: 'var(--nw-surface)',
                                  borderColor: 'var(--nw-border)',
                                  color: 'var(--nw-muted)'
                                }
                          }
                        >
                          {pill.label}
                        </span>
                      ))}
                    </div>
                  )}
                  {isExpanded && extraNotes.length > 0 && (
                    <p
                      className="rounded-xl border px-3 py-2 text-xs leading-relaxed"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-muted)'
                      }}
                    >
                      {extraNotes.join('\n')}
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

                  {targetLink && (
                    <a
                      href={targetLink.href}
                      className="shrink-0 inline-flex items-center gap-0.5 font-medium hover:underline underline-offset-4"
                      style={{ color: 'var(--nw-text)' }}
                    >
                      <span>{targetLink.label}</span>
                      <ChevronRight size={13} />
                    </a>
                  )}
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
