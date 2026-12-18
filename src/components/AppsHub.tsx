import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { detectCustomSourceKind, fetchAndParseAltSource } from '@/lib/altsource';
import { fetchEnhancements, fetchIosApps, fetchSiteConfig } from '@/lib/data';
import {
  STORAGE_CHANGE_EVENT,
  addCustomSource,
  getCustomSources,
  getFavorites,
  removeCustomSource,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  APP_CATEGORY_META,
  ENHANCEMENT_KIND_LABELS,
  type AppEntry,
  type Channel,
  type CustomSource,
  type EnhancementEntry,
  type SiteConfig
} from '@/types/contract';

type AppsTab = 'trending' | 'curated' | 'sources' | 'enhancements';

const CHANNEL_KIND_LABELS: Record<Channel['kind'], string> = {
  official: '官方发布',
  altsource: 'AltSource 源',
  post: '社区原帖'
};

const CHANNEL_STATUS_LABELS: Record<Channel['status'], string> = {
  ok: '最近检查可用',
  broken: '链接暂不可用',
  unknown: '状态待核验'
};

function formatBytesMb(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface SourceLoadState {
  loading: boolean;
  expanded: boolean;
  sourceName?: string;
  apps?: AppEntry[];
  errorMsg?: string;
}

export default function AppsHub() {
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [enhancements, setEnhancements] = useState<EnhancementEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppsTab>('trending');
  const [activeApp, setActiveApp] = useState<AppEntry | null>(null);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [favKeys, setFavKeys] = useState<Set<string>>(() => new Set());
  const [popId, setPopId] = useState<string | null>(null);
  const handledDeepLinkRef = useRef(false);

  const [customSources, setCustomSources] = useState<CustomSource[]>([]);
  const [sourceStates, setSourceStates] = useState<Record<string, SourceLoadState>>({});
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [addingSource, setAddingSource] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const syncLocalState = useCallback(() => {
    const keys = new Set<string>();
    for (const f of getFavorites()) {
      keys.add(f.canonicalId);
      keys.add(`${f.type}:${f.id}`);
    }
    setFavKeys(keys);
    const srcs = getCustomSources();
    setCustomSources(srcs);
    if (srcs.length === 0) {
      setAddFormOpen(true);
    }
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

  const loadData = useCallback(
    async (bypassCache = false) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [cfg, iosRes, enhRes] = await Promise.all([
          fetchSiteConfig(),
          fetchIosApps(bypassCache),
          fetchEnhancements(bypassCache).catch(() => ({
            version: 3,
            updatedAt: '',
            items: [] as EnhancementEntry[]
          }))
        ]);
        setSiteConfig(cfg);
        setApps(iosRes.items);
        setEnhancements(enhRes.items);

        if (!handledDeepLinkRef.current && typeof window !== 'undefined') {
          handledDeepLinkRef.current = true;
          const rawTarget = new URLSearchParams(window.location.search).get('app');
          if (rawTarget) {
            const normalized = rawTarget.includes(':') ? rawTarget : `ios:${rawTarget}`;
            const matched = iosRes.items.find(
              (a) => a.canonicalId === normalized || a.canonicalId === rawTarget
            );
            if (matched) {
              setActiveApp(matched);
              if (matched.featured) setActiveTab('curated');
            }
          }
        }
        if (bypassCache) showToast('已刷新应用与模块列表');
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载应用数据失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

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

  const trendingApps = useMemo(() => {
    return [...apps].sort((a, b) => {
      const starDiff = (b.stars ?? 0) - (a.stars ?? 0);
      if (starDiff !== 0) return starDiff;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
  }, [apps]);

  const curatedApps = useMemo(() => apps.filter((a) => a.featured), [apps]);

  const handleToggleFav = (e: React.MouseEvent, app: AppEntry) => {
    e.stopPropagation();
    const primaryUrl = sanitizeHttpsUrl(app.channels[0]?.url);
    const saved = toggleFavorite({
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      snapshot: {
        title: app.name,
        summary: app.summary,
        category: app.category,
        url: primaryUrl
      }
    });
    setPopId(app.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === app.canonicalId ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹（含离线快照）' : '已取消收藏');
  };

  const loadCustomJsonSource = async (src: CustomSource) => {
    setSourceStates((prev) => ({
      ...prev,
      [src.id]: { ...prev[src.id], loading: true, expanded: true, errorMsg: undefined }
    }));
    const parsed = await fetchAndParseAltSource(src.url);
    if (parsed.ok) {
      setSourceStates((prev) => ({
        ...prev,
        [src.id]: {
          loading: false,
          expanded: true,
          sourceName: parsed.sourceName,
          apps: parsed.apps
        }
      }));
      return parsed.apps.length;
    }
    setSourceStates((prev) => ({
      ...prev,
      [src.id]: {
        loading: false,
        expanded: true,
        errorMsg: parsed.message
      }
    }));
    return 0;
  };

  const handleAddSourceSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSourceError(null);
    const trimmed = sourceInput.trim();
    if (!trimmed) {
      setSourceError('请先粘贴源地址');
      return;
    }

    const res = addCustomSource(trimmed, { platform: 'ios' });
    if (!res.ok) {
      setSourceError(res.error);
      return;
    }

    setSourceInput('');
    const created = res.source;

    if (created.kind === 'telegram') {
      showToast(`已添加频道源 ${created.name}（点击可前往原频道浏览）`);
      return;
    }

    setAddingSource(true);
    const count = await loadCustomJsonSource(created);
    setAddingSource(false);
    if (count > 0) {
      showToast(`已添加软件源，解析出 ${count} 个应用`);
    } else {
      showToast('已保存源地址，可在下方复制或检查跨域限制');
    }
  };

  const renderAppCard = (app: AppEntry) => {
    const primary = app.channels[0];
    const catMeta = APP_CATEGORY_META[app.category] || APP_CATEGORY_META.other;
    const safeIcon = sanitizeHttpsUrl(app.iconUrl);
    const showIcon = Boolean(safeIcon && !failedIcons[app.canonicalId]);
    const isFav = favKeys.has(app.canonicalId);
    const timeSource = app.updatedAt || primary?.releasedAt || primary?.lastCheckedAt;

    return (
      <article
        key={app.canonicalId}
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            {showIcon ? (
              <img
                src={safeIcon}
                alt={app.name}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedIcons((prev) => ({ ...prev, [app.canonicalId]: true }))
                }
                className="w-10 h-10 rounded-xl border object-cover shrink-0"
                style={{ borderColor: 'var(--nw-border)' }}
              />
            ) : (
              <div
                className="w-10 h-10 rounded-xl border flex items-center justify-center text-sm font-bold shrink-0"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                {app.name.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-sm font-semibold">{app.name}</h2>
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
                {app.isOfficial && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-xs border"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }}
                  >
                    <ShieldCheck size={11} />
                    <span>官方</span>
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                {app.summary}
              </p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-1.5">
            <button
              type="button"
              aria-label={isFav ? '取消收藏应用' : '收藏应用'}
              onClick={(e) => handleToggleFav(e, app)}
              className={`p-1.5 rounded-lg border ${popId === app.canonicalId ? 'nw-pop' : ''}`}
              style={{
                borderColor: 'var(--nw-border)',
                color: isFav ? 'var(--nw-gold)' : 'var(--nw-muted)'
              }}
            >
              <Bookmark size={14} fill={isFav ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={() => setActiveApp(app)}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-sm transition-transform active:scale-95"
              style={{
                backgroundColor: 'var(--nw-gold)',
                color: 'var(--nw-gold-fg)'
              }}
            >
              获取
            </button>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs"
          style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
        >
          <span className="truncate">
            {primary
              ? `${primary.label}${primary.version ? ` v${primary.version}` : ''}`
              : '渠道信息'}
            {timeSource ? ` · 更新于 ${formatRelativeTime(timeSource)}` : ''}
          </span>

          {typeof app.stars === 'number' && app.stars > 0 && (
            <span>{app.stars.toLocaleString()} 星标</span>
          )}
        </div>
      </article>
    );
  };

  const tabOptions: Array<{ id: AppsTab; label: string }> = [
    { id: 'trending', label: '高星热门' },
    { id: 'curated', label: `${curatorName} 精选` },
    { id: 'sources', label: '我的软件源' },
    { id: 'enhancements', label: '功能增强' }
  ];

  return (
    <div className="space-y-3">
      {/* 吸顶横向分类标签栏 */}
      <div
        className="sticky top-0 z-20 -mx-3.5 px-3.5 py-2 border-b backdrop-blur-md flex items-center gap-2"
        style={{
          backgroundColor: 'var(--nw-nav-bg)',
          borderColor: 'var(--nw-border)'
        }}
      >
        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
          {tabOptions.map((tab) => {
            const selected = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="shrink-0 px-3 py-1.5 rounded-full text-xs transition-colors"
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
          onClick={() => void loadData(true)}
          disabled={refreshing}
          aria-label="刷新应用列表"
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

      {/* 加载与错误 */}
      {loading && (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border p-3.5 space-y-2 animate-pulse"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              <div className="h-4 w-1/2 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
              <div className="h-3 w-full rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          className="rounded-2xl border p-5 text-center space-y-2.5"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <p className="text-sm font-medium">应用列表加载失败</p>
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            {error}
          </p>
          <button
            type="button"
            onClick={() => void loadData(false)}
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

      {/* Tab 1: 高星热门 */}
      {!loading && !error && activeTab === 'trending' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--nw-muted)' }}>
            <span>共收录 {trendingApps.length} 款应用（按星标与更新时间排列）</span>
            <span>iOS 平台</span>
          </div>
          {trendingApps.map(renderAppCard)}
        </div>
      )}

      {/* Tab 2: 站长精选 */}
      {!loading && !error && activeTab === 'curated' && (
        <div className="space-y-2.5">
          <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            {curatorName} 亲测推荐（{curatedApps.length} 款）· 仅展示客观来源与检查时间
          </div>
          {curatedApps.length === 0 ? (
            <div
              className="rounded-2xl border p-5 text-center text-xs"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
            >
              暂无精选应用，可先查看「高星热门」或添加自定义软件源。
            </div>
          ) : (
            curatedApps.map(renderAppCard)
          )}
        </div>
      )}

      {/* Tab 3: 我的软件源 */}
      {!loading && !error && activeTab === 'sources' && (
        <div className="space-y-3">
          {customSources.length > 0 && (
            <div className="space-y-2.5">
              {customSources.map((src) => {
                const isTg = src.kind === 'telegram';
                const detected = detectCustomSourceKind(src.url);
                const st = sourceStates[src.id];

                return (
                  <div
                    key={src.id}
                    className="rounded-2xl border p-3.5 space-y-2.5"
                    style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--nw-surface)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
                          }}
                        >
                          {isTg ? <MessageSquare size={15} /> : <Package size={15} />}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold truncate">
                              {st?.sourceName || src.name}
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-full text-xs border"
                              style={{
                                backgroundColor: 'var(--nw-surface)',
                                borderColor: 'var(--nw-border)',
                                color: 'var(--nw-muted)'
                              }}
                            >
                              {isTg ? '频道动态 · 非直链源' : 'AltSource JSON'}
                            </span>
                          </div>
                          <p className="text-xs truncate" style={{ color: 'var(--nw-muted)' }}>
                            {src.url}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="复制源地址"
                          onClick={() => void copyText(src.url, '已复制源地址')}
                          className="p-1.5 rounded-lg border"
                          style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                        >
                          <Copy size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label="删除软件源"
                          onClick={() => {
                            removeCustomSource(src.id);
                            showToast('已删除该软件源');
                          }}
                          className="p-1.5 rounded-lg border"
                          style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {isTg ? (
                      <div
                        className="pt-2 border-t flex items-center justify-between gap-2 text-xs"
                        style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                      >
                        <span>附件下载请回 Telegram 原帖（不做中转镜像）</span>
                        <a
                          href={detected?.previewUrl || src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium"
                          style={{
                            backgroundColor: 'var(--nw-surface)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-text)'
                          }}
                        >
                          <span>打开频道</span>
                          <ExternalLink size={11} />
                        </a>
                      </div>
                    ) : (
                      <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--nw-border)' }}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span style={{ color: 'var(--nw-muted)' }}>
                            {st?.loading
                              ? '正在浏览器直连解析...'
                              : st?.apps
                                ? `已解析 ${st.apps.length} 个应用`
                                : '点击展开可浏览器直连解析应用列表'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (st?.apps || st?.errorMsg) {
                                setSourceStates((prev) => ({
                                  ...prev,
                                  [src.id]: { ...prev[src.id], expanded: !prev[src.id]?.expanded }
                                }));
                              } else {
                                void loadCustomJsonSource(src);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--nw-surface)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-text)'
                            }}
                          >
                            {st?.loading
                              ? '加载中'
                              : st?.apps || st?.errorMsg
                                ? st.expanded
                                  ? '收起'
                                  : '展开'
                                : '读取应用列表'}
                          </button>
                        </div>

                        {st?.expanded && st.errorMsg && (
                          <div
                            className="p-2.5 rounded-xl border text-xs space-y-2"
                            style={{
                              backgroundColor: 'var(--nw-surface)',
                              borderColor: 'var(--nw-border)'
                            }}
                          >
                            <p style={{ color: 'var(--nw-muted)' }}>{st.errorMsg}</p>
                            <button
                              type="button"
                              onClick={() => void copyText(src.url, '已复制源地址')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs"
                              style={{
                                backgroundColor: 'var(--nw-card)',
                                borderColor: 'var(--nw-border)',
                                color: 'var(--nw-text)'
                              }}
                            >
                              <Copy size={11} />
                              <span>一键复制源地址</span>
                            </button>
                          </div>
                        )}

                        {st?.expanded && st.apps && st.apps.length > 0 && (
                          <div className="space-y-2">
                            {st.apps.map((parsedApp) => (
                              <div
                                key={parsedApp.canonicalId}
                                className="rounded-xl border p-2.5 flex items-center justify-between gap-2 text-xs"
                                style={{
                                  backgroundColor: 'var(--nw-surface)',
                                  borderColor: 'var(--nw-border)'
                                }}
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold truncate">{parsedApp.name}</span>
                                    <span
                                      className="px-1.5 py-0.5 rounded-full border text-xs"
                                      style={{
                                        backgroundColor: APP_CATEGORY_META[parsedApp.category].bg,
                                        color: APP_CATEGORY_META[parsedApp.category].fg,
                                        borderColor: APP_CATEGORY_META[parsedApp.category].border
                                      }}
                                    >
                                      {APP_CATEGORY_META[parsedApp.category].label}
                                    </span>
                                  </div>
                                  <div className="truncate" style={{ color: 'var(--nw-muted)' }}>
                                    {parsedApp.latestVersion ? `v${parsedApp.latestVersion} · ` : ''}
                                    {parsedApp.summary}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setActiveApp(parsedApp)}
                                  className="shrink-0 px-3 py-1 rounded-full text-xs font-semibold"
                                  style={{
                                    backgroundColor: 'var(--nw-gold)',
                                    color: 'var(--nw-gold-fg)'
                                  }}
                                >
                                  获取
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 社区源添加表单（默认折叠，无源时自动展开，标「进阶」） */}
          <section
            className="rounded-2xl border p-3.5 space-y-2.5"
            style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
          >
            <button
              type="button"
              aria-expanded={addFormOpen}
              onClick={() => setAddFormOpen((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">添加社区源</span>
                  <span
                    className="px-2 py-0.5 rounded-full border text-xs"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }}
                  >
                    进阶
                  </span>
                </div>
                <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
                  支持 AltSource JSON 源或 Telegram 频道链接（https://）
                </p>
              </div>
              {addFormOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {addFormOpen && (
              <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--nw-border)' }}>
                <form noValidate onSubmit={handleAddSourceSubmit} className="flex gap-2">
                  <input
                    type="text"
                    inputMode="url"
                    value={sourceInput}
                    onChange={(e) => {
                      setSourceInput(e.target.value);
                      if (sourceError) setSourceError(null);
                    }}
                    placeholder="https://example.com/apps.json 或 https://t.me/channel"
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--nw-bg)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  />
                  <button
                    type="submit"
                    disabled={addingSource}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-medium disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <Plus size={13} />
                    <span>{addingSource ? '解析中' : '添加'}</span>
                  </button>
                </form>

                {sourceError && <p className="text-xs text-red-400">{sourceError}</p>}

                <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                  平台不内置第三方源，也不经过服务端代理。遇到不支持网页跨域的 JSON 源，可直接一键复制地址粘贴到你的签名工具中。
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 4: 功能增强 */}
      {!loading && !error && activeTab === 'enhancements' && (
        <div className="space-y-3">
          <div
            className="rounded-2xl border p-3.5 text-xs leading-relaxed space-y-1"
            style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
          >
            <div className="font-semibold">使用前提与合规说明</div>
            <p style={{ color: 'var(--nw-muted)' }}>
              需先安装 Surge / Loon / Quantumult X 等代理工具。本区仅收录开源明文的签到自动化、去广告规则与网络优化模块（绝不收录会员解锁或破解脚本），导入前请先查看开源源码，不作安全担保。
            </p>
          </div>

          {enhancements.length === 0 ? (
            <div
              className="rounded-2xl border p-5 text-center text-xs"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
            >
              暂无功能增强模块。
            </div>
          ) : (
            <div className="space-y-2.5">
              {enhancements.map((item) => {
                const safeModule = sanitizeHttpsUrl(item.moduleUrl);
                const safeRepo = sanitizeHttpsUrl(item.repoUrl);

                return (
                  <article
                    key={item.canonicalId}
                    className="rounded-2xl border p-3.5 space-y-2.5"
                    style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="px-2 py-0.5 rounded-full border text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--nw-surface)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-text)'
                            }}
                          >
                            {ENHANCEMENT_KIND_LABELS[item.kind]}
                          </span>
                          <h3 className="text-sm font-semibold">{item.name}</h3>
                        </div>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                          {item.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs" style={{ color: 'var(--nw-muted)' }}>
                      {item.tools.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded border"
                          style={{ borderColor: 'var(--nw-border)' }}
                        >
                          {t}
                        </span>
                      ))}
                      <span>· 更新于 {formatRelativeTime(item.updatedAt)}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {safeModule ? (
                        <button
                          type="button"
                          onClick={() => void copyText(safeModule, '已复制模块地址，可导入代理工具')}
                          className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border text-xs font-medium"
                          style={{
                            backgroundColor: 'var(--nw-surface)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-text)'
                          }}
                        >
                          <Sparkles size={12} />
                          <span>复制模块链接</span>
                        </button>
                      ) : (
                        <span />
                      )}

                      {safeRepo ? (
                        <a
                          href={safeRepo}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border text-xs font-medium"
                          style={{
                            backgroundColor: 'var(--nw-bg)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
                          }}
                        >
                          <span>审查源码</span>
                          <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 获取抽屉 */}
      {activeApp && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setActiveApp(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`获取 ${activeApp.name}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[84dvh] rounded-t-2xl border-t p-4 overflow-y-auto space-y-3 shadow-2xl"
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
              <div>
                <h3 className="text-sm font-semibold">获取 {activeApp.name}</h3>
                {activeApp.bundleId && (
                  <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--nw-muted)' }}>
                    {activeApp.bundleId}（应用唯一标识）
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="关闭获取窗口"
                onClick={() => setActiveApp(null)}
                className="shrink-0 p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
              客观说明：仅整理公开下载直链或原帖地址与检查时间，不代表对第三方包的安全担保。
            </p>

            <div className="space-y-2.5">
              {activeApp.channels.map((ch, idx) => {
                const safeUrl = sanitizeHttpsUrl(ch.url);
                const safeRelease = sanitizeHttpsUrl(ch.releaseUrl);
                const sizeMb = formatBytesMb(ch.sizeBytes);
                const isPostOnly = ch.kind === 'post' || ch.action === 'page';
                const isBroken = ch.status === 'broken';

                return (
                  <div
                    key={`${ch.label}-${idx}`}
                    className="rounded-xl border p-3 space-y-2 text-xs"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)'
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {idx === 0 ? '推荐 · ' : '备选 · '}
                        {CHANNEL_KIND_LABELS[ch.kind]}（{ch.label}）
                      </span>
                      <span style={{ color: 'var(--nw-muted)' }}>
                        {CHANNEL_STATUS_LABELS[ch.status]}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-3 gap-y-1" style={{ color: 'var(--nw-muted)' }}>
                      {ch.version && <span>版本 v{ch.version}</span>}
                      {sizeMb && <span>体积 {sizeMb}</span>}
                      <span>检查于 {formatRelativeTime(ch.lastCheckedAt)}</span>
                    </div>

                    {!safeUrl || isBroken ? (
                      <div style={{ color: 'var(--nw-muted)' }}>
                        {isBroken ? '该渠道最近检测不可用。' : '链接格式受限。'}
                      </div>
                    ) : isPostOnly ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl border font-medium"
                        style={{
                          backgroundColor: 'var(--nw-card)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <span>前往原帖查看</span>
                        <ExternalLink size={12} />
                      </a>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void copyText(safeUrl, `已复制 ${ch.label} 地址`)}
                          className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium"
                          style={{
                            backgroundColor: 'var(--nw-card)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-text)'
                          }}
                        >
                          <Copy size={12} />
                          <span>复制直链</span>
                        </button>
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1 py-2 rounded-xl font-semibold"
                          style={{
                            backgroundColor: idx === 0 ? 'var(--nw-gold)' : 'var(--nw-card)',
                            color: idx === 0 ? 'var(--nw-gold-fg)' : 'var(--nw-text)',
                            border: idx === 0 ? 'none' : '1px solid var(--nw-border)'
                          }}
                        >
                          <span>下载文件</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    )}

                    {safeRelease && (
                      <a
                        href={safeRelease}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 underline underline-offset-4"
                        style={{ color: 'var(--nw-muted)' }}
                      >
                        <span>查看发布说明</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 下载后怎么装三步简述 */}
            <div
              className="rounded-xl border p-3 space-y-2 text-xs"
              style={{ backgroundColor: 'var(--nw-bg)', borderColor: 'var(--nw-border)' }}
            >
              <div className="font-semibold">下载后怎么装（三步简述）</div>
              <ol className="list-decimal pl-4 space-y-1" style={{ color: 'var(--nw-muted)' }}>
                <li>下载得到的 `.ipa` 文件保存在手机「文件」App 中。</li>
                <li>用你的签名工具导入该 `.ipa`，签好自己的证书后点击安装。</li>
                <li>首次打开如提示未受信任，前往系统「设置 → 通用 → VPN 与设备管理」信任即可。</li>
              </ol>
              <div className="flex items-center gap-3 pt-1">
                <a
                  href="/guides/ios-signing-methods"
                  className="underline underline-offset-4"
                  style={{ color: 'var(--nw-text)' }}
                >
                  四种签名怎么选 &rsaquo;
                </a>
                <a
                  href="/guides/ios-sideload-first-steps"
                  className="underline underline-offset-4"
                  style={{ color: 'var(--nw-text)' }}
                >
                  完整安装入门 &rsaquo;
                </a>
              </div>
            </div>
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
