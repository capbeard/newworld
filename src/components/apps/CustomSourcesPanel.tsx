import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MessageSquare,
  Package,
  Plus,
  Trash2
} from 'lucide-react';
import { detectCustomSourceKind, fetchAndParseAltSource } from '@/lib/altsource';
import { addCustomSource, isAppFavorited, removeCustomSource } from '@/lib/storage';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  APP_CATEGORY_META,
  type AppEntry,
  type CustomSource,
  type FavoriteRecord,
  type SiteConfig
} from '@/types/contract';

interface SourceLoadState {
  loading: boolean;
  expanded: boolean;
  sourceName?: string;
  apps?: AppEntry[];
  errorMsg?: string;
}

interface Props {
  platform: 'ios' | 'android';
  siteConfig: SiteConfig | null;
  customSources: CustomSource[];
  favorites: FavoriteRecord[];
  onSelectApp: (app: AppEntry) => void;
  onToggleFavorite: (e: React.MouseEvent, app: AppEntry) => void;
  onCopy: (text: string, msg: string) => void;
  onToast: (msg: string) => void;
}

export default function CustomSourcesPanel({
  platform,
  siteConfig,
  customSources,
  favorites,
  onSelectApp,
  onToggleFavorite,
  onCopy,
  onToast
}: Props) {
  const [sourceStates, setSourceStates] = useState<Record<string, SourceLoadState>>({});
  const [selectedPresets, setSelectedPresets] = useState<Record<string, boolean>>({});
  const [addingPresets, setAddingPresets] = useState(false);
  const [addFormOpen, setAddFormOpen] = useState(() => customSources.length === 0);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [addingSource, setAddingSource] = useState(false);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const autoLoadedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (customSources.length === 0) {
      setAddFormOpen(true);
    }
  }, [customSources.length]);

  const presetList = useMemo(() => {
    return (siteConfig?.presetSources || []).filter((p) => p.platform === platform);
  }, [siteConfig, platform]);

  const existingSourceUrls = useMemo(() => {
    return new Set(customSources.map((s) => s.url));
  }, [customSources]);

  const loadCustomJsonSource = useCallback(async (src: CustomSource) => {
    setSourceStates((prev) => ({
      ...prev,
      [src.id]: { ...prev[src.id], loading: true, expanded: true, errorMsg: undefined }
    }));
    const parsed = await fetchAndParseAltSource(src.url, platform);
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
  }, [platform]);

  useEffect(() => {
    for (const src of customSources) {
      if (src.kind === 'telegram') continue;
      if (autoLoadedIdsRef.current.has(src.id)) continue;
      autoLoadedIdsRef.current.add(src.id);
      void loadCustomJsonSource(src);
    }
  }, [customSources, loadCustomJsonSource]);

  const handleAddCheckedPresets = async () => {
    const checked = presetList.filter(
      (p) => selectedPresets[p.id] && !existingSourceUrls.has(p.url)
    );
    if (checked.length === 0) {
      onToast('请先勾选尚未添加的公开推荐源');
      return;
    }
    setAddingPresets(true);
    let addedCount = 0;
    const createdSources: CustomSource[] = [];
    for (const preset of checked) {
      const res = addCustomSource(preset.url, {
        name: preset.name,
        platform: preset.platform
      });
      if (res.ok) {
        addedCount += 1;
        createdSources.push(res.source);
      }
    }
    setSelectedPresets({});
    await Promise.all(createdSources.map((src) => loadCustomJsonSource(src)));
    setAddingPresets(false);
    onToast(`已添加 ${addedCount} 个推荐公开软件源`);
  };

  const handleAddSourceSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSourceError(null);
    const trimmed = sourceInput.trim();
    if (!trimmed) {
      setSourceError('请先粘贴源地址');
      return;
    }

    const res = addCustomSource(trimmed, { platform });
    if (!res.ok) {
      setSourceError(res.error);
      return;
    }

    setSourceInput('');
    const created = res.source;

    if (created.kind === 'telegram') {
      onToast(`已添加频道源 ${created.name}（点击可前往原频道浏览）`);
      return;
    }

    setAddingSource(true);
    const count = await loadCustomJsonSource(created);
    setAddingSource(false);
    if (count > 0) {
      onToast(`已添加软件源，解析出 ${count} 个应用`);
    } else {
      onToast('已保存源地址，可在下方复制或检查跨域限制');
    }
  };

  return (
    <div className="space-y-3">
      {customSources.length === 0 ? (
        <div
          className="rounded-2xl border p-4 space-y-2 text-xs"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">暂未添加自定义软件源</span>
            <a
              href="/me?submenu=sources"
              className="shrink-0 font-medium underline underline-offset-4"
              style={{ color: 'var(--nw-gold)' }}
            >
              去「我的」管理源 &rsaquo;
            </a>
          </div>
          <p style={{ color: 'var(--nw-muted)' }}>
            可直接勾选下方推荐公开源一键添加并自动展开，或跳转到「我的 → 软件源」统一管理。
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {customSources.map((src) => {
            const isTg = src.kind === 'telegram';
            const detected = detectCustomSourceKind(src.url);
            const st = sourceStates[src.id];

            return (
              <div
                key={src.id}
                aria-expanded={!isTg ? Boolean(st?.expanded) : undefined}
                onClick={(e) => {
                  if (isTg) return;
                  if (
                    (e.target as HTMLElement | null)?.closest(
                      'a, button, input, [data-nested-app-card]'
                    )
                  ) {
                    return;
                  }
                  if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                    return;
                  }
                  if (st?.apps || st?.errorMsg) {
                    setSourceStates((prev) => ({
                      ...prev,
                      [src.id]: { ...prev[src.id], expanded: !prev[src.id]?.expanded }
                    }));
                  } else if (!st?.loading) {
                    void loadCustomJsonSource(src);
                  }
                }}
                className={`rounded-2xl border p-3.5 space-y-2.5 ${!isTg ? 'cursor-pointer' : ''}`}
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
                          {isTg
                            ? '频道动态 · 非直链源'
                            : src.kind === 'fdroid'
                              ? 'F-Droid JSON'
                              : platform === 'android'
                                ? '新世界 / F-Droid JSON'
                                : 'AltSource JSON'}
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
                      onClick={() => onCopy(src.url, '已复制源地址')}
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
                        onToast('已删除该软件源');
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
                            ? `已解析 ${st.apps.length} 个应用 · 点击卡片${st.expanded ? '收起' : '展开'}`
                            : st?.errorMsg
                              ? `解析异常 · 点击卡片${st.expanded ? '收起' : '查看详情'}`
                              : '点击卡片解析并展开应用列表'}
                      </span>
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
                          onClick={() => onCopy(src.url, '已复制源地址')}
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
                        {st.apps.map((parsedApp) => {
                          const safeIcon = sanitizeHttpsUrl(parsedApp.iconUrl);
                          const showIcon = Boolean(safeIcon && !failedIcons[parsedApp.canonicalId]);
                          const isFav = isAppFavorited(favorites, {
                            canonicalId: parsedApp.canonicalId,
                            name: parsedApp.name,
                            url: sanitizeHttpsUrl(parsedApp.channels[0]?.url)
                          });
                          return (
                            <div
                              key={parsedApp.canonicalId}
                              data-nested-app-card="true"
                              className="rounded-xl border p-2.5 flex items-center justify-between gap-2 text-xs"
                              style={{
                                backgroundColor: 'var(--nw-surface)',
                                borderColor: 'var(--nw-border)'
                              }}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {showIcon ? (
                                  <img
                                    src={safeIcon}
                                    alt={parsedApp.name}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedIcons((prev) => ({
                                        ...prev,
                                        [parsedApp.canonicalId]: true
                                      }))
                                    }
                                    className="w-9 h-9 rounded-xl border object-cover shrink-0"
                                    style={{
                                      borderColor: 'var(--nw-border)',
                                      backgroundColor: 'var(--nw-card)'
                                    }}
                                  />
                                ) : (
                                  <div
                                    className="w-9 h-9 rounded-xl border flex items-center justify-center text-xs font-bold shrink-0"
                                    style={{
                                      backgroundColor: 'var(--nw-card)',
                                      borderColor: 'var(--nw-border)',
                                      color: 'var(--nw-text)'
                                    }}
                                  >
                                    {parsedApp.name.slice(0, 1).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0 space-y-0.5 flex-1">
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
                                    {parsedApp.latestVersion
                                      ? `版本 ${/^v/i.test(parsedApp.latestVersion) ? parsedApp.latestVersion : `v${parsedApp.latestVersion}`} · `
                                      : ''}
                                    {parsedApp.summary}
                                  </div>
                                </div>
                              </div>
                              <div className="shrink-0 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label={isFav ? `取消收藏 ${parsedApp.name}` : `收藏 ${parsedApp.name}`}
                                  onClick={(e) => onToggleFavorite(e, parsedApp)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-medium transition-colors"
                                  style={
                                    isFav
                                      ? {
                                          backgroundColor: 'var(--nw-gold-soft)',
                                          borderColor: 'var(--nw-gold-border)',
                                          color: 'var(--nw-gold)'
                                        }
                                      : {
                                          backgroundColor: 'var(--nw-card)',
                                          borderColor: 'var(--nw-border)',
                                          color: 'var(--nw-text)'
                                        }
                                  }
                                >
                                  <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
                                  <span>{isFav ? '已收藏' : '收藏'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSelectApp(parsedApp)}
                                  className="px-3 py-1 rounded-full text-xs font-semibold"
                                  style={{
                                    backgroundColor: 'var(--nw-gold)',
                                    color: 'var(--nw-gold-fg)'
                                  }}
                                >
                                  获取
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 公开推荐源预设勾选添加（零私有内网地址） */}
      {presetList.length > 0 && (
        <section
          className="rounded-2xl border p-3.5 space-y-2.5"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold">推荐公开软件源（勾选添加）</h3>
            <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
              仅预置 GitHub 公开仓库标准软件源，勾选后一键添加并解析列表
            </p>
          </div>
          <div className="space-y-2">
            {presetList.map((preset) => {
              const alreadyAdded = existingSourceUrls.has(preset.url);
              const checked = Boolean(selectedPresets[preset.id]);
              return (
                <label
                  key={preset.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs ${
                    alreadyAdded ? 'opacity-60' : 'cursor-pointer'
                  }`}
                  style={{
                    backgroundColor: 'var(--nw-surface)',
                    borderColor: checked ? 'var(--nw-gold-border)' : 'var(--nw-border)'
                  }}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={alreadyAdded || checked}
                    disabled={alreadyAdded}
                    onClick={() =>
                      setSelectedPresets((prev) => ({
                        ...prev,
                        [preset.id]: !prev[preset.id]
                      }))
                    }
                    className="mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0"
                    style={
                      alreadyAdded || checked
                        ? {
                            backgroundColor: 'var(--nw-gold)',
                            borderColor: 'var(--nw-gold)',
                            color: 'var(--nw-gold-fg)'
                          }
                        : {
                            backgroundColor: 'var(--nw-bg)',
                            borderColor: 'var(--nw-border)'
                          }
                    }
                  >
                    {(alreadyAdded || checked) && <Check size={11} />}
                  </button>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{preset.name}</span>
                      {alreadyAdded && <span style={{ color: 'var(--nw-muted)' }}>已添加</span>}
                    </div>
                    <p style={{ color: 'var(--nw-muted)' }}>{preset.summary}</p>
                  </div>
                </label>
              );
            })}
          </div>
          {presetList.some((p) => !existingSourceUrls.has(p.url)) && (
            <button
              type="button"
              disabled={
                addingPresets ||
                !presetList.some((p) => selectedPresets[p.id] && !existingSourceUrls.has(p.url))
              }
              onClick={() => void handleAddCheckedPresets()}
              className="w-full py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
              style={{
                backgroundColor: 'var(--nw-gold)',
                color: 'var(--nw-gold-fg)'
              }}
            >
              {addingPresets
                ? '正在添加并解析...'
                : `添加已勾选推荐源（${
                    presetList.filter((p) => selectedPresets[p.id] && !existingSourceUrls.has(p.url))
                      .length
                  }）`}
            </button>
          )}
        </section>
      )}

      {/* 社区源添加表单 */}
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
              {platform === 'android'
                ? '支持 F-Droid 仓库 JSON（index-v2/v1.json）、新世界 JSON 或 Telegram 频道链接'
                : '支持 AltSource JSON 源、新世界 JSON 或 Telegram 频道链接（https://）'}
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
                placeholder={
                  platform === 'android'
                    ? 'https://example.com/repo/index-v2.json 或 https://t.me/channel'
                    : 'https://example.com/apps.json 或 https://t.me/channel'
                }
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
              平台不内置第三方源，也不经过服务端代理。遇到不支持网页跨域的 JSON 源，可直接一键复制地址粘贴到常用工具中。
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
