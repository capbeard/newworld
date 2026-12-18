import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react';
import {
  fetchDockerProjects,
  fetchSelfhostRoadmap,
  fetchSiteConfig,
  sortDockerByDualRank
} from '@/lib/data';

const CuratedServicesSection = lazy(() => import('./CuratedServicesSection'));
const OnboardingModal = lazy(() => import('./OnboardingModal'));
import { searchGitHubRepos, type GitHubRepoHit } from '@/lib/githubSearch';
import {
  STORAGE_CHANGE_EVENT,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  savePrefs,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  DIFFICULTY_LABELS,
  USE_CASE_META,
  type DockerProject,
  type GuideSummary,
  type SelfhostRoadmapResponse,
  type SiteConfig,
  type UseCaseId,
  type UserPrefs
} from '@/types/contract';

interface Props {
  guidesMap: Record<string, GuideSummary>;
}

type SelfhostTab = 'dual' | 'usecases' | 'roadmap';

const DOCKER_PAGE_SIZE = 20;

const USE_CASE_ORDER: UseCaseId[] = [
  'media',
  'proxy',
  'ai',
  'storage',
  'smarthome',
  'ops'
];

function formatCompactCount(num?: number): string | null {
  if (typeof num !== 'number' || num <= 0) return null;
  if (num >= 100000000) return `${(num / 100000000).toFixed(1)}亿`;
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  return num.toLocaleString();
}

function formatImageSize(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb < 1) return `${Math.round(bytes / 1024)} KB`;
  return `${mb.toFixed(1)} MB`;
}

