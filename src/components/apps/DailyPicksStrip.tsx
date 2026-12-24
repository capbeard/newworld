import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  SlidersHorizontal,
  X
} from 'lucide-react';
import {
  fetchExtraFeedSource,
  fetchFeedLatest,
  fetchFeedSources
} from '@/lib/data';
import { dedupeCrossSourceItems } from '@/lib/feedDedupe';
import {
  DEFAULT_DISCOVER_SOURCE_IDS,
  STORAGE_CHANGE_EVENT,
  VALID_DISCOVER_SOURCE_IDS,
  getDailyPicksCollapsed,
  getFavorites,
  getPrefs,
  getReadPickIds,
  savePrefs,
  setDailyPicksCollapsed,
  toggleFavorite,
  toggleReadPickId
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeAvatarSrc, sanitizeSafeHref } from '@/lib/url';
import type { FavoriteRecord, FeedItem, FeedSourceCatalogItem } from '@/types/contract';

const VALID_SOURCE_SET = new Set<string>(VALID_DISCOVER_SOURCE_IDS);
const MAX_STRIP_ITEMS = 24;

interface Props {
  onSearchApp: (keyword: string) => void;
  onToast: (msg: string) => void;
  refreshToken?: number;
}

function SourceAvatar({
  src,
  name,
  size = 16
}: {
  src?: string;
  name: string;
  size?: number;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const safe = sanitizeAvatarSrc(src);

  return (
    <span
      className="relative rounded-full shrink-0 inline-flex items-center justify-center overflow-hidden border leading-none"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderColor: 'var(--polaris-border)',
        backgroundColor: 'var(--polaris-surface)',
        color: 'var(--polaris-muted)',
        fontSize: `${Math.max(9, Math.round(size * 0.56))}px`
      }}
    >
      {!loaded && <span>{(name || '源').slice(0, 1)}</span>}
      {safe && !failed && (
        <img
          src={safe}
          alt={name}
          width={size}
          height={size}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            setLoaded(false);
          }}
          className="absolute inset-0 w-full h-full object-cover transition-opacity duration-150"
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}
    </span>
  );
}

/**
 * 从推荐标题提取干净的应用搜索词（优先提取英文产品名或书名号内词条，避免整句塞进搜索框）。
 */
function extractSearchKeyword(title: string): string {
  const clean = String(title || '').trim();
  if (!clean) return '';
  const quoted = clean.match(/[「『《“"']([^」』》”"']{2,24})[」』》”"']/);
  if (quoted?.[1]) return quoted[1].trim();
  const latin = clean.match(/\b([A-Za-z][A-Za-z0-9.+-]{1,22})(?:\s+([A-Za-z][A-Za-z0-9.+-]{1,16}))?\b/);
  if (latin?.[0]) {
    const candidate = latin[0].trim();
    if (!/^(iOS|Mac|macOS|Android|Windows|Linux|GitHub|APP|App|Pro|Plus|Beta|Free|News)$/i.test(candidate)) {
      return candidate;
    }
  }
  const head = clean.split(/[：:|\-—，,。！!？?]/)[0]?.trim() || clean;
  return head.slice(0, 12).trim();
}

function getSourceId(item: FeedItem): string {
  return item.sourceId || item.sources?.[0]?.id || 'unknown';
}

