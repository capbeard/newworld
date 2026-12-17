import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X
} from 'lucide-react';
import { fetchIosApps } from '@/lib/data';
import {
  STORAGE_CHANGE_EVENT,
  addCustomSource,
  getCustomSources,
  getFavorites,
  removeCustomSource,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { isSafeHttpsUrl, sanitizeHttpsUrl } from '@/lib/url';
import {
  APP_CATEGORY_META,
  type AppCategory,
  type AppEntry,
  type Channel,
  type CustomSource
} from '@/types/contract';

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

const APP_FILTER_OPTIONS: Array<{ id: 'all' | AppCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'tool', label: '工具' },
  { id: 'media', label: '影音' },
  { id: 'proxy', label: '网络工具' },
  { id: 'game', label: '游戏' },
  { id: 'other', label: '其他' }
];

function formatBytesMb(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SideloadHub() {
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showAllApps, setShowAllApps] = useState(false);
  const [allSearch, setAllSearch] = useState('');
  const [allCategory, setAllCategory] = useState<'all' | AppCategory>('all');

  const [activeApp, setActiveApp] = useState<AppEntry | null>(null);
  const handledDeepLinkRef = useRef(false);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [favAppIds, setFavAppIds] = useState<Set<string>>(() => new Set());
  const [popId, setPopId] = useState<string | null>(null);

  const [customSources, setCustomSources] = useState<CustomSource[]>([]);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [sourceTesting, setSourceTesting] = useState(false);
  const [sourcePreview, setSourcePreview] = useState<{
    url: string;
    ok: boolean;
    message: string;
    appNames?: string[];
  } | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2300);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const syncLocalState = useCallback(() => {
    setFavAppIds(new Set(getFavorites().filter((f) => f.type === 'app').map((f) => f.id)));
    setCustomSources(getCustomSources());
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

  const loadApps = useCallback(
    async (bypassCache = false) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetchIosApps(bypassCache);
        setApps(res.items);
        if (!handledDeepLinkRef.current && typeof window !== 'undefined') {
          handledDeepLinkRef.current = true;
          const targetId = new URLSearchParams(window.location.search).get('app');
          if (targetId) {
            const matched = res.items.find((a) => a.canonicalId === targetId);
            if (matched) {
              setActiveApp(matched);
              if (!matched.featured) {
                setShowAllApps(true);
              }
            }
          }
        }
        if (bypassCache) showToast('已刷新应用渠道索引');
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载侧载应用失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadApps(false);
  }, [loadApps]);

  const copyText = async (text: string, msg: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      showToast(msg);
    } catch {
      showToast('已生成地址，请手动复制');
    }
  };

  const featuredApps = useMemo(() => apps.filter((a) => a.featured), [apps]);

  const filteredAllApps = useMemo(() => {
    const q = allSearch.trim().toLowerCase();
    return apps.filter((app) => {
      if (allCategory !== 'all' && app.category !== allCategory) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.summary.toLowerCase().includes(q)
      );
    });
  }, [apps, allSearch, allCategory]);

  const handleToggleFav = (e: React.MouseEvent, app: AppEntry) => {
    e.stopPropagation();
    const primaryUrl = sanitizeHttpsUrl(app.channels[0]?.url);
    const saved = toggleFavorite({
      type: 'app',
      id: app.canonicalId,
      snapshot: {
        title: app.name,
        summary: app.summary,
        category: app.category,
        url: primaryUrl
      }
    });
    setPopId(app.canonicalId);
    setTimeout(() => setPopId((prev) => (prev === app.canonicalId ? null : prev)), 260);
    showToast(saved ? '已加入收藏夹（含本地快照）' : '已取消收藏');
  };

  const handleAddAndPreviewSource = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSourceError(null);
    setSourcePreview(null);

    const trimmed = sourceInput.trim();
    if (!isSafeHttpsUrl(trimmed)) {
      setSourceError('只允许添加 https:// 开头的源地址（已拦截不安全协议）');
      return;
    }

    const res = addCustomSource(trimmed);
    if (!res.ok) {
      setSourceError(res.error);
      return;
    }

    setSourceInput('');
    showToast('已保存到自填源，正在本地尝试读取...');
    setSourceTesting(true);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    try {
      const response = await fetch(trimmed, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = (await response.json()) as { apps?: Array<{ name?: unknown }> };
      const appNames = Array.isArray(json?.apps)
        ? json.apps
            .map((a) => (a && typeof a.name === 'string' ? a.name : ''))
            .filter(Boolean)
            .slice(0, 5)
        : [];
      if (appNames.length > 0) {
        setSourcePreview({
          url: trimmed,
          ok: true,
          message: `浏览器直连读取成功（共 ${json.apps?.length ?? appNames.length} 个条目），以下为只读预览：`,
          appNames
        });
      } else {
        setSourcePreview({
          url: trimmed,
          ok: false,
          message: '该源返回结构非标准 AltSource 应用列表，请一键复制源地址到常用工具中添加。'
        });
      }
    } catch {
      setSourcePreview({
        url: trimmed,
        ok: false,
        message: '该源不支持网页预览，请一键复制源地址到常用工具中添加。'
      });
    } finally {
      clearTimeout(timer);
      setSourceTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 第一层：小白精选（置顶） */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--nw-muted)' }}
            >
              小白精选（官方直链）
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
              仅展示客观来源与最近检查时间，不作任何额外担保
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadApps(true)}
            disabled={refreshing}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs disabled:opacity-60"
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

        {loading && (
          <div className="space-y-2.5">
            {[1, 2].map((i) => (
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
            <p className="text-sm font-medium">应用索引加载失败</p>
            <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
              {error}
            </p>
            <button
              type="button"
              onClick={() => void loadApps(false)}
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

        {!loading && !error && featuredApps.length === 0 && (
          <div
            className="rounded-2xl border p-5 text-center text-xs"
            style={{
              backgroundColor: 'var(--nw-card)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-muted)'
            }}
          >
            暂无精选直链条目，请展开下方全量聚合查看或稍后刷新。
          </div>
        )}

        {!loading && !error && featuredApps.length > 0 && (
          <div className="space-y-2.5">
            {featuredApps.map((app) => {
              const primary = app.channels[0];
              const catMeta = APP_CATEGORY_META[app.category] || APP_CATEGORY_META.other;
              const safeIcon = sanitizeHttpsUrl(app.iconUrl);
              const showIcon = Boolean(safeIcon && !failedIcons[app.canonicalId]);
              const isFav = favAppIds.has(app.canonicalId);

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
                        className={`p-1.5 rounded-lg border ${
                          popId === app.canonicalId ? 'nw-pop' : ''
                        }`}
                        style={{
                          borderColor: 'var(--nw-border)',
                          color: isFav ? 'var(--nw-gold)' : 'var(--nw-muted)'
                        }}
                      >
                        <Bookmark size={14} fill={isFav ? 'currentColor' : 'none'} />
                      </button>

                      {/* 金色主「获取」按钮 */}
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

                  {/* 客观来源状态与引导链接 */}
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs"
                    style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                  >
                    <span className="truncate">
                      {primary
                        ? `${CHANNEL_KIND_LABELS[primary.kind]} · ${primary.label}${
                            primary.version ? ` v${primary.version}` : ''
                          } · 检查于 ${formatRelativeTime(primary.lastCheckedAt)}`
                        : '暂无渠道信息'}
                    </span>

                    <a
                      href={`/guides/${app.guideSlug || 'ios-sideload-first-steps'}`}
                      className="shrink-0 font-medium underline underline-offset-4"
                      style={{ color: 'var(--nw-text)' }}
                    >
                      使用引导
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 第二层：全量聚合层（默认折叠） */}
      <section
        className="rounded-2xl border p-3.5 space-y-3"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <button
          type="button"
          aria-expanded={showAllApps}
          onClick={() => setShowAllApps((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="space-y-0.5">
            <div className="text-sm font-semibold">全量聚合与多渠道（{apps.length}）</div>
            <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
              面向爱好者 · 已按应用去重，包含官方源与 TG 社区原帖跳转
            </div>
          </div>
          <span
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs"
            style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
          >
            <span>{showAllApps ? '收起' : '展开'}</span>
            {showAllApps ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </span>
        </button>

        {showAllApps && (
          <div className="pt-2 border-t space-y-3" style={{ borderColor: 'var(--nw-border)' }}>
            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--nw-muted)' }}
              />
              <input
                type="search"
                value={allSearch}
                onChange={(e) => setAllSearch(e.target.value)}
                placeholder="搜索应用名称或用途..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--nw-bg)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
              {APP_FILTER_OPTIONS.map((opt) => {
                const selected = opt.id === allCategory;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAllCategory(opt.id)}
                    className="shrink-0 px-3 py-1 rounded-full text-xs transition-colors"
                    style={
                      selected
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

            {filteredAllApps.length === 0 ? (
              <div className="py-4 text-center text-xs" style={{ color: 'var(--nw-muted)' }}>
                暂无匹配的应用条目。
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredAllApps.map((app) => (
                  <div
                    key={app.canonicalId}
                    className="rounded-xl border p-3 space-y-2"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)'
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{app.name}</span>
                      <span className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                        {app.channels.length} 个渠道
                      </span>
                    </div>
                    <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                      {app.summary}
                    </p>

                    <div className="divide-y" style={{ borderColor: 'var(--nw-border)' }}>
                      {app.channels.map((ch, idx) => {
                        const safeUrl = sanitizeHttpsUrl(ch.url);
                        const isPostOnly = ch.kind === 'post' || ch.action === 'page';
                        const isBroken = ch.status === 'broken';

                        return (
                          <div
                            key={`${ch.label}-${idx}`}
                            className="py-2 flex items-center justify-between gap-2 text-xs"
                            style={{ borderColor: 'var(--nw-border)' }}
                          >
                            <div className="min-w-0">
                              <div className="font-medium truncate">
                                {CHANNEL_KIND_LABELS[ch.kind]} · {ch.label}
                              </div>
                              <div className="truncate" style={{ color: 'var(--nw-muted)' }}>
                                {ch.version ? `v${ch.version} · ` : ''}
                                {CHANNEL_STATUS_LABELS[ch.status]} ·{' '}
                                {formatRelativeTime(ch.lastCheckedAt)}
                              </div>
                            </div>

                            {!safeUrl || isBroken ? (
                              <span className="shrink-0" style={{ color: 'var(--nw-muted)' }}>
                                {isBroken ? '暂不可用' : '链接受限'}
                              </span>
                            ) : isPostOnly ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs"
                                style={{
                                  backgroundColor: 'var(--nw-card)',
                                  borderColor: 'var(--nw-border)',
                                  color: 'var(--nw-text)'
                                }}
                              >
                                <span>看原帖</span>
                                <ExternalLink size={11} />
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void copyText(safeUrl, `已复制 ${ch.label} 地址`)}
                                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs"
                                style={{
                                  backgroundColor: 'var(--nw-card)',
                                  borderColor: 'var(--nw-border)',
                                  color: 'var(--nw-text)'
                                }}
                              >
                                <Copy size={11} />
                                <span>复制地址</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 第三层：第三方社区源（浏览器端自填入口） */}
      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">第三方社区源（自填入口）</h2>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
            平台不内置第三方社区源。仅支持 https:// 地址，在本地浏览器直接尝试读取（严禁服务端中转）。
          </p>
        </div>

        <form onSubmit={handleAddAndPreviewSource} className="flex gap-2">
          <input
            type="text"
            inputMode="url"
            value={sourceInput}
            onChange={(e) => setSourceInput(e.target.value)}
            placeholder="https://example.com/source.json"
            className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border text-xs outline-none"
            style={{
              backgroundColor: 'var(--nw-bg)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          />
          <button
            type="submit"
            disabled={sourceTesting}
            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-medium disabled:opacity-60"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            <Plus size={13} />
            <span>{sourceTesting ? '读取中...' : '添加并预览'}</span>
          </button>
        </form>

        {sourceError && <p className="text-xs text-red-400">{sourceError}</p>}

        {sourcePreview && (
          <div
            className="p-3 rounded-xl border text-xs space-y-2"
            style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
          >
            <p className="leading-relaxed">{sourcePreview.message}</p>
            {sourcePreview.appNames && sourcePreview.appNames.length > 0 ? (
              <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--nw-muted)' }}>
                {sourcePreview.appNames.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            ) : (
              <button
                type="button"
                onClick={() => void copyText(sourcePreview.url, '已复制源地址')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium"
                style={{
                  backgroundColor: 'var(--nw-card)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                <Copy size={12} />
                <span>一键复制源地址</span>
              </button>
            )}
          </div>
        )}

        {customSources.length > 0 && (
          <div className="pt-2 border-t space-y-1" style={{ borderColor: 'var(--nw-border)' }}>
            <div className="text-xs font-medium">已保存的本地自填源（{customSources.length}）</div>
            <div className="divide-y" style={{ borderColor: 'var(--nw-border)' }}>
              {customSources.map((src) => (
                <div
                  key={src.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{src.name}</div>
                    <div className="truncate" style={{ color: 'var(--nw-muted)' }}>
                      {src.url}
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="复制自填源地址"
                      onClick={() => void copyText(src.url, '已复制源地址')}
                      className="p-1.5 rounded-lg border"
                      style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      type="button"
                      aria-label="删除自填源"
                      onClick={() => {
                        removeCustomSource(src.id);
                        showToast('已移除自填源');
                      }}
                      className="p-1.5 rounded-lg border"
                      style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 获取弹窗抽屉 */}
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
                    {activeApp.bundleId}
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

            <div className="flex flex-wrap gap-1.5 text-xs" style={{ color: 'var(--nw-muted)' }}>
              {activeApp.minIosVersion && (
                <span className="px-2 py-0.5 rounded border" style={{ borderColor: 'var(--nw-border)' }}>
                  iOS {activeApp.minIosVersion}+
                </span>
              )}
              {typeof activeApp.requiresComputer === 'boolean' && (
                <span className="px-2 py-0.5 rounded border" style={{ borderColor: 'var(--nw-border)' }}>
                  {activeApp.requiresComputer ? '首次需电脑配合' : '无需电脑'}
                </span>
              )}
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
              客观说明：仅整理开发者公开直链或原帖链接与可访问状态，不作额外主观担保。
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
                        {idx === 0 ? '默认推荐 · ' : '备选 · '}
                        {CHANNEL_KIND_LABELS[ch.kind]}（{ch.label}）
                      </span>
                      <span style={{ color: 'var(--nw-muted)' }}>
                        {CHANNEL_STATUS_LABELS[ch.status]}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-3 gap-y-1" style={{ color: 'var(--nw-muted)' }}>
                      {ch.version && <span>版本 v{ch.version}</span>}
                      {sizeMb && <span>体积 {sizeMb}</span>}
                      {ch.releasedAt && <span>发布于 {formatRelativeTime(ch.releasedAt)}</span>}
                      <span>检查于 {formatRelativeTime(ch.lastCheckedAt)}</span>
                    </div>

                    {ch.sha256 && (
                      <div className="font-mono break-all" style={{ color: 'var(--nw-muted)' }}>
                        SHA256（仅校验文件完整性）：{ch.sha256}
                      </div>
                    )}

                    {!safeUrl || isBroken ? (
                      <div style={{ color: 'var(--nw-muted)' }}>
                        {isBroken ? '该渠道最近检测不可用，已禁用直链操作。' : '该地址不符合 https:// 规范。'}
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
                          <span>{ch.action === 'repo' ? '复制源地址' : '复制直链'}</span>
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
                          <span>{ch.action === 'repo' ? '打开源地址' : '下载文件'}</span>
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
                        <span>查看官方 Release 说明</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {activeApp.guideSlug && (
              <a
                href={`/guides/${activeApp.guideSlug}`}
                className="block w-full py-2 rounded-xl border text-center text-xs font-medium"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                查看图文使用引导
              </a>
            )}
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
