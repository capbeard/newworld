import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Copy,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';
import {
  fetchAndroidApps,
  fetchDockerProjects,
  fetchFeedArchive,
  fetchFeedLatest,
  fetchIosApps,
  fetchSiteConfig
} from '@/lib/data';
import { applyMirrorUrl } from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  recordDownloadFavorite,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeAvatarSrc, sanitizeHttpsUrl, sanitizeSafeHref } from '@/lib/url';
import {
  FEED_CATEGORY_META,
  type AppEntry,
  type DockerProject,
  type FeedCategory,
  type FeedItem,
  type SiteConfig,
  type UserPrefs
} from '@/types/contract';

const FEED_PAGE_SIZE = 20;

const FILTER_TABS: Array<{ id: 'all' | FeedCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'news', label: '科技新闻' },
  { id: 'app', label: '应用动态' },
  { id: 'docker', label: 'Docker 动态' }
];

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

export default function DiscoverFeed() {
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [feedUpdatedAt, setFeedUpdatedAt] = useState<string>('');
  const [appsById, setAppsById] = useState<Record<string, AppEntry>>({});
  const [dockerById, setDockerById] = useState<Record<string, DockerProject>>({});
  const [archives, setArchives] = useState<string[]>([]);
  const [loadedArchives, setLoadedArchives] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<'all' | FeedCategory>('all');
  const [visibleCount, setVisibleCount] = useState<number>(FEED_PAGE_SIZE);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const prevItemIdsRef = useRef<Set<string>>(new Set());
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const loadedCatalogsRef = useRef<{ ios: boolean; android: boolean; docker: boolean }>({
    ios: false,
    android: false,
    docker: false
  });
  const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(() => new Set());
  const [popId, setPopId] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<FeedItem | null>(null);
  const [hiddenImages, setHiddenImages] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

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
    const keys = new Set<string>();
    for (const f of getFavorites()) {
      keys.add(f.canonicalId);
      keys.add(`${f.type}:${f.id}`);
    }
    setFavoriteKeys(keys);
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
        // 首屏仅请求 feed/latest.json 与 site.json，避免预拉取 ~305KB 应用与容器全量目录
        const [data, cfg] = await Promise.all([
          fetchFeedLatest(bypassCache),
          fetchSiteConfig()
        ]);
        const prevIds = prevItemIdsRef.current;
        const addedCount =
          bypassCache && prevIds.size > 0
            ? data.items.filter((x) => !prevIds.has(x.id)).length
            : 0;

        setSiteConfig(cfg);
        setItems(data.items);
        prevItemIdsRef.current = new Set(data.items.map((x) => x.id));
        setFeedUpdatedAt(data.updatedAt || new Date().toISOString());
        setArchives(data.archives);
        setLoadedArchives([]);
        setVisibleCount(FEED_PAGE_SIZE);

        if (bypassCache) {
          loadedCatalogsRef.current = { ios: false, android: false, docker: false };
          const msg =
            addedCount > 0 ? `已刷新，新增 ${addedCount} 条动态` : '已是最新，暂无新增动态';
          setRefreshNote(msg);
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

  // 点开含联动目标的详情抽屉时按需懒加载对应目录
  useEffect(() => {
    const tid = activeItem?.targetId || activeItem?.appId;
    if (!tid) return;
    if (tid.startsWith('docker:') && !loadedCatalogsRef.current.docker) {
      loadedCatalogsRef.current.docker = true;
      void fetchDockerProjects()
        .then((res) => {
          const next: Record<string, DockerProject> = {};
          for (const d of res.items) next[d.canonicalId] = d;
          setDockerById((prev) => ({ ...prev, ...next }));
        })
        .catch(() => {
          loadedCatalogsRef.current.docker = false;
        });
    } else if (tid.startsWith('ios:') && !loadedCatalogsRef.current.ios) {
      loadedCatalogsRef.current.ios = true;
      void fetchIosApps()
        .then((res) => {
          const next: Record<string, AppEntry> = {};
          for (const a of res.items) next[a.canonicalId] = a;
          setAppsById((prev) => ({ ...prev, ...next }));
        })
        .catch(() => {
          loadedCatalogsRef.current.ios = false;
        });
    } else if (tid.startsWith('android:') && !loadedCatalogsRef.current.android) {
      loadedCatalogsRef.current.android = true;
      void fetchAndroidApps()
        .then((res) => {
          const next: Record<string, AppEntry> = {};
          for (const a of res.items) next[a.canonicalId] = a;
          setAppsById((prev) => ({ ...prev, ...next }));
        })
        .catch(() => {
          loadedCatalogsRef.current.android = false;
        });
    }
  }, [activeItem]);

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  const activePlatform: 'ios' | 'android' =
    prefs.platform === 'android' ? 'android' : 'ios';

  const isFeedSaved = useCallback(
    (item: FeedItem): boolean => favoriteKeys.has(`feed:${item.id}`),
    [favoriteKeys]
  );

  const isItemFav = useCallback(
    (item: FeedItem): boolean => {
      if (isFeedSaved(item)) return true;
      const tid = item.targetId || item.appId;
      return Boolean(tid && favoriteKeys.has(tid));
    },
    [favoriteKeys, isFeedSaved]
  );

  const orderedItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (selectedCategory === 'all') {
        if (item.category === 'app') {
          return (item.platform || 'ios') === activePlatform;
        }
        return true;
      }
      if (item.category !== selectedCategory) return false;
      if (selectedCategory === 'app') {
        return (item.platform || 'ios') === activePlatform;
      }
      return true;
    });

    const getPopularity = (item: FeedItem): number => {
      const tid = item.targetId || item.appId || '';
      if (item.category === 'docker') {
        const d = tid ? dockerById[tid] : undefined;
        const stars = item.stars ?? d?.githubStars ?? 0;
        const pulls = item.pulls ?? d?.dockerPulls ?? 0;
        return (
          item.popularityScore ??
          Math.round(stars + (pulls > 0 ? Math.log10(pulls + 1) * 500 : 0))
        );
      }
      if (item.category === 'app') {
        const a = tid ? appsById[tid] : undefined;
        return item.stars ?? a?.stars ?? item.popularityScore ?? 0;
      }
      return item.popularityScore ?? 0;
    };

    const pinned: FeedItem[] = [];
    const regular: FeedItem[] = [];
    for (const item of filtered) {
      if (isItemFav(item)) pinned.push(item);
      else regular.push(item);
    }

    const compareGroup = (a: FeedItem, b: FeedItem) => {
      // 应用动态 / Docker 动态：关注置顶后按热门度（星标/拉取量）降序，其次发布时间降序
      if (selectedCategory === 'app' || selectedCategory === 'docker') {
        const popDiff = getPopularity(b) - getPopularity(a);
        if (popDiff !== 0) return popDiff;
        return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
      }
      // 全部 / 科技新闻：时间降序，时间相同时按热度降序
      const timeDiff = String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
      if (timeDiff !== 0) return timeDiff;
      return getPopularity(b) - getPopularity(a);
    };

    pinned.sort(compareGroup);
    regular.sort(compareGroup);

    return {
      pinnedCount: pinned.length,
      list: [...pinned, ...regular]
    };
  }, [items, selectedCategory, activePlatform, isItemFav, appsById, dockerById]);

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

  const handleToggleFav = (e: React.MouseEvent, item: FeedItem) => {
    e.stopPropagation();
    const tid = item.targetId || item.appId;
    const primaryUrl = sanitizeHttpsUrl(item.sources[0]?.url);

    const saved = toggleFavorite({
      type: 'feed',
      id: item.id,
      canonicalId: `feed:${item.id}`,
      snapshot: {
        title: item.title,
        summary: item.summary,
        category: item.category,
        url: primaryUrl,
        keyPoints: item.keyPoints,
        background: item.background || item.detail,
        sourceName: item.sources[0]?.name,
        publishedAt: item.publishedAt,
        feedId: item.id,
        ...(tid ? { targetId: tid } : {})
      }
    });
    setPopId(item.id);
    setTimeout(() => setPopId((prev) => (prev === item.id ? null : prev)), 260);
    showToast(saved ? '已加入「我的收藏 · 动态」并置顶' : '已取消收藏');
  };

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
  }, [selectedCategory, activePlatform]);

  const displayedItems = useMemo(
    () => orderedItems.list.slice(0, visibleCount),
    [orderedItems.list, visibleCount]
  );
  const hasMoreLocal = visibleCount < orderedItems.list.length;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || error) return;
    if (!hasMoreLocal && !nextArchiveMonth) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (visibleCount < orderedItems.list.length) {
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
    orderedItems.list.length,
    loadingArchive,
    handleLoadArchive
  ]);

  const getTargetHref = (item: FeedItem): { href: string; label: string } | null => {
    const tid = item.targetId || item.appId;
    if (tid?.startsWith('docker:')) {
      return { href: `/selfhost?project=${encodeURIComponent(tid)}`, label: '前往私服查看容器' };
    }
    if (tid && (tid.startsWith('ios:') || tid.startsWith('android:') || item.category === 'app')) {
      return { href: `/apps?app=${encodeURIComponent(tid)}`, label: '前往应用页获取' };
    }
    if (item.guideSlug) {
      return { href: `/guides/${item.guideSlug}`, label: '查看关联教程' };
    }
    return null;
  };

  const renderLinkedCard = (item: FeedItem) => {
    const tid = item.targetId || item.appId;
    if (!tid) return null;

    const linkedDocker = dockerById[tid];
    if (linkedDocker) {
      const isFav = favoriteKeys.has(linkedDocker.canonicalId);
      return (
        <div
          className="rounded-xl border p-3 space-y-2 text-xs"
          style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-gold-border)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold">联动容器 · {linkedDocker.name}</div>
              <p style={{ color: 'var(--nw-muted)' }}>{linkedDocker.summary}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const saved = toggleFavorite({
                  type: 'docker',
                  id: linkedDocker.canonicalId,
                  canonicalId: linkedDocker.canonicalId,
                  snapshot: {
                    title: linkedDocker.name,
                    summary: linkedDocker.summary,
                    category: linkedDocker.useCases[0] || 'ops',
                    url: sanitizeHttpsUrl(linkedDocker.githubRepo || linkedDocker.repoUrl)
                  }
                });
                showToast(saved ? '已收藏该容器' : '已取消收藏');
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium"
              style={
                isFav
                  ? {
                      backgroundColor: 'var(--nw-gold-soft)',
                      borderColor: 'var(--nw-gold-border)',
                      color: 'var(--nw-gold)'
                    }
                  : {
                      backgroundColor: 'var(--nw-card)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }
              }
            >
              <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
              <span>{isFav ? '已收藏' : '收藏'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                void copyText(
                  linkedDocker.aiPrompt,
                  `已复制 ${linkedDocker.name} AI 一句话部署词`
                )
              }
              className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              <Sparkles size={12} />
              <span>复制 AI 部署词</span>
            </button>
            {linkedDocker.compose ? (
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    linkedDocker.compose!,
                    `已复制 ${linkedDocker.name} Compose`
                  )
                }
                className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                <Copy size={12} />
                <span>复制 Compose</span>
              </button>
            ) : (
              <a
                href={`/selfhost?project=${encodeURIComponent(linkedDocker.canonicalId)}`}
                className="inline-flex items-center justify-center gap-1 py-2 rounded-xl font-semibold"
                style={{
                  backgroundColor: 'var(--nw-gold)',
                  color: 'var(--nw-gold-fg)'
                }}
              >
                <span>去私服查看</span>
              </a>
            )}
          </div>
        </div>
      );
    }

    const linkedApp = appsById[tid];
    if (linkedApp) {
      const ch = linkedApp.channels[0];
      const safeUrl = sanitizeHttpsUrl(ch?.url);
      const mirrorRes = safeUrl ? applyMirrorUrl(safeUrl, prefs, siteConfig) : null;
      const isFav = favoriteKeys.has(linkedApp.canonicalId);

      return (
        <div
          className="rounded-xl border p-3 space-y-2 text-xs"
          style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-gold-border)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold">
                联动应用 · {linkedApp.name}
                {linkedApp.latestVersion ? ` v${linkedApp.latestVersion}` : ''}
              </div>
              <p style={{ color: 'var(--nw-muted)' }}>{linkedApp.summary}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const saved = toggleFavorite({
                  type: 'app',
                  id: linkedApp.canonicalId,
                  canonicalId: linkedApp.canonicalId,
                  snapshot: {
                    title: linkedApp.name,
                    summary: linkedApp.summary,
                    category: linkedApp.category,
                    url: safeUrl
                  }
                });
                showToast(saved ? '已收藏该应用' : '已取消收藏');
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium"
              style={
                isFav
                  ? {
                      backgroundColor: 'var(--nw-gold-soft)',
                      borderColor: 'var(--nw-gold-border)',
                      color: 'var(--nw-gold)'
                    }
                  : {
                      backgroundColor: 'var(--nw-card)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }
              }
            >
              <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
              <span>{isFav ? '已收藏' : '收藏'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={`/apps?app=${encodeURIComponent(linkedApp.canonicalId)}`}
              className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              <span>去应用页查看</span>
            </a>
            {mirrorRes && (
              <a
                href={mirrorRes.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  recordDownloadFavorite({
                    type: 'app',
                    id: linkedApp.canonicalId,
                    canonicalId: linkedApp.canonicalId,
                    version: ch?.version || linkedApp.latestVersion,
                    snapshot: {
                      title: linkedApp.name,
                      summary: linkedApp.summary,
                      category: linkedApp.category,
                      url: safeUrl
                    }
                  });
                  showToast('已开始下载并自动收藏');
                }}
                className="inline-flex items-center justify-center gap-1 py-2 rounded-xl font-semibold"
                style={{
                  backgroundColor: 'var(--nw-gold)',
                  color: 'var(--nw-gold-fg)'
                }}
              >
                <span>{mirrorRes.mirrored ? '镜像获取' : '直接获取'}</span>
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="space-y-3">
      {/* 顶部分类筛选栏（三类 + 全部）+ 刷新 */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2 overflow-x-auto nw-scroll-hide py-0.5">
          {FILTER_TABS.map((opt) => {
            const selected = opt.id === selectedCategory;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedCategory(opt.id)}
                className="shrink-0 px-3.5 py-1.5 rounded-full text-xs transition-colors"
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
          onClick={() => void loadFeed(true)}
          disabled={refreshing}
          aria-label="刷新信息流"
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs transition-colors disabled:opacity-60"
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-muted)'
          }}
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          <span>刷新</span>
        </button>
      </div>

      {!loading && !error && (feedUpdatedAt || orderedItems.pinnedCount > 0 || refreshNote) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
          {feedUpdatedAt ? (
            <span>
              数据更新：{formatRelativeTime(feedUpdatedAt)}（{formatShortDate(feedUpdatedAt)}）
              {refreshNote ? ` · ${refreshNote}` : ''}
            </span>
          ) : (
            <span>{refreshNote || ''}</span>
          )}
          {orderedItems.pinnedCount > 0 && (
            <span>已优先置顶 {orderedItems.pinnedCount} 条收藏动态</span>
          )}
        </div>
      )}

      {/* 加载骨架屏 */}
      {loading && (
        <div className="space-y-2.5" aria-label="加载中">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border p-3.5 space-y-2.5 animate-pulse"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              <div className="flex items-center justify-between">
                <div className="h-5 w-24 rounded-full" style={{ backgroundColor: 'var(--nw-surface)' }} />
                <div className="h-6 w-6 rounded-lg" style={{ backgroundColor: 'var(--nw-surface)' }} />
              </div>
              <div className="h-4 w-4/5 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
              <div className="h-3 w-full rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
            </div>
          ))}
        </div>
      )}

      {/* 错误状态 */}
      {!loading && error && (
        <div
          className="rounded-2xl border p-5 text-center space-y-3"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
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
      {!loading && !error && orderedItems.list.length === 0 && (
        <div
          className="rounded-2xl border p-6 text-center space-y-2"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <p className="text-sm font-medium">该分类下暂时没有新动态</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            当前展示 {activePlatform === 'android' ? '安卓' : 'iOS'} 平台动态，可在「我的」切换平台或点右上角刷新。
          </p>
        </div>
      )}

      {/* 信息流卡片列表 */}
      {!loading && !error && orderedItems.list.length > 0 && (
        <div className="space-y-2.5">
          {displayedItems.map((item) => {
            const meta = FEED_CATEGORY_META[item.category] || FEED_CATEGORY_META.news;
            const feedSaved = isFeedSaved(item);
            const isPinned = isItemFav(item);
            const primarySource = item.sources[0];
            const safeSourceLink = sanitizeSafeHref(primarySource?.url);
            const extraSources = item.sources.length > 1 ? ` · +${item.sources.length - 1} 源` : '';
            const safeImg = sanitizeHttpsUrl(item.imageUrl);
            const showImg = Boolean(safeImg && !hiddenImages[item.id]);
            const safeAvatar = sanitizeAvatarSrc(item.sourceAvatar || item.channelAvatar);
            const avatarKey = `avatar-${item.id}`;
            const showAvatar = Boolean(safeAvatar && !hiddenImages[avatarKey]);

            return (
              <article
                key={item.id}
                onClick={() => setActiveItem(item)}
                className="rounded-2xl border p-3.5 space-y-2.5 cursor-pointer transition-colors"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: isPinned ? 'var(--nw-gold-border)' : 'var(--nw-border)'
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border"
                      style={{
                        backgroundColor: meta.bg,
                        color: meta.fg,
                        borderColor: meta.border
                      }}
                    >
                      {meta.label}
                    </span>

                    {isPinned && (
                      <span
                        className="shrink-0 px-1.5 py-0.5 rounded-full border text-xs"
                        style={{
                          backgroundColor: 'var(--nw-gold-soft)',
                          color: 'var(--nw-gold)',
                          borderColor: 'var(--nw-gold-border)'
                        }}
                      >
                        置顶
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

                    {safeSourceLink ? (
                      <a
                        href={safeSourceLink.href}
                        target={safeSourceLink.external ? '_blank' : undefined}
                        rel={safeSourceLink.external ? 'noopener noreferrer' : undefined}
                        onClick={(e) => e.stopPropagation()}
                        className="text-xs truncate hover:underline underline-offset-4"
                        style={{ color: 'var(--nw-muted)' }}
                      >
                        {primarySource?.name || '外部来源'}
                        {extraSources}
                      </a>
                    ) : (
                      <span className="text-xs truncate" style={{ color: 'var(--nw-muted)' }}>
                        {primarySource?.name || '外部来源'}
                        {extraSources}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={feedSaved ? '取消收藏' : '收藏'}
                    onClick={(e) => handleToggleFav(e, item)}
                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${
                      popId === item.id ? 'nw-pop' : ''
                    }`}
                    style={
                      feedSaved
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
                    <Bookmark size={12} fill={feedSaved ? 'currentColor' : 'none'} />
                    <span>{feedSaved ? '已收藏' : '收藏'}</span>
                  </button>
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

                <div className="space-y-1">
                  <h2 className="text-sm font-semibold leading-snug">{item.title}</h2>
                  <p
                    className="text-xs truncate"
                    style={{ color: 'var(--nw-muted)' }}
                    title={item.updateSummary || item.summary}
                  >
                    {item.updateSummary || item.summary}
                  </p>
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-1 text-xs"
                  style={{ color: 'var(--nw-muted)' }}
                >
                  <span className="truncate">
                    {formatRelativeTime(item.publishedAt)} · {formatShortDate(item.publishedAt)}
                    {item.category === 'app' && formatCompactCount(item.stars)
                      ? ` · ${formatCompactCount(item.stars)} 星`
                      : ''}
                    {item.category === 'docker' && formatCompactCount(item.pulls)
                      ? ` · ${formatCompactCount(item.pulls)} 拉取`
                      : item.category === 'docker' && formatCompactCount(item.stars)
                        ? ` · ${formatCompactCount(item.stars)} 星`
                        : ''}
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    {safeSourceLink && safeSourceLink.external && (
                      <a
                        href={safeSourceLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-0.5 hover:underline underline-offset-4"
                      >
                        <span>原帖</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                    <span className="inline-flex items-center gap-0.5" style={{ color: 'var(--nw-text)' }}>
                      <span>展开要点</span>
                      <ChevronRight size={13} />
                    </span>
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
                加载更多动态（已展示 {displayedItems.length} / {orderedItems.list.length} 条）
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
                已展示全部 {orderedItems.list.length} 条动态
              </p>
            )}
          </div>
        </div>
      )}

      {/* 扩展详情抽屉：AI 要点 + 背景 + 联动应用/容器卡 + 原帖外链 */}
      {activeItem && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setActiveItem(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activeItem.title}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[84dvh] rounded-t-2xl border-t p-4 overflow-y-auto space-y-3.5 shadow-2xl"
            style={{
              backgroundColor: 'var(--nw-sheet-bg)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div
              className="flex items-start justify-between gap-2 pb-2.5 border-b"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <h3 className="text-sm font-semibold leading-snug">{activeItem.title}</h3>
              <button
                type="button"
                aria-label="关闭详情"
                onClick={() => setActiveItem(null)}
                className="shrink-0 p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-full font-medium border"
                  style={{
                    backgroundColor: FEED_CATEGORY_META[activeItem.category].bg,
                    color: FEED_CATEGORY_META[activeItem.category].fg,
                    borderColor: FEED_CATEGORY_META[activeItem.category].border
                  }}
                >
                  {FEED_CATEGORY_META[activeItem.category].label}
                </span>
                <span style={{ color: 'var(--nw-muted)' }}>
                  {formatShortDate(activeItem.publishedAt)} · {formatRelativeTime(activeItem.publishedAt)}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => handleToggleFav(e, activeItem)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium shrink-0"
                style={
                  isFeedSaved(activeItem)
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
                <Bookmark size={12} fill={isFeedSaved(activeItem) ? 'currentColor' : 'none'} />
                <span>{isFeedSaved(activeItem) ? '已收藏' : '收藏'}</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed">{activeItem.summary}</p>

            {activeItem.keyPoints && activeItem.keyPoints.length > 0 && (
              <div
                className="p-3 rounded-xl border space-y-1.5 text-xs"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)'
                }}
              >
                <div className="font-semibold">核心要点</div>
                <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--nw-muted)' }}>
                  {activeItem.keyPoints.map((pt, i) => (
                    <li key={i} className="leading-relaxed">
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(activeItem.background || activeItem.detail) && (
              <div
                className="p-3 rounded-xl border space-y-1 text-xs leading-relaxed"
                style={{
                  backgroundColor: 'var(--nw-bg)',
                  borderColor: 'var(--nw-border)'
                }}
              >
                <div className="font-semibold">背景说明</div>
                <p style={{ color: 'var(--nw-muted)' }}>
                  {activeItem.background || activeItem.detail}
                </p>
              </div>
            )}

            {/* 关联应用 / 容器互动卡片与原帖出处 */}
            {(() => {
              const linkedNode = renderLinkedCard(activeItem);
              const fallbackTarget = linkedNode ? null : getTargetHref(activeItem);
              return (
                <>
                  {linkedNode}

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium">
                      原帖来源（{activeItem.sources.length} · 不展示原文全文）
                    </div>
                    <div className="divide-y" style={{ borderColor: 'var(--nw-border)' }}>
                      {activeItem.sources.map((src, idx) => {
                        const safeLink = sanitizeSafeHref(src.url);
                        const drawerAvatar = sanitizeAvatarSrc(
                          activeItem.sourceAvatar || activeItem.channelAvatar
                        );
                        const drawerAvatarKey = `avatar-${activeItem.id}`;
                        const showDrawerAvatar = Boolean(
                          idx === 0 && drawerAvatar && !hiddenImages[drawerAvatarKey]
                        );
                        return (
                          <div
                            key={`${src.name}-${idx}`}
                            className="flex items-center justify-between gap-2 py-2 text-xs"
                            style={{ borderColor: 'var(--nw-border)' }}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {showDrawerAvatar ? (
                                <img
                                  src={drawerAvatar}
                                  alt={src.name}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setHiddenImages((prev) => ({
                                      ...prev,
                                      [drawerAvatarKey]: true
                                    }))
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
                                  {src.name.slice(0, 1)}
                                </span>
                              )}
                              <span className="truncate">
                                {src.name}（{formatShortDate(activeItem.publishedAt)}）
                              </span>
                            </div>
                            {safeLink ? (
                              <a
                                href={safeLink.href}
                                target={safeLink.external ? '_blank' : undefined}
                                rel={safeLink.external ? 'noopener noreferrer' : undefined}
                                className="shrink-0 inline-flex items-center gap-1 underline underline-offset-4"
                                style={{ color: 'var(--nw-text)' }}
                              >
                                <span>{safeLink.external ? '前往原帖' : '查看详情'}</span>
                                {safeLink.external && <ExternalLink size={12} />}
                              </a>
                            ) : (
                              <span style={{ color: 'var(--nw-muted)' }}>
                                {src.url ? '链接格式受限' : '仅作来源标注（暂无原帖直链）'}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {activeItem.guideSlug && (
                    <a
                      href={`/guides/${activeItem.guideSlug}`}
                      className="block w-full py-2.5 rounded-xl text-center text-xs font-semibold border"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      查看关联实战教程
                    </a>
                  )}

                  {fallbackTarget && (
                    <a
                      href={fallbackTarget.href}
                      className="block w-full py-2.5 rounded-xl text-center text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--nw-gold)',
                        color: 'var(--nw-gold-fg)'
                      }}
                    >
                      {fallbackTarget.label}
                    </a>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full text-xs font-medium border shadow-lg whitespace-nowrap"
          style={{
            backgroundColor: 'var(--nw-surface)',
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
