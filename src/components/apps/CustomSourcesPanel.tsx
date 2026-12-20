import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  Package,
  Plus,
  Trash2
} from 'lucide-react';
import { fetchAndParseAltSource } from '@/lib/altsource';
import { fetchIosAwjPosts } from '@/lib/data';
import { addCustomSource, removeCustomSource } from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import type {
  AppEntry,
  CustomSource,
  FavoriteRecord,
  IosAwjResponse,
  SiteConfig,
  UserPrefs
} from '@/types/contract';
import AppCard from './AppCard';

interface SourceLoadState {
  loading: boolean;
  expanded: boolean;
  sourceName?: string;
  apps?: AppEntry[];
  errorMsg?: string;
}

interface Props {
  platform: 'ios' | 'android';
  prefs: UserPrefs;
  siteConfig: SiteConfig | null;
  customSources: CustomSource[];
  favorites: FavoriteRecord[];
  onToggleFavorite: (e: React.MouseEvent, app: AppEntry) => void;
  onCopy: (text: string, msg: string) => void;
  onToast: (msg: string) => void;
}

export default function CustomSourcesPanel({
  platform,
  prefs,
  siteConfig,
  customSources,
  favorites,
  onToggleFavorite,
  onCopy,
  onToast
}: Props) {
  const [sourceStates, setSourceStates] = useState<Record<string, SourceLoadState>>({});
  const [selectedPresets, setSelectedPresets] = useState<Record<string, boolean>>({});
  const [addingPresets, setAddingPresets] = useState(false);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [addingSource, setAddingSource] = useState(false);
  const [awjData, setAwjData] = useState<IosAwjResponse | null>(null);
  const [awjLoading, setAwjLoading] = useState(false);
  const autoLoadedIdsRef = useRef<Set<string>>(new Set());

  const presetList = useMemo(() => {
    return (siteConfig?.presetSources || []).filter((p) => p.platform === platform);
  }, [siteConfig, platform]);

  const existingSourceUrls = useMemo(() => {
    return new Set(customSources.map((s) => s.url));
  }, [customSources]);

  const loadCustomJsonSource = useCallback(
    async (src: CustomSource) => {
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
    },
    [platform]
  );

  useEffect(() => {
    for (const src of customSources) {
      if (autoLoadedIdsRef.current.has(src.id)) continue;
      autoLoadedIdsRef.current.add(src.id);
      void loadCustomJsonSource(src);
    }
  }, [customSources, loadCustomJsonSource]);

  useEffect(() => {
    if (platform !== 'ios') return;
    let cancelled = false;
    setAwjLoading(true);
    void fetchIosAwjPosts(false)
      .then((res) => {
        if (!cancelled) setAwjData(res);
      })
      .finally(() => {
        if (!cancelled) setAwjLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [platform]);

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
      {/* 推荐源 + 添加社区源合并为同一张卡 */}
      <section
        className="nw-card border p-4 space-y-3.5"
      >
        {presetList.length > 0 && (
          <div className="space-y-2.5">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold">软件源订阅</h3>
              <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                可直接勾选公开推荐源，或在下方粘贴自定义 JSON 源地址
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
                        {alreadyAdded && (
                          <span style={{ color: 'var(--nw-muted)' }}>已添加</span>
                        )}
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
                      presetList.filter(
                        (p) => selectedPresets[p.id] && !existingSourceUrls.has(p.url)
                      ).length
                    }）`}
              </button>
            )}
          </div>
        )}

        <div
          className={presetList.length > 0 ? 'pt-3 border-t space-y-2' : 'space-y-2'}
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">添加社区源（JSON）</span>
            <span className="text-[11px]" style={{ color: 'var(--nw-muted)' }}>
              {platform === 'android' ? 'F-Droid / 新世界 JSON' : 'AltSource / 新世界 JSON'}
            </span>
          </div>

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
                  ? 'https://example.com/repo/index-v2.json'
                  : 'https://example.com/apps.json'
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

          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
            仅支持浏览器端直连解析（无服务端代理）。不支持自填 Telegram 频道；若源不支持跨域预览，可一键复制地址粘贴到签名工具中使用。
          </p>
        </div>
      </section>

      {/* 已添加软件源列表（统一 AppCard 格式） */}
      {customSources.length > 0 && (
        <div className="space-y-3">
          {customSources.map((src) => {
            const st = sourceStates[src.id];
            return (
              <div
                key={src.id}
                aria-expanded={Boolean(st?.expanded)}
                onClick={(e) => {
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
                className="nw-card border p-3.5 space-y-2.5 cursor-pointer"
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
                      <Package size={15} />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold truncate">
                          {st?.sourceName || src.name}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] border"
                          style={{
                            backgroundColor: 'var(--nw-surface)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
                          }}
                        >
                          {src.kind === 'fdroid' ? 'F-Droid' : 'AltSource'}
                        </span>
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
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

                <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--nw-border)' }}>
                  <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
                    {st?.loading
                      ? '正在浏览器直连解析...'
                      : st?.apps
                        ? `已解析 ${st.apps.length} 款 · 点击头部${st.expanded ? '收起' : '展开'}`
                        : st?.errorMsg
                          ? `解析异常 · 点击${st.expanded ? '收起' : '查看详情'}`
                          : '点击加载并展开应用列表'}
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
                    <div className="space-y-2.5">
                      {st.apps.map((parsedApp) => (
                        <AppCard
                          key={parsedApp.canonicalId}
                          app={parsedApp}
                          prefs={prefs}
                          siteConfig={siteConfig}
                          favorites={favorites}
                          showCategoryBadge
                          nested
                          onToggleFavorite={onToggleFavorite}
                          onCopy={onCopy}
                          onToast={onToast}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 预置 t.me/iOSAWJ 频道软件帖（仅 iOS，只展示标题 + 时间 + 原帖跳转，无下载/转 LCSign） */}
      {platform === 'ios' && (
        <section className="nw-card border p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                <MessageSquare size={15} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold truncate">
                  {awjData?.channelName || 'iOSAWJ 软件分享'}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--nw-muted)' }}>
                  预置频道 · 仅展示软件帖与原帖跳转（无直链）
                </p>
              </div>
            </div>
            <a
              href={sanitizeHttpsUrl(awjData?.channelUrl) || 'https://t.me/iOSAWJ'}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium"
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

          {awjLoading ? (
            <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
              正在读取预置频道信息...
            </p>
          ) : awjData?.previewAvailable && awjData.items.length > 0 ? (
            <div
              className="divide-y border-t pt-1"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              {awjData.items.map((post) => {
                const safePostUrl = sanitizeHttpsUrl(post.url);
                return (
                  <div
                    key={post.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                    style={{ borderColor: 'var(--nw-border)' }}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-medium truncate">{post.title}</div>
                      <div className="text-[11px] nw-num" style={{ color: 'var(--nw-muted)' }}>
                        {formatRelativeTime(post.publishedAt) || post.publishedAt.slice(0, 10)}
                      </div>
                    </div>
                    {safePostUrl && (
                      <a
                        href={safePostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px]"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <span>原帖</span>
                        <ExternalLink size={10} />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs leading-relaxed pt-1 border-t" style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}>
              {awjData?.statusMessage ||
                't.me/s/iOSAWJ 当前未开启 Telegram 网页预览，公开管线暂无法抓取软件帖，请点击右上角直接前往原频道查看。'}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
