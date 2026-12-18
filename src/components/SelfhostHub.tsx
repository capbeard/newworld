import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { fetchDockerProjects, fetchSiteConfig } from '@/lib/data';
import { STORAGE_CHANGE_EVENT, getFavorites, toggleFavorite } from '@/lib/storage';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  DIFFICULTY_LABELS,
  USE_CASE_META,
  type DockerProject,
  type GuideSummary,
  type SiteConfig,
  type UseCaseId
} from '@/types/contract';

interface Props {
  guidesMap: Record<string, GuideSummary>;
}

type SelfhostTab = 'dual' | 'curated' | 'usecases';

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

export default function SelfhostHub({ guidesMap }: Props) {
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [projects, setProjects] = useState<DockerProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<SelfhostTab>('dual');
  const [selectedUseCase, setSelectedUseCase] = useState<UseCaseId>('media');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [favKeys, setFavKeys] = useState<Set<string>>(() => new Set());
  const [popId, setPopId] = useState<string | null>(null);
  const handledDeepLinkRef = useRef(false);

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
    setFavKeys(keys);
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

  const loadProjects = useCallback(
    async (bypassCache = false) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [cfg, res] = await Promise.all([
          fetchSiteConfig(),
          fetchDockerProjects(bypassCache)
        ]);
        setSiteConfig(cfg);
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

  const curatorName = siteConfig?.curatorName || 'capbeard';

  const visibleProjects = useMemo(() => {
    if (activeTab === 'curated') {
      return projects.filter((p) => p.featured);
    }
    if (activeTab === 'usecases') {
      return projects.filter((p) => p.useCases.includes(selectedUseCase));
    }
    return [...projects].sort((a, b) => {
      const scoreA = (a.githubStars ?? 0) + (a.dockerPulls ? 1000 : 0);
      const scoreB = (b.githubStars ?? 0) + (b.dockerPulls ? 1000 : 0);
      return scoreB - scoreA;
    });
  }, [projects, activeTab, selectedUseCase]);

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
    { id: 'curated', label: `${curatorName} 精选` },
    { id: 'usecases', label: '按用途' }
  ];

  return (
    <div className="space-y-3">
      {/* 吸顶横向分类标签栏 */}
      <div
        className="sticky top-0 z-20 -mx-3.5 px-3.5 py-2 border-b backdrop-blur-md space-y-2"
        style={{
          backgroundColor: 'var(--nw-nav-bg)',
          borderColor: 'var(--nw-border)'
        }}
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
                  {USE_CASE_META[uc].label}
                </button>
              );
            })}
          </div>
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
          className="rounded-2xl border p-5 text-center space-y-1.5 text-xs"
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-muted)'
          }}
        >
          <p className="text-sm font-medium" style={{ color: 'var(--nw-text)' }}>
            该用途下暂无收录容器
          </p>
          <p>更多双榜热门容器将在后续运营管线接通后自动补齐。</p>
        </div>
      )}

      {/* 容器卡片列表（教程挂在容器卡片上，不单独平铺） */}
      {!loading && !error && visibleProjects.length > 0 && (
        <div className="space-y-2.5">
          {visibleProjects.map((project) => {
            const isExpanded = expandedId === project.canonicalId;
            const isFav = favKeys.has(project.canonicalId);
            const safeRepoUrl = sanitizeHttpsUrl(project.githubRepo || project.repoUrl);
            const starsText = formatCompactCount(project.githubStars);
            const pullsText = formatCompactCount(project.dockerPulls);
            const attachedGuides = (project.guideSlugs || [])
              .map((slug) => guidesMap[slug])
              .filter(Boolean);

            return (
              <article
                key={project.canonicalId}
                className="rounded-2xl border p-3.5 space-y-2.5"
                style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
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
                      className={`p-1.5 rounded-lg border ${
                        popId === project.canonicalId ? 'nw-pop' : ''
                      }`}
                      style={{
                        borderColor: 'var(--nw-border)',
                        color: isFav ? 'var(--nw-gold)' : 'var(--nw-muted)'
                      }}
                    >
                      <Bookmark size={14} fill={isFav ? 'currentColor' : 'none'} />
                    </button>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedId((prev) =>
                          prev === project.canonicalId ? null : project.canonicalId
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs"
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
                    {starsText && (
                      <span
                        className="px-2 py-0.5 rounded border"
                        style={{ borderColor: 'var(--nw-border)' }}
                      >
                        GitHub {starsText} 星
                      </span>
                    )}
                    {pullsText && (
                      <span
                        className="px-2 py-0.5 rounded border"
                        style={{ borderColor: 'var(--nw-border)' }}
                      >
                        拉取 {pullsText}
                      </span>
                    )}
                    {!starsText && !pullsText && project.dockerImage && (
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

                {/* 挂在容器卡片上的附带教程 */}
                {attachedGuides.length > 0 && (
                  <div
                    className="pt-2 border-t space-y-1.5"
                    style={{ borderColor: 'var(--nw-border)' }}
                  >
                    {attachedGuides.map((g) => (
                      <a
                        key={g.slug}
                        href={`/guides/${g.slug}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs transition-colors"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <BookOpen size={13} style={{ color: 'var(--nw-gold)' }} className="shrink-0" />
                          <span className="truncate font-medium">附带教程：{g.title}</span>
                        </div>
                        <ChevronRight size={13} style={{ color: 'var(--nw-muted)' }} className="shrink-0" />
                      </a>
                    ))}
                  </div>
                )}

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