function interleaveBySource(items: FeedItem[]): FeedItem[] {
  const buckets = new Map<string, FeedItem[]>();
  for (const item of items) {
    const sid = getSourceId(item);
    if (!buckets.has(sid)) buckets.set(sid, []);
    buckets.get(sid)!.push(item);
  }
  const result: FeedItem[] = [];
  let lastSid = '';
  while (result.length < items.length) {
    let pickSid = '';
    let bestTime = -1;
    for (const [sid, queue] of buckets.entries()) {
      if (queue.length === 0 || sid === lastSid) continue;
      const t = Date.parse(queue[0].publishedAt || '') || 0;
      if (!pickSid || t > bestTime) {
        bestTime = t;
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
    result.push(buckets.get(pickSid)!.shift()!);
    lastSid = pickSid;
  }
  return result;
}

export default function DailyPicksStrip({ onSearchApp, onToast, refreshToken = 0 }: Props) {
  const [catalog, setCatalog] = useState<FeedSourceCatalogItem[]>([]);
  const [defaultItems, setDefaultItems] = useState<FeedItem[]>([]);
  const [extraBySource, setExtraBySource] = useState<Record<string, FeedItem[]>>({});
  const [enabledIds, setEnabledIds] = useState<string[]>([...DEFAULT_DISCOVER_SOURCE_IDS]);
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [loading, setLoading] = useState(true);

  const syncLocal = useCallback(() => {
    const p = getPrefs();
    const cleaned = (p.enabledFeedSources || []).filter((id) => VALID_SOURCE_SET.has(id));
    setEnabledIds(cleaned.length > 0 ? cleaned : [...DEFAULT_DISCOVER_SOURCE_IDS]);
    setReadIds(new Set(getReadPickIds()));
    setFavorites(getFavorites());
    setCollapsed(getDailyPicksCollapsed());
  }, []);

  useEffect(() => {
    syncLocal();
    const onChange = () => syncLocal();
    const onEsc = () => setShowSourceModal(false);
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    window.addEventListener('polaris:escape', onEsc);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
      window.removeEventListener('polaris:escape', onEsc);
    };
  }, [syncLocal]);

  const loadBase = useCallback(async (bypassCache = false) => {
    setLoading(true);
    try {
      const [sourcesRes, latestRes] = await Promise.all([
        fetchFeedSources(bypassCache),
        fetchFeedLatest(bypassCache)
      ]);
      const validCatalog = (sourcesRes.items || [])
        .filter((s) => VALID_SOURCE_SET.has(s.id))
        .sort((a, b) => (a.order || 99) - (b.order || 99));
      setCatalog(validCatalog);
      setDefaultItems(
        (latestRes.items || []).filter((it) => VALID_SOURCE_SET.has(getSourceId(it)))
      );
    } catch {
      // Keep quiet on strip error so main app catalog stays prominent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBase(refreshToken > 0);
  }, [loadBase, refreshToken]);

  useEffect(() => {
    if (catalog.length === 0) return;
    const enabledSet = new Set(enabledIds);
    const needed = catalog.filter(
      (s) => s.group === 'optional' && enabledSet.has(s.id) && !(s.id in extraBySource)
    );
    if (needed.length === 0) return;
    let cancelled = false;
    void Promise.all(
      needed.map(async (src) => {
        try {
          const res = await fetchExtraFeedSource(src.id, refreshToken > 0);
          return [src.id, res.items || []] as const;
        } catch {
          return [src.id, [] as FeedItem[]] as const;
        }
      })
    ).then((pairs) => {
      if (cancelled) return;
      setExtraBySource((prev) => {
        const next = { ...prev };
        for (const [id, list] of pairs) next[id] = list;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [catalog, enabledIds, extraBySource, refreshToken]);

  const sourceMap = useMemo(() => {
    const map = new Map<string, FeedSourceCatalogItem>();
    for (const s of catalog) map.set(s.id, s);
    return map;
  }, [catalog]);

  const favIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of favorites) {
      if (f.type === 'feed') {
        set.add(f.id);
        set.add(f.canonicalId);
      }
    }
    return set;
  }, [favorites]);

  const stripItems = useMemo(() => {
    const enabledSet = new Set(enabledIds);
    const merged: FeedItem[] = [];
    for (const it of defaultItems) {
      if (enabledSet.has(getSourceId(it))) merged.push(it);
    }
    for (const sid of enabledIds) {
      const list = extraBySource[sid];
      if (list && list.length > 0) merged.push(...list);
    }
    const sorted = merged.sort(
      (a, b) =>
        String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')) ||
        (a.rank || 999) - (b.rank || 999)
    );
    const deduped = dedupeCrossSourceItems(sorted, 0.62);
    return interleaveBySource(deduped).slice(0, MAX_STRIP_ITEMS);
  }, [defaultItems, extraBySource, enabledIds]);

  const unreadCount = useMemo(
    () => stripItems.filter((it) => !readIds.has(it.id)).length,
    [stripItems, readIds]
  );

  const handleToggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    setDailyPicksCollapsed(next);
  };

  const handleToggleSource = (sourceId: string) => {
    const curr = new Set(enabledIds);
    if (curr.has(sourceId)) {
      if (curr.size <= 1) {
        onToast('至少保留 1 个种草来源');
        return;
      }
      curr.delete(sourceId);
    } else {
      curr.add(sourceId);
    }
    const next = [...curr];
    setEnabledIds(next);
    savePrefs({ enabledFeedSources: next });
  };

  const handleToggleRead = (itemId: string) => {
    const nextList = toggleReadPickId(itemId);
    setReadIds(new Set(nextList));
  };

  const handleToggleFav = (item: FeedItem) => {
    const src = sourceMap.get(getSourceId(item));
    const safeUrl = sanitizeSafeHref(item.sources?.[0]?.url)?.href;
    const saved = toggleFavorite({
      type: 'feed',
      id: item.id,
      canonicalId: `feed:${item.id}`,
      snapshot: {
        title: item.title,
        summary: item.summary || item.updateSummary || '',
        category: 'news',
        url: safeUrl,
        sourceName: src?.shortName || item.sources?.[0]?.name || '',
        publishedAt: item.publishedAt,
        feedId: item.id
      }
    });
    onToast(saved ? '已收藏种草动态' : '已取消收藏');
  };

  const defaultSources = catalog.filter((s) => s.group === 'default');
  const optionalSources = catalog.filter((s) => s.group === 'optional');

  if (!loading && stripItems.length === 0 && catalog.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="今日种草"
      className="polaris-card border px-3 py-2 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={!collapsed}
          className="inline-flex items-center gap-1.5 text-xs font-semibold min-w-0"
          style={{ color: 'var(--polaris-text)' }}
        >
          <span>今日种草</span>
          {!loading && stripItems.length > 0 && (
            <span
              className="px-1.5 py-0.5 rounded-full text-[10px] font-medium polaris-num leading-none"
              style={{
                backgroundColor: unreadCount > 0 ? 'var(--polaris-gold-soft)' : 'var(--polaris-pill)',
                color: unreadCount > 0 ? 'var(--polaris-gold)' : 'var(--polaris-muted)'
              }}
            >
              {unreadCount > 0 ? `${unreadCount} 未读` : '已读完'}
            </span>
          )}
          {collapsed ? (
            <ChevronDown size={13} style={{ color: 'var(--polaris-muted)' }} />
          ) : (
            <ChevronUp size={13} style={{ color: 'var(--polaris-muted)' }} />
          )}
        </button>

        <button
          type="button"
          onClick={() => setShowSourceModal(true)}
          className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-medium polaris-num transition-colors"
          style={{
            backgroundColor: 'var(--polaris-surface)',
            borderColor: 'var(--polaris-border)',
            color: 'var(--polaris-muted)'
          }}
        >
          <SlidersHorizontal size={10} />
          <span>来源 {enabledIds.length}/6</span>
        </button>
      </div>

      {!collapsed && (
        loading && stripItems.length === 0 ? (
          <div className="flex gap-2 overflow-hidden">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="w-[248px] h-[74px] shrink-0 rounded-xl border animate-pulse"
                style={{
                  backgroundColor: 'var(--polaris-surface)',
                  borderColor: 'var(--polaris-border)'
                }}
              />
            ))}
          </div>
        ) : stripItems.length === 0 ? (
          <p className="text-[11px] py-1" style={{ color: 'var(--polaris-muted)' }}>
            暂无种草内容，可点击右上角「来源」开启更多源。
          </p>
        ) : (
          <div className="flex gap-2 overflow-x-auto polaris-scroll-hide snap-x snap-mandatory pb-0.5">
            {stripItems.map((item) => {
              const sid = getSourceId(item);
              const src = sourceMap.get(sid);
              const srcName = src?.shortName || item.sources?.[0]?.name || '推荐';
              const srcAvatar = src?.avatarUrl || item.sourceAvatar;
              const safeUrl = sanitizeSafeHref(item.sources?.[0]?.url)?.href;
              const isRead = readIds.has(item.id);
              const isFav = favIdSet.has(item.id) || favIdSet.has(`feed:${item.id}`);
              const keyword = extractSearchKeyword(item.title);
              const timeText = formatRelativeTime(item.publishedAt);

              return (
                <article
                  key={item.id}
                  className={`w-[252px] shrink-0 snap-start rounded-xl border px-2.5 py-2 flex flex-col justify-between gap-2 transition-opacity ${
                    isRead ? 'opacity-50' : ''
                  }`}
                  style={{
                    backgroundColor: 'var(--polaris-surface)',
                    borderColor: 'var(--polaris-border)'
                  }}
                >
                  <p
                    className="text-xs font-medium leading-snug line-clamp-2 min-h-[2.125rem]"
                    style={{ color: isRead ? 'var(--polaris-muted)' : 'var(--polaris-text)' }}
                  >
                    {item.title}
                  </p>

                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="min-w-0 flex items-center gap-1.5 text-[10.5px]"
                      style={{ color: 'var(--polaris-muted)' }}
                    >
                      <SourceAvatar src={srcAvatar} name={srcName} size={15} />
                      <span className="truncate">{srcName}</span>
                      {timeText && <span className="shrink-0 polaris-num opacity-80">· {timeText}</span>}
                    </div>

                    <div className="shrink-0 flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={isRead ? '标为未读' : '标为已读'}
                        title={isRead ? '标为未读' : '已读置灰'}
                        onClick={() => handleToggleRead(item.id)}
                        className="p-1 rounded-md border transition-colors"
                        style={
                          isRead
                            ? {
                                backgroundColor: 'var(--polaris-pill)',
                                borderColor: 'var(--polaris-border)',
                                color: 'var(--polaris-text)'
                              }
                            : {
                                backgroundColor: 'transparent',
                                borderColor: 'var(--polaris-border)',
                                color: 'var(--polaris-muted)'
                              }
                        }
                      >
                        <Check size={11} />
                      </button>

                      <button
                        type="button"
                        aria-label={isFav ? '取消收藏' : '收藏'}
                        title={isFav ? '已收藏' : '收藏'}
                        onClick={() => handleToggleFav(item)}
                        className="p-1 rounded-md border transition-colors"
                        style={
                          isFav
                            ? {
                                backgroundColor: 'var(--polaris-gold-soft)',
                                borderColor: 'var(--polaris-gold-border)',
                                color: 'var(--polaris-gold)'
                              }
                            : {
                                backgroundColor: 'transparent',
                                borderColor: 'var(--polaris-border)',
                                color: 'var(--polaris-muted)'
                              }
                        }
                      >
                        <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
                      </button>

                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="直达原链"
                          title="直达原链"
                          className="p-1 rounded-md border transition-colors"
                          style={{
                            borderColor: 'var(--polaris-border)',
                            color: 'var(--polaris-muted)'
                          }}
                        >
                          <ExternalLink size={11} />
                        </a>
                      )}

                      {keyword && (
                        <button
                          type="button"
                          aria-label={`搜索应用 ${keyword}`}
                          title={`一键搜应用：${keyword}`}
                          onClick={() => onSearchApp(keyword)}
                          className="p-1 rounded-md border transition-colors"
                          style={{
                            borderColor: 'var(--polaris-border)',
                            color: 'var(--polaris-text)'
                          }}
                        >
                          <Search size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {showSourceModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-end justify-center lg:items-center"
          onClick={() => setShowSourceModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="管理种草来源"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[82dvh] polaris-sheet lg:rounded-3xl border-t lg:border p-4 pt-3 overflow-y-auto space-y-3"
            style={{
              color: 'var(--polaris-text)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div className="polaris-sheet-handle lg:hidden" />
            <div
              className="flex items-center justify-between gap-2 pb-2 border-b"
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              <div>
                <h3 className="text-sm font-semibold">种草来源（共 6 个）</h3>
                <p className="text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                  默认开启 3 个精选源，可按需开启另外 3 个可选源
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭来源管理"
                onClick={() => setShowSourceModal(false)}
                className="p-1 rounded-lg border"
                style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            {[{ label: '默认开启（3）', list: defaultSources }, { label: '可选开启（3）', list: optionalSources }].map(
              (group) => (
                <div key={group.label} className="space-y-1.5">
                  <div className="text-[11px] font-medium" style={{ color: 'var(--polaris-muted)' }}>
                    {group.label}
                  </div>
                  <div className="space-y-1.5">
                    {group.list.map((src) => {
                      const active = enabledIds.includes(src.id);
                      return (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => handleToggleSource(src.id)}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--polaris-gold-soft)' : 'var(--polaris-surface)',
                            borderColor: active ? 'var(--polaris-gold-border)' : 'var(--polaris-border)'
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SourceAvatar src={src.avatarUrl} name={src.shortName} size={24} />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{src.shortName}</div>
                              <div
                                className="text-[10.5px] truncate"
                                style={{ color: 'var(--polaris-muted)' }}
                              >
                                {src.summary}
                              </div>
                            </div>
                          </div>
                          <span
                            className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={
                              active
                                ? {
                                    backgroundColor: 'var(--polaris-gold)',
                                    color: 'var(--polaris-gold-fg)'
                                  }
                                : {
                                    backgroundColor: 'var(--polaris-pill)',
                                    color: 'var(--polaris-muted)'
                                  }
                            }
                          >
                            {active ? '已开' : '开启'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}
