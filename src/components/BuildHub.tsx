import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Sparkles
} from 'lucide-react';
import { fetchDockerProjects } from '@/lib/data';
import { STORAGE_CHANGE_EVENT, getFavorites, toggleFavorite } from '@/lib/storage';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  DIFFICULTY_LABELS,
  FEED_CATEGORY_META,
  type DockerProject,
  type GuideSummary,
  type ProjectCategory
} from '@/types/contract';

interface Props {
  guides: GuideSummary[];
}

const DOCKER_SCENES: Array<{ id: 'all' | ProjectCategory; label: string }> = [
  { id: 'all', label: '全部场景' },
  { id: 'media', label: '影视' },
  { id: 'selfhost', label: '自建' },
  { id: 'proxy', label: '代理' },
  { id: 'game', label: '游戏' }
];

export default function BuildHub({ guides }: Props) {
  const [projects, setProjects] = useState<DockerProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedScene, setSelectedScene] = useState<'all' | ProjectCategory>('all');
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [favGuideIds, setFavGuideIds] = useState<Set<string>>(() => new Set());
  const [favDockerIds, setFavDockerIds] = useState<Set<string>>(() => new Set());
  const [popKey, setPopKey] = useState<string | null>(null);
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
    const all = getFavorites();
    setFavGuideIds(new Set(all.filter((f) => f.type === 'guide').map((f) => f.id)));
    setFavDockerIds(new Set(all.filter((f) => f.type === 'docker').map((f) => f.id)));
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
        const res = await fetchDockerProjects(bypassCache);
        setProjects(res.items);
        if (res.items.length > 0) {
          setExpandedProjectId((prev) => prev ?? res.items[0].id);
        }
        if (bypassCache) showToast('已刷新 Docker 推荐列表');
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载 Docker 项目失败');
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

  const heroGuide = useMemo(() => {
    return guides.find((g) => g.featured) ?? guides[0] ?? null;
  }, [guides]);

  const otherGuides = useMemo(() => {
    if (!heroGuide) return [];
    return guides.filter((g) => g.slug !== heroGuide.slug);
  }, [guides, heroGuide]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => selectedScene === 'all' || p.category === selectedScene);
  }, [projects, selectedScene]);

  const handleToggleGuideFav = (guide: GuideSummary) => {
    const saved = toggleFavorite({
      type: 'guide',
      id: guide.slug,
      snapshot: {
        title: guide.title,
        summary: guide.summary,
        category: guide.category
      }
    });
    const key = `guide-${guide.slug}`;
    setPopKey(key);
    setTimeout(() => setPopKey((prev) => (prev === key ? null : prev)), 260);
    showToast(saved ? '已收藏该教程' : '已取消收藏');
  };

  const handleToggleDockerFav = (project: DockerProject) => {
    const saved = toggleFavorite({
      type: 'docker',
      id: project.id,
      snapshot: {
        title: project.name,
        summary: project.summary,
        category: project.category,
        url: sanitizeHttpsUrl(project.repoUrl)
      }
    });
    const key = `docker-${project.id}`;
    setPopKey(key);
    setTimeout(() => setPopKey((prev) => (prev === key ? null : prev)), 260);
    showToast(saved ? '已收藏该项目' : '已取消收藏');
  };

  return (
    <div className="space-y-4">
      {/* 顶部标杆教程蓝金渐变大卡 */}
      {heroGuide ? (
        <section
          className="relative overflow-hidden rounded-2xl border p-4 space-y-3"
          style={{ background: 'var(--nw-hero)', borderColor: 'var(--nw-gold-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border"
                style={{
                  backgroundColor: 'var(--nw-gold-soft)',
                  color: 'var(--nw-gold)',
                  borderColor: 'var(--nw-gold-border)'
                }}
              >
                标杆实录
              </span>
              <span className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                {DIFFICULTY_LABELS[heroGuide.difficulty]} · 约 {heroGuide.minutes} 分钟
              </span>
            </div>

            <button
              type="button"
              aria-label={favGuideIds.has(heroGuide.slug) ? '取消收藏教程' : '收藏教程'}
              onClick={() => handleToggleGuideFav(heroGuide)}
              className={`p-1.5 rounded-lg border transition-colors ${
                popKey === `guide-${heroGuide.slug}` ? 'nw-pop' : ''
              }`}
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: favGuideIds.has(heroGuide.slug) ? 'var(--nw-gold)' : 'var(--nw-muted)'
              }}
            >
              <Bookmark
                size={14}
                fill={favGuideIds.has(heroGuide.slug) ? 'currentColor' : 'none'}
              />
            </button>
          </div>

          <a href={`/guides/${heroGuide.slug}`} className="block space-y-1.5 group">
            <h1 className="text-base font-semibold leading-snug">{heroGuide.title}</h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
              {heroGuide.summary}
            </p>
          </a>

          <div
            className="flex items-center justify-between gap-2 pt-2.5 border-t text-xs"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            {heroGuide.aiPrompt ? (
              <button
                type="button"
                onClick={() =>
                  void copyText(heroGuide.aiPrompt!, '已复制教程「AI 一句话部署词」')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-medium"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                <Sparkles size={13} />
                <span>复制 AI 部署词</span>
              </button>
            ) : (
              <span style={{ color: 'var(--nw-muted)' }}>更新于 {heroGuide.updatedAt}</span>
            )}

            <a
              href={`/guides/${heroGuide.slug}`}
              className="inline-flex items-center gap-0.5 font-medium py-1.5"
              style={{ color: 'var(--nw-gold)' }}
            >
              <span>打开教程</span>
              <ChevronRight size={14} />
            </a>
          </div>
        </section>
      ) : (
        <section
          className="rounded-2xl border p-4 text-center text-xs"
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-muted)'
          }}
        >
          暂无已发布教程，后续将上线飞牛 + Emby 标杆实录。
        </section>
      )}

      {/* 其余教程列表（如有） */}
      {otherGuides.length > 0 && (
        <section className="space-y-2">
          <h2
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--nw-muted)' }}
          >
            更多实操教程
          </h2>
          <div className="space-y-2">
            {otherGuides.map((g) => (
              <div
                key={g.slug}
                className="rounded-2xl border p-3.5 space-y-2"
                style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-medium border"
                    style={{
                      backgroundColor: FEED_CATEGORY_META[g.category].bg,
                      color: FEED_CATEGORY_META[g.category].fg,
                      borderColor: FEED_CATEGORY_META[g.category].border
                    }}
                  >
                    {FEED_CATEGORY_META[g.category].label}
                  </span>
                  <span className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                    {DIFFICULTY_LABELS[g.difficulty]} · {g.minutes} 分钟
                  </span>
                </div>
                <a href={`/guides/${g.slug}`} className="block space-y-1">
                  <h3 className="text-sm font-semibold">{g.title}</h3>
                  <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                    {g.summary}
                  </p>
                </a>
                {g.aiPrompt && (
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => void copyText(g.aiPrompt!, '已复制 AI 部署词')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <Copy size={12} />
                      <span>复制 AI 部署词</span>
                    </button>
                    <a
                      href={`/guides/${g.slug}`}
                      className="text-xs font-medium"
                      style={{ color: 'var(--nw-text)' }}
                    >
                      查看全文 &rsaquo;
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 下方 Docker 按场景推荐列表 */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--nw-muted)' }}
          >
            Docker 按场景推荐
          </h2>
          <button
            type="button"
            onClick={() => void loadProjects(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs disabled:opacity-60"
            style={{
              backgroundColor: 'var(--nw-card)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-muted)'
            }}
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            <span>刷新</span>
          </button>
        </div>

        {/* 场景筛选胶囊 */}
        <div className="flex items-center gap-2 overflow-x-auto nw-scroll-hide py-0.5">
          {DOCKER_SCENES.map((scene) => {
            const selected = scene.id === selectedScene;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => setSelectedScene(scene.id)}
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
                {scene.label}
              </button>
            );
          })}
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
            <p className="text-sm font-medium">Docker 推荐加载失败</p>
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
        {!loading && !error && filteredProjects.length === 0 && (
          <div
            className="rounded-2xl border p-5 text-center text-xs"
            style={{
              backgroundColor: 'var(--nw-card)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-muted)'
            }}
          >
            该场景下暂时还没有推荐项目，可切换「全部场景」查看。
          </div>
        )}

        {/* Docker 项目卡片 */}
        {!loading && !error && filteredProjects.length > 0 && (
          <div className="space-y-2.5">
            {filteredProjects.map((project) => {
              const catMeta = FEED_CATEGORY_META[project.category];
              const isExpanded = expandedProjectId === project.id;
              const isFav = favDockerIds.has(project.id);
              const safeRepoUrl = sanitizeHttpsUrl(project.repoUrl);

              return (
                <article
                  key={project.id}
                  className="rounded-2xl border p-3.5 space-y-2.5"
                  style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      onClick={() =>
                        setExpandedProjectId((prev) => (prev === project.id ? null : project.id))
                      }
                      className="min-w-0 flex-1 space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="px-2 py-0.5 rounded-full text-xs font-medium border"
                          style={{
                            backgroundColor: catMeta.bg,
                            color: catMeta.fg,
                            borderColor: catMeta.border
                          }}
                        >
                          {catMeta.label}
                        </span>
                        <h3 className="text-sm font-semibold">{project.name}</h3>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                        {project.summary}
                      </p>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={isFav ? '取消收藏项目' : '收藏项目'}
                        onClick={() => handleToggleDockerFav(project)}
                        className={`p-1.5 rounded-lg border ${
                          popKey === `docker-${project.id}` ? 'nw-pop' : ''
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
                          setExpandedProjectId((prev) =>
                            prev === project.id ? null : project.id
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

                  {/* 难度 + 硬件 + AI 部署词快捷复制 */}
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
                      {project.hardware && (
                        <span
                          className="px-2 py-0.5 rounded border"
                          style={{ borderColor: 'var(--nw-border)' }}
                        >
                          {project.hardware}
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
                      {/* AI 一句话部署提示词 */}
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
                        <p
                          className="text-xs leading-relaxed"
                          style={{ color: 'var(--nw-muted)' }}
                        >
                          {project.aiPrompt}
                        </p>
                      </div>

                      {/* Docker Compose */}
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

                      {/* 避坑清单 */}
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

                      {/* 关联链接 */}
                      <div
                        className="flex items-center justify-between gap-2 pt-2 border-t text-xs"
                        style={{ borderColor: 'var(--nw-border)' }}
                      >
                        {safeRepoUrl ? (
                          <a
                            href={safeRepoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 underline underline-offset-4"
                            style={{ color: 'var(--nw-muted)' }}
                          >
                            <span>项目主页</span>
                            <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span />
                        )}

                        {project.guideSlug && (
                          <a
                            href={`/guides/${project.guideSlug}`}
                            className="inline-flex items-center gap-0.5 font-medium"
                            style={{ color: 'var(--nw-text)' }}
                          >
                            <span>查看完整教程</span>
                            <ChevronRight size={13} />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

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
