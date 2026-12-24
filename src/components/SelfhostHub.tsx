import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  X
} from 'lucide-react';
import {
  fetchDockerProjects,
  fetchSiteConfig,
  sortDockerByPulls
} from '@/lib/data';
import { searchGitHubRepos, type GitHubRepoHit } from '@/lib/githubSearch';
import {
  STORAGE_CHANGE_EVENT,
  getFavorites,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  USE_CASE_META,
  type DockerProject,
  type FavoriteRecord,
  type GuideSummary,
  type UseCaseId
} from '@/types/contract';
import DockerCard from './selfhost/DockerCard';

interface Props {
  guidesMap: Record<string, GuideSummary>;
}

type SelfhostTab = 'all' | UseCaseId;

const DOCKER_PAGE_SIZE = 20;

const USE_CASE_ORDER: UseCaseId[] = [
  'media',
  'proxy',
  'ai',
  'storage',
  'smarthome',
  'ops'
];

const SELFHOST_TABS: readonly SelfhostTab[] = ['all', ...USE_CASE_ORDER];

export default function SelfhostHub(_props: Props) {
  const [projects, setProjects] = useState<DockerProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<SelfhostTab>('all');
  const [visibleCount, setVisibleCount] = useState<number>(DOCKER_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const tabBarRef = useRef<HTMLDivElement | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [favKeys, setFavKeys] = useState<Set<string>>(() => new Set());
  const [favMap, setFavMap] = useState<Map<string, FavoriteRecord>>(() => new Map());
  const [popId, setPopId] = useState<string | null>(null);
  const handledDeepLinkRef = useRef(false);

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

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const syncLocalState = useCallback(() => {
    const keys = new Set<string>();
    const map = new Map<string, FavoriteRecord>();
    for (const f of getFavorites()) {
      keys.add(f.canonicalId);
      keys.add(`${f.type}:${f.id}`);
      map.set(f.canonicalId, f);
      if (f.snapshot.targetId) map.set(f.snapshot.targetId, f);
    }
    setFavKeys(keys);
    setFavMap(map);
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

  const loadProjects = useCallback(
    async (bypassCache = false) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [, res] = await Promise.all([
          fetchSiteConfig(),
          fetchDockerProjects(bypassCache)
        ]);
        setProjects(res.items);

        if (!handledDeepLinkRef.current && typeof window !== 'undefined') {
          handledDeepLinkRef.current = true;
          const rawTarget = new URLSearchParams(window.location.search).get('project');
          if (rawTarget) {
            const normalized = rawTarget.includes(':') ? rawTarget : `docker:${rawTarget}`;
            const matched = res.items.find(
              (p) => p.canonicalId === normalized || p.id === rawTarget
            );
            if (matched) {
              setExpandedId(matched.canonicalId);
            }
          }
        }
        if (bypassCache) showToast('已刷新私服容器列表');
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载容器项目失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadProjects(false);
  }, [loadProjects]);

  const { pullDistance, readyToRefresh } = usePullToRefresh({
    tab: 'selfhost',
    onRefresh: () => loadProjects(true),
    disabled: refreshing
  });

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

  const useCaseCounts = useMemo(() => {
    const counts: Record<UseCaseId, number> = {
      media: 0,
      proxy: 0,
      ai: 0,
      storage: 0,
      smarthome: 0,
      ops: 0
    };
    for (const p of projects) {
      for (const uc of p.useCases) {
        if (uc in counts) counts[uc] += 1;
      }
    }
    return counts;
  }, [projects]);

  const visibleProjects = useMemo(() => {
    const base =
      activeTab === 'all'
        ? sortDockerByPulls(projects)
        : sortDockerByPulls(projects.filter((p) => p.useCases.includes(activeTab)));

    if (!debouncedQuery) return base;
    return base.filter(
      (p) =>
        p.name.toLowerCase().includes(debouncedQuery) ||
        (p.author || '').toLowerCase().includes(debouncedQuery) ||
        p.summary.toLowerCase().includes(debouncedQuery) ||
        (p.dockerImage || '').toLowerCase().includes(debouncedQuery)
    );
  }, [projects, activeTab, debouncedQuery]);

  useEffect(() => {
    setVisibleCount(DOCKER_PAGE_SIZE);
  }, [activeTab, debouncedQuery]);

  const displayedProjects = useMemo(
    () => visibleProjects.slice(0, visibleCount),
    [visibleProjects, visibleCount]
  );
  const hasMoreProjects = visibleCount < visibleProjects.length;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || error || !hasMoreProjects) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => prev + DOCKER_PAGE_SIZE);
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, error, hasMoreProjects]);

  const handleToggleGhFav = (hit: GitHubRepoHit) => {
    const cid = `docker:gh:${hit.fullName}`;
    const saved = toggleFavorite({
      type: 'docker',
      id: cid,
      canonicalId: cid,
      snapshot: {
        title: hit.name,
        summary: hit.description,
        category: 'ops',
        url: hit.htmlUrl
      }
    });
    showToast(saved ? '已加入收藏夹' : '已取消收藏');
  };

  const handleGitHubSearch = async () => {
    const q = searchInput.trim();
    if (!q) return;
    setGhState({ loading: true, query: q, items: [] });
    const res = await searchGitHubRepos(q, 'docker');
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

  const handleToggleFav = (project: DockerProject) => {
    const saved = toggleFavorite({
      type: 'docker',
      id: project.canonicalId,
      canonicalId: project.canonicalId,
      snapshot: {
        title: project.name,
        summary: project.summary,
        category: project.useCases[0] || 'ops',
        url: sanitizeHttpsUrl(project.githubRepo || project.repoUrl)
      }
    });
    setPopId(project.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === project.canonicalId ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹（含离线快照）' : '已取消收藏');
  };

  const primaryTabs: Array<{ id: SelfhostTab; label: string }> = [
    { id: 'all', label: '热门容器' },
    ...USE_CASE_ORDER.map((uc) => ({
      id: uc,
      label: `${USE_CASE_META[uc].label} · ${useCaseCounts[uc]}`
    }))
  ];

  const swipeHandlers = useSwipeTabs(SELFHOST_TABS, activeTab, setActiveTab);

  useEffect(() => {
    const activeEl = tabBarRef.current?.querySelector<HTMLElement>('[data-active-pill="true"]');
    activeEl?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeTab]);

  return (
    <div className="space-y-3" {...swipeHandlers}>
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
            {refreshing ? '正在刷新...' : readyToRefresh ? '松手立即刷新' : '继续下拉刷新'}
          </span>
        </div>
      )}

      {/* 吸顶横向分类标签栏（热门容器 + 6 分类单行平铺） */}
      <div
        className="nw-glass sticky top-[env(safe-area-inset-top)] z-20 -mx-4 px-4 py-2.5 border-b"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        <div ref={tabBarRef} className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
          {primaryTabs.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                data-active-pill={selected ? 'true' : undefined}
                onClick={() => setActiveTab(tab.id)}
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
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 站内搜索 + GitHub Docker 搜索 */}
      <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--nw-muted)' }}
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setGhState(null);
                }}
                placeholder="搜索站内容器项目或 GitHub Docker 仓库..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              />
            </div>

            {searchInput.trim() && (
              <button
                type="button"
                onClick={() => void handleGitHubSearch()}
                disabled={ghState?.loading}
                className="shrink-0 px-3 py-2 rounded-xl border text-xs font-medium disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                {ghState?.loading ? '搜索中' : '搜 GitHub'}
              </button>
            )}
          </div>

        {ghState && (
          <section
            className="rounded-2xl border p-3.5 space-y-2.5 text-xs"
            style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                GitHub 公开搜索：{ghState.query}
                {ghState.fromCache ? '（缓存）' : ''}
              </span>
              <button
                type="button"
                onClick={() => setGhState(null)}
                className="p-1 rounded border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={12} />
              </button>
            </div>

            {ghState.loading && (
              <p style={{ color: 'var(--nw-muted)' }}>正在检索 Docker / Compose 相关仓库...</p>
            )}

            {!ghState.loading && ghState.errorMsg && (
              <div className="space-y-2">
                <p style={{ color: 'var(--nw-muted)' }}>{ghState.errorMsg}</p>
                {ghState.fallbackUrl && (
                  <a
                    href={ghState.fallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium"
                    style={{
                      backgroundColor: 'var(--nw-card)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <span>前往 GitHub 网页搜索</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}

            {!ghState.loading && !ghState.errorMsg && ghState.items.length === 0 && (
              <p style={{ color: 'var(--nw-muted)' }}>未检索到相关 Docker 项目。</p>
            )}

            {!ghState.loading && ghState.items.length > 0 && (
              <div className="space-y-2">
                {ghState.items.map((hit) => {
                  const cid = `docker:gh:${hit.fullName}`;
                  const isFav = favKeys.has(cid);
                  return (
                    <div
                      key={hit.id}
                      className="rounded-xl border p-2.5 space-y-1.5"
                      style={{
                        backgroundColor: 'var(--nw-card)',
                        borderColor: 'var(--nw-border)'
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold truncate">{hit.fullName}</span>
                            {hit.assetKind === 'docker' && (
                              <span
                                className="px-1.5 py-0.5 rounded-full border text-xs"
                                style={{
                                  backgroundColor: 'var(--nw-gold-soft)',
                                  color: 'var(--nw-gold)',
                                  borderColor: 'var(--nw-gold-border)'
                                }}
                              >
                                含 Docker / Compose
                              </span>
                            )}
                          </div>
                          <p style={{ color: 'var(--nw-muted)' }}>{hit.description}</p>
                        </div>
                        <button
                          type="button"
                          aria-label="收藏 GitHub 项目"
                          onClick={() => handleToggleGhFav(hit)}
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium"
                          style={
                            isFav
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
                          <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
                          <span>{isFav ? '已收藏' : '收藏'}</span>
                        </button>
                      </div>
                      <div
                        className="flex items-center justify-between gap-2 pt-1"
                        style={{ color: 'var(--nw-muted)' }}
                      >
                        <span>
                          {hit.stars.toLocaleString()} 星标
                          {hit.updatedAt ? ` · ${formatRelativeTime(hit.updatedAt)}` : ''}
                        </span>
                        <a
                          href={hit.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 underline underline-offset-4"
                          style={{ color: 'var(--nw-text)' }}
                        >
                          <span>仓库主页</span>
                          <ExternalLink size={11} />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* 骨架屏 */}
      {loading && (
        <div className="space-y-2.5">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl border p-3.5 space-y-2 animate-pulse"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              <div className="h-4 w-1/3 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
              <div className="h-3 w-full rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
            </div>
          ))}
        </div>
      )}

      {/* 错误状态 */}
      {!loading && error && (
        <div
          className="rounded-2xl border p-5 text-center space-y-2.5"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <p className="text-sm font-medium">容器项目加载失败</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            {error}
          </p>
          <button
            type="button"
            onClick={() => void loadProjects(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            <RotateCcw size={13} />
            <span>重试</span>
          </button>
        </div>
      )}

      {/* 空状态 */}
      {!loading && !error && visibleProjects.length === 0 && (
        <div
          className="rounded-2xl border p-5 text-center space-y-2.5 text-xs"
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-muted)'
          }}
        >
          <p className="text-sm font-medium" style={{ color: 'var(--nw-text)' }}>
            {searchInput.trim()
              ? `站内未找到匹配「${searchInput.trim()}」的容器`
              : '该用途下暂无收录容器'}
          </p>
          {searchInput.trim() ? (
            <button
              type="button"
              onClick={() => void handleGitHubSearch()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold"
              style={{
                backgroundColor: 'var(--nw-gold)',
                color: 'var(--nw-gold-fg)'
              }}
            >
              <Search size={12} />
              <span>在 GitHub 搜索「{searchInput.trim()}」</span>
            </button>
          ) : (
            <p>更多热门容器将在后续管线同步后自动补齐。</p>
          )}
        </div>
      )}

      {/* 容器卡片列表（仅按拉取量排序，无拉取量沉底显示 —） */}
      {!loading && !error && visibleProjects.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--nw-muted)' }}>
            <span className="nw-num">共 {visibleProjects.length} 款开源容器</span>
            <span>按拉取量排序 · 无数据沉底</span>
          </div>
          {displayedProjects.map((project) => (
            <DockerCard
              key={project.canonicalId}
              project={project}
              isExpanded={expandedId === project.canonicalId}
              onToggleExpand={() =>
                setExpandedId((prev) =>
                  prev === project.canonicalId ? null : project.canonicalId
                )
              }
              isFav={favKeys.has(project.canonicalId)}
              favRecord={favMap.get(project.canonicalId)}
              isPopping={popId === project.canonicalId}
              onToggleFavorite={handleToggleFav}
              onCopy={(text, msg) => void copyText(text, msg)}
            />
          ))}
          <div ref={loadMoreRef} className="pt-1">
            {hasMoreProjects ? (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + DOCKER_PAGE_SIZE)}
                className="w-full py-2.5 rounded-2xl border text-xs font-medium"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                加载更多容器（已展示 {displayedProjects.length} / {visibleProjects.length} 款）
              </button>
            ) : (
              <p className="text-center py-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
                已展示全部 {visibleProjects.length} 款开源容器
              </p>
            )}
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 nw-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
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
