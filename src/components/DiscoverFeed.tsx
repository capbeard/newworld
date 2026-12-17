import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  savePrefs,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl, sanitizeSafeHref } from '@/lib/url';
import {
  DEFAULT_FOLLOWED_CATEGORIES,
  FEED_CATEGORY_META,
  type FeedCategory,
  type FeedItem,
  type UserPrefs
} from '@/types/contract';

const CORE_FILTER_ORDER: FeedCategory[] = ['media', 'sideload', 'proxy', 'selfhost', 'game'];

export default function DiscoverFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [archives, setArchives] = useState<string[]>([]);
  const [loadedArchives, setLoadedArchives] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<'all' | FeedCategory>('all');
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => new Set());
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
    setFavoriteIds(new Set(getFavorites().filter((f) => f.type === 'feed').map((f) => f.id)));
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

  const loadFeed = useCallback(async (bypassCache = false) => {
    if (bypassCache) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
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
  }, [showToast]);

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  const showAiTab = prefs.followedCategories.includes('ai');

  useEffect(() => {
    if (selectedCategory === 'ai' && !showAiTab) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, showAiTab]);

  const filterOptions = useMemo(() => {
    const base: Array<{ id: 'all' | FeedCategory; label: string }> = [{ id: 'all', label: '全部' }];
    for (const cat of CORE_FILTER_ORDER) {
      if (prefs.followedCategories.includes(cat)) {
        base.push({ id: cat, label: FEED_CATEGORY_META[cat].label });
      }
    }
    if (showAiTab) {
      base.push({ id: 'ai', label: FEED_CATEGORY_META.ai.label });
    }
    return base;
  }, [prefs.followedCategories, showAiTab]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (!prefs.followedCategories.includes(item.category)) return false;
      if (selectedCategory === 'all') return true;
      return item.category === selectedCategory;
    });
  }, [items, prefs.followedCategories, selectedCategory]);

  const handleToggleFav = (e: React.MouseEvent, item: FeedItem) => {
    e.stopPropagation();
    const primaryUrl = sanitizeHttpsUrl(item.sources[0]?.url);
    const saved = toggleFavorite({
      type: 'feed',
      id: item.id,
      snapshot: {
        title: item.title,
        summary: item.summary,
        category: item.category,
        url: primaryUrl
      }
    });
    setPopId(item.id);
    setTimeout(() => setPopId((prev) => (prev === item.id ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹（含本地快照）' : '已取消收藏');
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

  return (
    <div className="space-y-3">
      {/* 顶部分类筛选栏 + 刷新按钮 */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2 overflow-x-auto nw-scroll-hide py-0.5">
          {filterOptions.map((opt) => {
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
          className="rounded-2xl border p-6 text-center space-y-3"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <p className="text-sm font-medium">当前分类下暂无新内容</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            可切换顶部「全部」查看其他分类，或前往「我的」调整关注的分类开关。
          </p>
          {items.length > 0 && prefs.followedCategories.length === 0 && (
            <button
              type="button"
              onClick={() => {
                savePrefs({ followedCategories: [...DEFAULT_FOLLOWED_CATEGORIES] });
                setSelectedCategory('all');
                showToast('已恢复默认关注分类');
              }}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl border text-xs font-medium"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              恢复默认关注分类
            </button>
          )}
        </div>
      )}

      {/* 信息流卡片列表 */}
      {!loading && !error && visibleItems.length > 0 && (
        <div className="space-y-2.5">
          {visibleItems.map((item) => {
            const meta = FEED_CATEGORY_META[item.category] || FEED_CATEGORY_META.selfhost;
            const isFav = favoriteIds.has(item.id);
            const primarySource = item.sources[0];
            const extraSources = item.sources.length > 1 ? ` · +${item.sources.length - 1} 源` : '';
            const safeImg = sanitizeHttpsUrl(item.imageUrl);
            const showImg = Boolean(safeImg && !hiddenImages[item.id]);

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
                    <span className="text-xs truncate" style={{ color: 'var(--nw-muted)' }}>
                      {primarySource ? primarySource.name : '未知来源'}
                      {extraSources}
                    </span>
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
                    <span>
                      {item.guideSlug ? '含搭建教程' : item.appId ? '含官方下载' : '查看来源'}
                    </span>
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
                  color: favoriteIds.has(activeItem.id) ? 'var(--nw-gold)' : 'var(--nw-text)'
                }}
              >
                <Bookmark
                  size={13}
                  fill={favoriteIds.has(activeItem.id) ? 'currentColor' : 'none'}
                />
                <span>{favoriteIds.has(activeItem.id) ? '已收藏' : '收藏'}</span>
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
                聚合来源（{activeItem.sources.length}）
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
                          <span>{safeLink.external ? '前往原帖' : '查看教程'}</span>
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

            {(activeItem.guideSlug || activeItem.appId) && (
              <div className="pt-1 space-y-2">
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
                    怎么搭：查看关联教程与 AI 部署词
                  </a>
                )}
                {activeItem.appId && (
                  <a
                    href={`/sideload?app=${encodeURIComponent(activeItem.appId)}`}
                    className="block w-full py-2.5 rounded-xl text-center text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--nw-gold)',
                      color: 'var(--nw-gold-fg)'
                    }}
                  >
                    去获取：直达侧载下载抽屉
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 轻提示 Toast */}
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
