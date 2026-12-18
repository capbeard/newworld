import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  X
} from 'lucide-react';
import { fetchFeedArchive, fetchFeedLatest } from '@/lib/data';
import {
  STORAGE_CHANGE_EVENT,
  getFavorites,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl, sanitizeSafeHref } from '@/lib/url';
import {
  FEED_CATEGORY_META,
  type FeedCategory,
  type FeedItem
} from '@/types/contract';

const FILTER_TABS: Array<{ id: 'all' | FeedCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'news', label: '科技新闻' },
  { id: 'app', label: '应用动态' },
  { id: 'docker', label: 'Docker 动态' }
];

export default function DiscoverFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [archives, setArchives] = useState<string[]>([]);
  const [loadedArchives, setLoadedArchives] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<'all' | FeedCategory>('all');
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

  const syncFavorites = useCallback(() => {
    const keys = new Set<string>();
    for (const f of getFavorites()) {
      keys.add(f.canonicalId);
      keys.add(`${f.type}:${f.id}`);
    }
    setFavoriteKeys(keys);
  }, []);

  useEffect(() => {
    syncFavorites();
    const onChange = () => syncFavorites();
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncFavorites]);

  const loadFeed = useCallback(
    async (bypassCache = false) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const data = await fetchFeedLatest(bypassCache);
        setItems(data.items);
        setArchives(data.archives);
        setLoadedArchives([]);
        if (bypassCache) {
          showToast('已刷新最新信息流');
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

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (selectedCategory === 'all') return true;
      return item.category === selectedCategory;
    });
  }, [items, selectedCategory]);

  const isItemFav = (item: FeedItem): boolean => {
    if (item.targetId && favoriteKeys.has(item.targetId)) return true;
    return favoriteKeys.has(`feed:${item.id}`);
  };

  const handleToggleFav = (e: React.MouseEvent, item: FeedItem) => {
    e.stopPropagation();
    const primaryUrl = sanitizeHttpsUrl(item.sources[0]?.url);
    const favType =
      item.targetId?.startsWith('docker:')
        ? 'docker'
        : item.targetId?.startsWith('ios:') || item.targetId?.startsWith('android:')
          ? 'app'
          : 'feed';

    const saved = toggleFavorite({
      type: favType,
      id: item.targetId || item.id,
      canonicalId: item.targetId || `feed:${item.id}`,
      snapshot: {
        title: item.title,
        summary: item.summary,
        category: item.category,
        url: primaryUrl
      }
    });
    setPopId(item.id);
    setTimeout(() => setPopId((prev) => (prev === item.id ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹（含离线快照）' : '已取消收藏');
  };

  const nextArchiveMonth = useMemo(() => {
    return archives.find((m) => !loadedArchives.includes(m));
  }, [archives, loadedArchives]);

  const handleLoadArchive = async () => {
    if (!nextArchiveMonth || loadingArchive) return;
    setLoadingArchive(true);
    try {
      const res = await fetchFeedArchive(nextArchiveMonth);
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const extra = res.items.filter((x) => !seen.has(x.id));
        return [...prev, ...extra];
      });
      setLoadedArchives((prev) => [...prev, nextArchiveMonth]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载归档失败');
    } finally {
      setLoadingArchive(false);
    }
  };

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
      {!loading && !error && visibleItems.length === 0 && (
        <div
          className="rounded-2xl border p-6 text-center space-y-2"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <p className="text-sm font-medium">该分类下暂时没有新动态</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            切换顶部「全部」查看科技新闻、应用与 Docker 动态，或点击右上角刷新。
          </p>
        </div>
      )}

      {/* 信息流卡片列表 */}
      {!loading && !error && visibleItems.length > 0 && (
        <div className="space-y-2.5">
          {visibleItems.map((item) => {
            const meta = FEED_CATEGORY_META[item.category] || FEED_CATEGORY_META.news;
            const isFav = isItemFav(item);
            const primarySource = item.sources[0];
            const safeSourceLink = sanitizeSafeHref(primarySource?.url);
            const extraSources = item.sources.length > 1 ? ` · +${item.sources.length - 1} 源` : '';
            const safeImg = sanitizeHttpsUrl(item.imageUrl);
            const showImg = Boolean(safeImg && !hiddenImages[item.id]);
            const safeAvatar = sanitizeHttpsUrl(item.channelAvatar);
            const avatarKey = `avatar-${item.id}`;
            const showAvatar = Boolean(safeAvatar && !hiddenImages[avatarKey]);
            const targetLink = getTargetHref(item);

            return (
              <article
                key={item.id}
                onClick={() => setActiveItem(item)}
                className="rounded-2xl border p-3.5 space-y-2.5 cursor-pointer transition-colors"
                style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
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

                    {showAvatar ? (
                      <img
                        src={safeAvatar}
                        alt={primarySource?.name || '频道头像'}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setHiddenImages((prev) => ({ ...prev, [avatarKey]: true }))
                        }
                        className="w-5 h-5 rounded-full object-cover shrink-0 border"
                        style={{ borderColor: 'var(--nw-border)' }}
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
                    aria-label={isFav ? '取消收藏' : '收藏'}
                    onClick={(e) => handleToggleFav(e, item)}
                    className={`shrink-0 p-1.5 rounded-lg border transition-colors ${
                      popId === item.id ? 'nw-pop' : ''
                    }`}
                    style={{
                      borderColor: 'var(--nw-border)',
                      color: isFav ? 'var(--nw-gold)' : 'var(--nw-muted)'
                    }}
                  >
                    <Bookmark size={14} fill={isFav ? 'currentColor' : 'none'} />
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
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                    {item.summary}
                  </p>
                </div>

                <div
                  className="flex items-center justify-between pt-1 text-xs"
                  style={{ color: 'var(--nw-muted)' }}
                >
                  <span>{formatRelativeTime(item.publishedAt)}</span>
                  <span className="inline-flex items-center gap-0.5">
                    <span>{targetLink ? targetLink.label : '查看原帖'}</span>
                    <ChevronRight size={13} />
                  </span>
                </div>
              </article>
            );
          })}

          {nextArchiveMonth && (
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
              {loadingArchive ? '正在加载归档...' : `加载更早月份（${nextArchiveMonth}）`}
            </button>
          )}
        </div>
      )}

      {/* 底部详情抽屉 */}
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
            className="w-full max-w-[480px] max-h-[82dvh] rounded-t-2xl border-t p-4 overflow-y-auto space-y-3 shadow-2xl"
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
              <div className="flex items-center gap-2">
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
                  {formatRelativeTime(activeItem.publishedAt)}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => handleToggleFav(e, activeItem)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium"
                style={{
                  borderColor: 'var(--nw-border)',
                  color: isItemFav(activeItem) ? 'var(--nw-gold)' : 'var(--nw-text)'
                }}
              >
                <Bookmark size={13} fill={isItemFav(activeItem) ? 'currentColor' : 'none'} />
                <span>{isItemFav(activeItem) ? '已收藏' : '收藏'}</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed">{activeItem.summary}</p>

            {activeItem.detail && (
              <div
                className="p-3 rounded-xl border text-xs leading-relaxed"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                {activeItem.detail}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-medium">
                来源出处（{activeItem.sources.length}）
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--nw-border)' }}>
                {activeItem.sources.map((src, idx) => {
                  const safeLink = sanitizeSafeHref(src.url);
                  return (
                    <div
                      key={`${src.name}-${idx}`}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                      style={{ borderColor: 'var(--nw-border)' }}
                    >
                      <span className="truncate">{src.name}</span>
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
                        <span style={{ color: 'var(--nw-muted)' }}>链接格式受限</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {(() => {
              const target = getTargetHref(activeItem);
              if (!target && !activeItem.guideSlug) return null;
              return (
                <div className="pt-1 space-y-2">
                  {target && (
                    <a
                      href={target.href}
                      className="block w-full py-2.5 rounded-xl text-center text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--nw-gold)',
                        color: 'var(--nw-gold-fg)'
                      }}
                    >
                      {target.label}
                    </a>
                  )}
                  {activeItem.guideSlug && target?.href !== `/guides/${activeItem.guideSlug}` && (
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
                </div>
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