export default function SelfhostHub({ guidesMap }: Props) {
  const [hydrated, setHydrated] = useState(false);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [projects, setProjects] = useState<DockerProject[]>([]);
  const [roadmap, setRoadmap] = useState<SelfhostRoadmapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<SelfhostTab>('dual');
  const [selectedUseCase, setSelectedUseCase] = useState<UseCaseId>('media');
  const [visibleCount, setVisibleCount] = useState<number>(DOCKER_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [favKeys, setFavKeys] = useState<Set<string>>(() => new Set());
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
    setPrefs(getPrefs());
    const keys = new Set<string>();
    for (const f of getFavorites()) {
      keys.add(f.canonicalId);
      keys.add(`${f.type}:${f.id}`);
    }
    setFavKeys(keys);
    setHydrated(true);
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
        const [cfg, res, roadmapRes] = await Promise.all([
          fetchSiteConfig(),
          fetchDockerProjects(bypassCache),
          fetchSelfhostRoadmap(bypassCache)
        ]);
        setSiteConfig(cfg);
        setProjects(res.items);
        if (roadmapRes) setRoadmap(roadmapRes);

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
          } else if (res.items.length > 0) {
            setExpandedId((prev) => prev ?? res.items[0].canonicalId);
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
      activeTab === 'usecases'
        ? projects.filter((p) => p.useCases.includes(selectedUseCase))
        : sortDockerByDualRank(projects);

    if (!debouncedQuery) return base;
    return base.filter(
      (p) =>
        p.name.toLowerCase().includes(debouncedQuery) ||
        p.summary.toLowerCase().includes(debouncedQuery) ||
        (p.dockerImage || '').toLowerCase().includes(debouncedQuery)
    );
  }, [projects, activeTab, selectedUseCase, debouncedQuery]);

  useEffect(() => {
    setVisibleCount(DOCKER_PAGE_SIZE);
  }, [activeTab, selectedUseCase, debouncedQuery]);

  const displayedProjects = useMemo(
    () => visibleProjects.slice(0, visibleCount),
    [visibleProjects, visibleCount]
  );
  const hasMoreProjects = activeTab !== 'roadmap' && visibleCount < visibleProjects.length;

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
    { id: 'dual', label: '双榜热门' },
    { id: 'usecases', label: '按用途' },
    { id: 'roadmap', label: '入门路线' }
  ];

  return (
    <div className="space-y-3">
      {/* 吸顶横向分类标签栏 */}
      <div
        className="nw-glass sticky top-0 z-20 -mx-4 px-4 py-2.5 border-b space-y-2"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
            {primaryTabs.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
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

          <button
            type="button"
            onClick={() => void loadProjects(true)}
            disabled={refreshing}
            aria-label="刷新容器列表"
            className="shrink-0 p-1.5 rounded-full border disabled:opacity-60"
            style={{
              backgroundColor: 'var(--nw-card)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-muted)'
            }}
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* 按用途 6 子类横向切换 */}
        {activeTab === 'usecases' && (
          <div className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
            {USE_CASE_ORDER.map((uc) => {
              const selected = uc === selectedUseCase;
              return (
                <button
                  key={uc}
                  type="button"
                  onClick={() => setSelectedUseCase(uc)}
                  className="shrink-0 px-3 py-1 rounded-full text-xs border transition-colors"
                  style={
                    selected
                      ? {
                          backgroundColor: 'var(--nw-gold-soft)',
                          color: 'var(--nw-gold)',
                          borderColor: 'var(--nw-gold-border)',
                          fontWeight: 600
                        }
                      : {
                          backgroundColor: 'var(--nw-card)',
                          color: 'var(--nw-muted)',
                          borderColor: 'var(--nw-border)'
                        }
                  }
                >
                  {USE_CASE_META[uc].label} · {useCaseCounts[uc]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 站内搜索 + GitHub Docker 搜索（入门路线页隐藏以保持聚焦） */}
      {activeTab !== 'roadmap' && (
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

          {!loading && !error && (
            <button
              type="button"
              onClick={() => setActiveTab('roadmap')}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-colors"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-gold-border)',
                color: 'var(--nw-text)'
              }}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                <Compass size={13} style={{ color: 'var(--nw-gold)' }} className="shrink-0" />
                <span className="truncate">
                  新手先看：选机 → 装系统 → 网络 → 备份 → 首个容器（5 步入门路线）
                </span>
              </span>
              <span className="shrink-0 font-medium" style={{ color: 'var(--nw-gold)' }}>
                查看 &rsaquo;
              </span>
            </button>
          )}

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
      )}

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

      {/* 独立入门路线视图（选机 → 装系统 → 网络 → 备份 → 首个容器） */}
      {!loading && !error && activeTab === 'roadmap' && (
        <div className="space-y-3">
          <div
            className="rounded-2xl border p-3.5 space-y-1.5"
            style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-gold-border)' }}
          >
            <div className="flex items-center gap-1.5 text-sm font-semibold">
              <Compass size={15} style={{ color: 'var(--nw-gold)' }} />
              <span>{roadmap?.title || '私服零基础五步入门路线'}</span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
              {roadmap?.subtitle ||
                '前置条件独立成线：选机 → 装系统 → 网络 → 备份 → 首个容器。旗舰教程由 AI 撰写，通用文档均标注外部出处与日期。'}
            </p>
          </div>

          {(roadmap?.steps || []).map((step) => (
            <section
              key={step.id}
              className="rounded-2xl border p-3.5 space-y-2.5"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold">{step.title}</h2>
                <p className="text-xs font-medium" style={{ color: 'var(--nw-gold)' }}>
                  {step.subtitle}
                </p>
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                {step.summary}
              </p>

              {step.checklist && step.checklist.length > 0 && (
                <ul className="space-y-1 text-xs" style={{ color: 'var(--nw-text)' }}>
                  {step.checklist.map((pt, i) => (
                    <li key={i} className="flex items-start gap-1.5 leading-relaxed">
                      <CheckCircle2
                        size={13}
                        className="shrink-0 mt-0.5"
                        style={{ color: 'var(--nw-gold)' }}
                      />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              )}

              {step.flagshipGuides && step.flagshipGuides.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-xs font-medium">站内旗舰教程</div>
                  {step.flagshipGuides.map((fg) => {
                    const gMeta = guidesMap[fg.slug];
                    return (
                      <a
                        key={fg.slug}
                        href={`/guides/${fg.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-colors"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <BookOpen
                              size={13}
                              style={{ color: 'var(--nw-gold)' }}
                              className="shrink-0"
                            />
                            <span className="font-medium truncate">{gMeta?.title || fg.title}</span>
                          </div>
                          <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                            {fg.originLabel} · 更新于 {gMeta?.updatedAt || fg.updatedAt}
                          </div>
                        </div>
                        <ChevronRight size={13} style={{ color: 'var(--nw-muted)' }} className="shrink-0" />
                      </a>
                    );
                  })}
                </div>
              )}

              {step.aggregatedDocs && step.aggregatedDocs.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-xs font-medium">外部通用教程聚合（保留来源与日期）</div>
                  {step.aggregatedDocs.map((doc) => {
                    const safeDocUrl = sanitizeHttpsUrl(doc.url);
                    if (!safeDocUrl) return null;
                    return (
                      <a
                        key={safeDocUrl}
                        href={safeDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block px-3 py-2 rounded-xl border text-xs space-y-0.5"
                        style={{
                          backgroundColor: 'var(--nw-bg)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium truncate">{doc.title}</span>
                          <ExternalLink size={12} className="shrink-0" style={{ color: 'var(--nw-muted)' }} />
                        </div>
                        <p className="leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                          {doc.summary}
                        </p>
                        <div style={{ color: 'var(--nw-muted)' }}>
                          来源：{doc.sourceName} · 日期：{doc.publishedDate}
                        </div>
                      </a>
                    );
                  })}
                </div>
              )}

              {step.aiPrompt && (
                <button
                  type="button"
                  onClick={() => void copyText(step.aiPrompt!, '已复制 AI 备份巡检提示词')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--nw-surface)',
                    borderColor: 'var(--nw-border)',
                    color: 'var(--nw-text)'
                  }}
                >
                  <Sparkles size={12} style={{ color: 'var(--nw-gold)' }} />
                  <span>复制 AI 备份规划提示词</span>
                </button>
              )}

              {step.ctaAction === 'dual' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('dual')}
                  className="w-full py-2 rounded-xl text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--nw-gold)',
                    color: 'var(--nw-gold-fg)'
                  }}
                >
                  {step.ctaLabel || '前往双榜挑第一个容器'}
                </button>
              )}
            </section>
          ))}

          <Suspense fallback={null}>
            <CuratedServicesSection services={siteConfig?.curatedServices} placement="selfhost" />
          </Suspense>
        </div>
      )}

      {/* 空状态 */}
      {!loading && !error && activeTab !== 'roadmap' && visibleProjects.length === 0 && (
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
            <p>更多双榜热门容器将在后续运营管线接通后自动补齐。</p>
          )}
        </div>
      )}

      {/* 容器卡片列表（仅保留 Compose / AI 部署词 / 避坑，彻底去掉底部教程链接） */}
      {!loading && !error && activeTab !== 'roadmap' && visibleProjects.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--nw-muted)' }}>
            <span>共 {visibleProjects.length} 款开源容器</span>
            <span>按双榜综合热度与官方镜像优先排序</span>
          </div>
          {displayedProjects.map((project) => {
            const isExpanded = expandedId === project.canonicalId;
            const isFav = favKeys.has(project.canonicalId);
            const safeRepoUrl = sanitizeHttpsUrl(project.githubRepo || project.repoUrl);
            const starsText = formatCompactCount(project.githubStars);
            const pullsText = formatCompactCount(project.dockerPulls);
            const imageSizeText = formatImageSize(project.imageSizeBytes);

            return (
              <article
                key={project.canonicalId}
                className="nw-card border p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    onClick={() =>
                      setExpandedId((prev) =>
                        prev === project.canonicalId ? null : project.canonicalId
                      )
                    }
                    className="min-w-0 flex-1 space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {project.useCases.map((uc) => {
                        const meta = USE_CASE_META[uc];
                        return (
                          <span
                            key={uc}
                            className="px-2 py-0.5 rounded-full text-xs font-medium border"
                            style={{
                              backgroundColor: meta.bg,
                              color: meta.fg,
                              borderColor: meta.border
                            }}
                          >
                            {meta.label}
                          </span>
                        );
                      })}
                      <h2 className="text-sm font-semibold">{project.name}</h2>
                      {project.isOfficialImage && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs border"
                          style={{
                            backgroundColor: 'var(--nw-surface)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
                          }}
                        >
                          <ShieldCheck size={11} />
                          <span>官方镜像</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                      {project.summary}
                    </p>
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={isFav ? '取消收藏容器' : '收藏容器'}
                      onClick={() => handleToggleFav(project)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${
                        popId === project.canonicalId ? 'nw-pop' : ''
                      }`}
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
                      <Bookmark size={12} fill={isFav ? 'currentColor' : 'none'} />
                      <span>{isFav ? '已收藏' : '收藏'}</span>
                    </button>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedId((prev) =>
                          prev === project.canonicalId ? null : project.canonicalId
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs"
                      style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                    >
                      <span>{isExpanded ? '收起' : '展开'}</span>
                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  </div>
                </div>

                {/* 双榜指标 + 难度 + AI 一句话部署词 */}
                <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                  <div
                    className="flex flex-wrap items-center gap-1.5 text-xs"
                    style={{ color: 'var(--nw-muted)' }}
                  >
                    <span
                      className="px-2 py-0.5 rounded border"
                      style={{ borderColor: 'var(--nw-border)' }}
                    >
                      难度：{DIFFICULTY_LABELS[project.difficulty]}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded border"
                      style={{ borderColor: 'var(--nw-border)' }}
                    >
                      GitHub {starsText ? `${starsText} 星` : '暂无数据'}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded border nw-num"
                      style={{ borderColor: 'var(--nw-border)' }}
                    >
                      Docker Hub 拉取 {pullsText || '暂无数据'}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded border nw-num"
                      style={{ borderColor: 'var(--nw-border)' }}
                    >
                      镜像体积 {imageSizeText || '见仓库'}
                    </span>
                    {project.dockerImage && (
                      <span
                        className="px-2 py-0.5 rounded border font-mono"
                        style={{ borderColor: 'var(--nw-border)' }}
                      >
                        {project.dockerImage}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        project.aiPrompt,
                        `已复制 ${project.name} AI 一句话部署词`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium shrink-0"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <Sparkles size={12} />
                    <span>复制 AI 部署词</span>
                  </button>
                </div>

                {/* 展开详情 */}
                {isExpanded && (
                  <div
                    className="pt-3 border-t space-y-3"
                    style={{ borderColor: 'var(--nw-border)' }}
                  >
                    {project.hardware && (
                      <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                        硬件建议：{project.hardware}
                      </div>
                    )}

                    <div
                      className="p-3 rounded-xl border space-y-1.5"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)'
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold">
                          一句话部署（复制发给 AI 助手直接开干）
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(project.aiPrompt, `已复制 ${project.name} AI 提示词`)
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs shrink-0"
                          style={{
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-text)'
                          }}
                        >
                          <Copy size={11} />
                          <span>复制</span>
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                        {project.aiPrompt}
                      </p>
                    </div>

                    {project.compose && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">docker-compose.yml</span>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                project.compose!,
                                `已复制 ${project.name} Compose 配置`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--nw-surface)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-text)'
                            }}
                          >
                            <Copy size={12} />
                            <span>复制 Compose</span>
                          </button>
                        </div>
                        <pre
                          className="p-3 rounded-xl border text-xs overflow-x-auto font-mono leading-relaxed"
                          style={{
                            backgroundColor: 'var(--nw-bg)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
                          }}
                        >
                          {project.compose}
                        </pre>
                      </div>
                    )}

                    {project.pitfalls && project.pitfalls.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-xs font-medium">避坑清单</div>
                        <ul
                          className="list-disc pl-4 space-y-1 text-xs"
                          style={{ color: 'var(--nw-muted)' }}
                        >
                          {project.pitfalls.map((tip, idx) => (
                            <li key={idx} className="leading-relaxed">
                              {tip}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {safeRepoUrl && (
                      <div
                        className="pt-2 border-t text-xs"
                        style={{ borderColor: 'var(--nw-border)' }}
                      >
                        <a
                          href={safeRepoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 underline underline-offset-4"
                          style={{ color: 'var(--nw-muted)' }}
                        >
                          <span>项目主页 / 仓库</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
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

      {hydrated && prefs.onboarding.selfhost === 'pending' && (
        <Suspense fallback={null}>
          <OnboardingModal
            flow="selfhost"
            siteConfig={siteConfig}
            onFinish={() => {
              savePrefs({ onboarding: { ...prefs.onboarding, selfhost: 'done' } });
              setActiveTab('dual');
            }}
            onSkip={() => {
              savePrefs({ onboarding: { ...prefs.onboarding, selfhost: 'skipped' } });
            }}
          />
        </Suspense>
      )}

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
