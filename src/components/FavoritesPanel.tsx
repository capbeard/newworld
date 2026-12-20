import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  Trash2
} from 'lucide-react';
import {
  fetchAndroidApps,
  fetchDockerProjects,
  fetchFeedLatest,
  fetchIosApps
} from '@/lib/data';
import { compareVersions } from '@/lib/mirror';
import { formatRelativeTime } from '@/lib/time';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import {
  STORAGE_CHANGE_EVENT,
  getFavorites,
  removeFavorite
} from '@/lib/storage';
import { sanitizeHttpsUrl } from '@/lib/url';
import type { FavoriteRecord, FeedItem } from '@/types/contract';

const ReviewFavoriteModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ReviewFavoriteModal }))
);

type FavFilter = 'all' | 'downloaded' | 'updatable';

export default function FavoritesPanel() {
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [latestMap, setLatestMap] = useState<
    Record<string, { version?: string; href: string }>
  >({});
  const [feedMap, setFeedMap] = useState<Record<string, FeedItem>>({});
  const [favFilter, setFavFilter] = useState<FavFilter>('all');
  const [openFavGroups, setOpenFavGroups] = useState<Record<string, boolean>>({
    app: true,
    docker: true,
    feed: true,
    other: true
  });
  const [favQuery, setFavQuery] = useState('');
  const [reviewFav, setReviewFav] = useState<FavoriteRecord | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const syncFavorites = useCallback(() => {
    setFavorites(getFavorites());
  }, []);

  useEffect(() => {
    syncFavorites();
    try {
      const filterParam = new URLSearchParams(window.location.search).get('filter');
      if (filterParam === 'updatable' || filterParam === 'downloaded') {
        setFavFilter(filterParam);
      }
    } catch {
      // ignore
    }
    const onChange = () => syncFavorites();
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncFavorites]);

  useEffect(() => {
    if (favorites.length === 0) return;
    void Promise.all([
      fetchIosApps().catch(() => null),
      fetchAndroidApps().catch(() => null),
      fetchDockerProjects().catch(() => null)
    ]).then(([iosRes, androidRes, dockerRes]) => {
      const updates: Record<string, { version?: string; href: string }> = {};
      for (const app of [...(iosRes?.items || []), ...(androidRes?.items || [])]) {
        updates[app.canonicalId] = {
          version: app.latestVersion || app.channels[0]?.version,
          href: `/apps?app=${encodeURIComponent(app.canonicalId)}`
        };
      }
      for (const proj of dockerRes?.items || []) {
        updates[proj.canonicalId] = {
          version: proj.latestVersion,
          href: `/selfhost?project=${encodeURIComponent(proj.canonicalId)}`
        };
      }
      if (Object.keys(updates).length > 0) {
        setLatestMap((prev) => ({ ...prev, ...updates }));
      }
    });
  }, [favorites.length]);

  useEffect(() => {
    if (!reviewFav || Object.keys(feedMap).length > 0) return;
    if (reviewFav.type !== 'feed' && !reviewFav.snapshot.feedId) return;
    void fetchFeedLatest()
      .then((feedRes) => {
        const fMap: Record<string, FeedItem> = {};
        for (const item of feedRes.items || []) {
          fMap[item.id] = item;
          if (item.targetId) fMap[item.targetId] = item;
        }
        setFeedMap(fMap);
      })
      .catch(() => {});
  }, [reviewFav, feedMap]);

  const isFavUpdatable = useCallback(
    (fav: FavoriteRecord): boolean => {
      const latestInfo =
        latestMap[fav.canonicalId] ||
        (fav.snapshot.targetId ? latestMap[fav.snapshot.targetId] : undefined);
      if (!fav.downloadedVersion || !latestInfo?.version) return false;
      return compareVersions(fav.downloadedVersion, latestInfo.version) === 'update';
    },
    [latestMap]
  );

  const downloadedCount = useMemo(
    () => favorites.filter((f) => Boolean(f.downloadedVersion?.trim())).length,
    [favorites]
  );

  const updatableCount = useMemo(
    () => favorites.filter((f) => isFavUpdatable(f)).length,
    [favorites, isFavUpdatable]
  );

  useEffect(() => {
    const hasDownloaded = favorites.some((f) => Boolean(f.downloadedVersion));
    if (hasDownloaded && Object.keys(latestMap).length === 0) return;
    try {
      localStorage.setItem('nw:updatable-count:v1', String(updatableCount));
      const badgeEl = document.getElementById('nw-me-badge');
      const linkEl = document.getElementById('nw-nav-me') as HTMLAnchorElement | null;
      if (badgeEl) badgeEl.classList.toggle('hidden', updatableCount <= 0);
      if (linkEl) {
        linkEl.setAttribute('href', updatableCount > 0 ? '/favorites?filter=updatable' : '/favorites');
      }
    } catch {
      // ignore
    }
  }, [favorites, latestMap, updatableCount]);

  const filteredFavorites = useMemo(() => {
    const q = favQuery.trim().toLowerCase();
    return favorites.filter((item) => {
      if (favFilter === 'updatable' && !isFavUpdatable(item)) return false;
      if (favFilter === 'downloaded' && !item.downloadedVersion?.trim()) return false;
      if (!q) return true;
      return (
        item.snapshot.title.toLowerCase().includes(q) ||
        item.snapshot.summary.toLowerCase().includes(q)
      );
    });
  }, [favorites, favQuery, favFilter, isFavUpdatable]);

  const groupedFavorites = useMemo(() => {
    const groups: Array<{
      key: 'app' | 'docker' | 'feed' | 'other';
      label: string;
      items: FavoriteRecord[];
    }> = [
      { key: 'app', label: '应用', items: [] },
      { key: 'docker', label: '容器', items: [] },
      { key: 'feed', label: '动态', items: [] },
      { key: 'other', label: '教程 / 其他', items: [] }
    ];
    for (const item of filteredFavorites) {
      if (item.type === 'feed' || item.snapshot.feedId) groups[2].items.push(item);
      else if (item.type === 'app') groups[0].items.push(item);
      else if (item.type === 'docker') groups[1].items.push(item);
      else groups[3].items.push(item);
    }
    return groups.filter((g) => g.items.length > 0);
  }, [filteredFavorites]);

  const favSwipeHandlers = useSwipeTabs(
    ['all', 'downloaded', 'updatable'] as const,
    favFilter,
    setFavFilter
  );

  const resolvedReviewFeed = reviewFav
    ? feedMap[reviewFav.snapshot.feedId || reviewFav.id] || feedMap[reviewFav.canonicalId]
    : undefined;

  return (
    <div className="space-y-3.5">
      {/* 顶部三格数据统计卡：已收藏 / 已下载 / 可更新 */}
      <section className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setFavFilter('all')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor: favFilter === 'all' ? 'var(--nw-gold-border)' : 'var(--nw-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            已收藏
          </div>
          <div className="text-xl font-bold nw-num leading-none" style={{ color: 'var(--nw-text)' }}>
            {favorites.length}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            全部收藏
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFavFilter('downloaded')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor: favFilter === 'downloaded' ? 'var(--nw-gold-border)' : 'var(--nw-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            已下载
          </div>
          <div className="text-xl font-bold nw-num leading-none" style={{ color: 'var(--nw-text)' }}>
            {downloadedCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            已记版本
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFavFilter('updatable')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor:
              favFilter === 'updatable' || updatableCount > 0
                ? 'var(--nw-gold-border)'
                : 'var(--nw-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            可更新
          </div>
          <div
            className="text-xl font-bold nw-num leading-none"
            style={{ color: updatableCount > 0 ? 'var(--nw-gold)' : 'var(--nw-text)' }}
          >
            {updatableCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            {updatableCount > 0 ? '点此查看' : '均已最新'}
          </div>
        </button>
      </section>

      {/* 收藏列表（直接展开展示，方便追踪更新） */}
      <section {...favSwipeHandlers} className="nw-card border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `全部（${favorites.length}）` },
                { id: 'downloaded', label: `已下载（${downloadedCount}）` },
                { id: 'updatable', label: `待更新（${updatableCount}）` }
              ] as const
            ).map((opt) => {
              const active = favFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFavFilter(opt.id)}
                  className="px-2.5 py-1 rounded-full text-xs transition-colors nw-num"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--nw-gold)',
                          color: 'var(--nw-gold-fg)',
                          fontWeight: 600
                        }
                      : {
                          backgroundColor: 'var(--nw-pill)',
                          color: 'var(--nw-muted)'
                        }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 min-w-[140px]">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--nw-muted)' }}
            />
            <input
              type="search"
              value={favQuery}
              onChange={(e) => setFavQuery(e.target.value)}
              placeholder="搜索收藏..."
              className="w-full pl-7 pr-2.5 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nw-bg)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            />
          </div>
        </div>

        {filteredFavorites.length === 0 ? (
          <div className="py-6 text-center space-y-1.5 text-xs" style={{ color: 'var(--nw-muted)' }}>
            <p className="text-sm font-medium" style={{ color: 'var(--nw-text)' }}>
              {favFilter === 'updatable'
                ? '当前没有检测到待更新应用'
                : favFilter === 'downloaded'
                  ? '当前还没有记录已下载的应用'
                  : '还没有收藏条目'}
            </p>
            <p>
              {favFilter === 'updatable'
                ? '已记录下载版本的条目均已是目录最新版本。'
                : favFilter === 'downloaded'
                  ? '在「应用」点击下载或转 LCSign 时会自动记录版本，便于后续追踪更新。'
                  : '去「应用」或「私服」点亮星标或下载，即可在这里追踪版本更新。'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {groupedFavorites.map((grp) => {
              const isOpen = Boolean(openFavGroups[grp.key]);
              const grpUpdatable = grp.items.filter((x) => isFavUpdatable(x)).length;
              return (
                <div
                  key={grp.key}
                  className="rounded-2xl border overflow-hidden"
                  style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenFavGroups((prev) => ({
                        ...prev,
                        [grp.key]: !prev[grp.key]
                      }))
                    }
                    className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold">{grp.label}</span>
                      <span className="nw-num" style={{ color: 'var(--nw-muted)' }}>
                        {grp.items.length} 条
                      </span>
                      {grpUpdatable > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-medium nw-num"
                          style={{
                            backgroundColor: 'var(--nw-gold-soft)',
                            color: 'var(--nw-gold)'
                          }}
                        >
                          {grpUpdatable} 可更新
                        </span>
                      )}
                    </div>
                    {isOpen ? (
                      <ChevronUp size={14} style={{ color: 'var(--nw-muted)' }} />
                    ) : (
                      <ChevronDown size={14} style={{ color: 'var(--nw-muted)' }} />
                    )}
                  </button>

                  {isOpen && (
                    <div
                      className="px-3 divide-y border-t"
                      style={{
                        backgroundColor: 'var(--nw-card)',
                        borderColor: 'var(--nw-border)'
                      }}
                    >
                      {grp.items.map((fav) => {
                        const safeUrl = sanitizeHttpsUrl(fav.snapshot.url);
                        const latestInfo =
                          latestMap[fav.canonicalId] ||
                          (fav.snapshot.targetId ? latestMap[fav.snapshot.targetId] : undefined);
                        const verStatus = compareVersions(fav.downloadedVersion, latestInfo?.version);
                        const linkedFeed =
                          feedMap[fav.snapshot.feedId || fav.id] || feedMap[fav.canonicalId];
                        const canReview =
                          fav.type === 'feed' ||
                          Boolean(fav.snapshot.feedId) ||
                          Boolean(fav.snapshot.summary) ||
                          Boolean(linkedFeed);

                        return (
                          <div
                            key={fav.canonicalId}
                            className="py-2.5 flex items-start justify-between gap-2 text-xs"
                            style={{ borderColor: 'var(--nw-border)' }}
                          >
                            <div className="min-w-0 space-y-1 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => canReview && setReviewFav(fav)}
                                  className="font-medium leading-snug text-left hover:underline underline-offset-4"
                                >
                                  {fav.snapshot.title}
                                </button>
                                {verStatus === 'update' && latestInfo?.version && (
                                  <a
                                    href={latestInfo.href}
                                    className="px-1.5 py-0.5 rounded-full border text-[10px] font-medium"
                                    style={{
                                      backgroundColor: 'var(--nw-gold-soft)',
                                      borderColor: 'var(--nw-gold-border)',
                                      color: 'var(--nw-gold)'
                                    }}
                                  >
                                    有新版 v{latestInfo.version}
                                  </a>
                                )}
                                {verStatus === 'current' && fav.downloadedVersion && (
                                  <span
                                    className="px-1.5 py-0.5 rounded-full border text-[10px]"
                                    style={{
                                      backgroundColor: 'var(--nw-surface)',
                                      borderColor: 'var(--nw-border)',
                                      color: 'var(--nw-muted)'
                                    }}
                                  >
                                    已是最新
                                  </span>
                                )}
                              </div>
                              <div
                                className="flex flex-wrap items-center gap-2 text-[11px]"
                                style={{ color: 'var(--nw-muted)' }}
                              >
                                {fav.downloadedVersion ? (
                                  <span className="nw-num">
                                    已下载 v{fav.downloadedVersion}
                                    {fav.downloadedAt
                                      ? `（${formatRelativeTime(fav.downloadedAt)}）`
                                      : ''}
                                  </span>
                                ) : (
                                  <span>离线快照已保存</span>
                                )}
                                {canReview && (
                                  <button
                                    type="button"
                                    onClick={() => setReviewFav(fav)}
                                    className="underline underline-offset-4"
                                    style={{ color: 'var(--nw-text)' }}
                                  >
                                    回顾
                                  </button>
                                )}
                                {latestInfo && (
                                  <a
                                    href={latestInfo.href}
                                    className="underline underline-offset-4"
                                    style={{ color: 'var(--nw-text)' }}
                                  >
                                    站内查看
                                  </a>
                                )}
                                {safeUrl && (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 underline underline-offset-4"
                                    style={{ color: 'var(--nw-text)' }}
                                  >
                                    <span>原链接</span>
                                    <ExternalLink size={10} />
                                  </a>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={`移除 ${fav.snapshot.title}`}
                              onClick={() => {
                                removeFavorite(fav.type, fav.id);
                                showToast('已移除收藏');
                              }}
                              className="shrink-0 p-1.5 rounded-lg border"
                              style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {reviewFav && (
        <Suspense fallback={null}>
          <ReviewFavoriteModal
            fav={reviewFav}
            resolvedFeed={resolvedReviewFeed}
            latestHref={latestMap[reviewFav.canonicalId]?.href}
            onClose={() => setReviewFav(null)}
          />
        </Suspense>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 nw-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{ borderColor: 'var(--nw-gold-border)', color: 'var(--nw-text)' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
