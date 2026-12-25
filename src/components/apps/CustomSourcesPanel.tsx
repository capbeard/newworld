import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ModalPortal from '@/components/ModalPortal';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X
} from 'lucide-react';
import { fetchAndParseAltSource } from '@/lib/altsource';
import {
  isCustomSourceStale,
  readCustomSourceCache,
  removeCustomSourceCacheEntry,
  saveCustomSourceCacheEntry
} from '@/lib/customSourceCache';
import { formatGitHubStars } from '@/lib/format';
import { searchGitHubAltSources } from '@/lib/githubSearch';
import { triggerHaptic, type ShareImportPayload } from '@/lib/native';
import {
  addCustomSource,
  getCustomSources,
  removeCustomSource,
  updateCustomSourceMeta
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import {
  isGitHubAvatarUrl,
  isPolarisSelfApp,
  isSafeSourceUrl,
  sanitizeAvatarSrc
} from '@/lib/url';
import type {
  AppEntry,
  CustomSource,
  FavoriteRecord,
  SiteConfig,
  UserPrefs
} from '@/types/contract';
import AppCard from './AppCard';

interface SourceLoadState {
  loading: boolean;
  refreshing?: boolean;
  expanded: boolean;
  sourceName?: string;
  sourceIconUrl?: string;
  tintColor?: string;
  apps?: AppEntry[];
  lastRefreshedAt?: number;
  errorMsg?: string;
}

const ACTIVE_SOURCE_SESSION_PREFIX = 'polaris:active-custom-source:v1:';

function readSessionActiveSource(
  platform: 'ios' | 'android',
  sources: CustomSource[]
): string {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') {
    return 'all';
  }
  try {
    const saved = window.sessionStorage.getItem(`${ACTIVE_SOURCE_SESSION_PREFIX}${platform}`);
    if (saved && saved !== 'all' && sources.some((s) => s.id === saved)) {
      return saved;
    }
  } catch {
    // ignore sessionStorage errors
  }
  return 'all';
}

function writeSessionActiveSource(platform: 'ios' | 'android', sourceId: string): void {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') {
    return;
  }
  try {
    const key = `${ACTIVE_SOURCE_SESSION_PREFIX}${platform}`;
    if (!sourceId || sourceId === 'all') {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, sourceId);
    }
  } catch {
    // ignore sessionStorage errors
  }
}

function getDefaultExpanded(srcId: string, filter: string, totalCount: number): boolean {
  return filter !== 'all' ? srcId === filter : totalCount <= 1;
}

function buildInitialSourceStates(
  customSources: CustomSource[],
  initialFilter: string
): Record<string, SourceLoadState> {
  const cache = readCustomSourceCache();
  const initial: Record<string, SourceLoadState> = {};
  for (const src of customSources) {
    const entry = cache[src.id];
    if (entry && Array.isArray(entry.apps)) {
      initial[src.id] = {
        loading: false,
        refreshing: false,
        expanded: getDefaultExpanded(src.id, initialFilter, customSources.length),
        sourceName: entry.sourceName || src.name,
        sourceIconUrl: entry.sourceIconUrl || src.iconUrl,
        tintColor: entry.tintColor || src.tintColor,
        apps: entry.apps,
        lastRefreshedAt: entry.lastRefreshedAt
      };
    }
  }
  return initial;
}

const FALLBACK_TINTS = [
  '#334155',
  '#3f4f6b',
  '#3b5249',
  '#52435e',
  '#5c4738',
  '#36515c'
] as const;

function pickDeterministicTint(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return FALLBACK_TINTS[Math.abs(hash) % FALLBACK_TINTS.length];
}

function SourceIconBadge({
  name,
  iconUrl,
  tintColor,
  sizeClass = 'w-8 h-8 rounded-xl text-xs'
}: {
  name: string;
  iconUrl?: string;
  tintColor?: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeIcon = sanitizeAvatarSrc(iconUrl);

  useEffect(() => {
    setFailed(false);
  }, [safeIcon]);

  if (safeIcon && !failed) {
    return (
      <img
        src={safeIcon}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} object-cover shrink-0 border`}
        style={{
          borderColor: 'var(--polaris-border)',
          backgroundColor: 'var(--polaris-surface)'
        }}
      />
    );
  }

  const validTint =
    tintColor && /^#[0-9a-f]{6}$/i.test(tintColor.trim())
      ? tintColor.trim()
      : pickDeterministicTint(name || 'S');

  return (
    <div
      className={`${sizeClass} flex items-center justify-center font-bold shrink-0 text-white`}
      style={{ backgroundColor: validTint }}
      aria-hidden="true"
    >
      {(name || 'S').trim().slice(0, 1).toUpperCase()}
    </div>
  );
}

interface Props {
  platform: 'ios' | 'android';
  prefs: UserPrefs;
  siteConfig: SiteConfig | null;
  customSources: CustomSource[];
  favorites: FavoriteRecord[];
  pendingImport?: ShareImportPayload | null;
  onClearPendingImport?: () => void;
  onSearchGitHub?: (query: string) => void;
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
  pendingImport,
  onClearPendingImport,
  onSearchGitHub,
  onToggleFavorite,
  onCopy,
  onToast
}: Props) {
  const [activeSourceFilter, setActiveSourceFilter] = useState<string>(() =>
    readSessionActiveSource(platform, customSources)
  );
  const [sourceStates, setSourceStates] = useState<Record<string, SourceLoadState>>(() =>
    buildInitialSourceStates(customSources, readSessionActiveSource(platform, customSources))
  );
  const activeSourceFilterRef = useRef(activeSourceFilter);
  activeSourceFilterRef.current = activeSourceFilter;
  const customSourcesCountRef = useRef(customSources.length);
  customSourcesCountRef.current = customSources.length;
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [crossQuery, setCrossQuery] = useState('');
  const selectActiveSourceFilter = useCallback(
    (nextId: string) => {
      setActiveSourceFilter(nextId);
      activeSourceFilterRef.current = nextId;
      writeSessionActiveSource(platform, nextId);
      if (nextId !== 'all') {
        setSourceStates((prev) => ({
          ...prev,
          [nextId]: { ...prev[nextId], expanded: true }
        }));
      } else if (customSources.length >= 2) {
        setSourceStates((prev) => {
          const next: Record<string, SourceLoadState> = {};
          for (const [k, v] of Object.entries(prev)) {
            next[k] = { ...v, expanded: false };
          }
          return next;
        });
      }
    },
    [platform, customSources.length]
  );
  const crossSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [altSourceSearch, setAltSourceSearch] = useState<{
    loading: boolean;
    query: string;
    items: Array<{ id: number; fullName: string; description: string; stars: number; htmlUrl: string }>;
    errorMsg?: string;
  } | null>(null);
  const [selectedPresets, setSelectedPresets] = useState<Record<string, boolean>>({});
  const [addingPresets, setAddingPresets] = useState(false);
  const [subCardOpen, setSubCardOpen] = useState(() => customSources.length === 0);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [addingSource, setAddingSource] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    loading: boolean;
    url?: string;
    sourceName?: string;
    sourceIconUrl?: string;
    tintColor?: string;
    apps?: AppEntry[];
    errorMsg?: string;
    duplicate?: boolean;
  } | null>(null);
  const autoLoadedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (customSources.length === 0) {
      setSubCardOpen(true);
    }
  }, [customSources.length]);

  const presetList = useMemo(() => {
    return (siteConfig?.presetSources || []).filter((p) => p.platform === platform);
  }, [siteConfig, platform]);

  const existingSourceUrls = useMemo(() => {
    return new Set(customSources.map((s) => s.url));
  }, [customSources]);

  const refreshCustomSource = useCallback(
    async (
      src: CustomSource,
      opts?: { silent?: boolean; bypassCache?: boolean; suppressToast?: boolean; expandAfterLoad?: boolean }
    ): Promise<{ ok: boolean; count: number; error?: string }> => {
      const silent = Boolean(opts?.silent);
      const bypassCache = Boolean(opts?.bypassCache);
      const suppressToast = Boolean(opts?.suppressToast);
      const expandAfterLoad = opts?.expandAfterLoad;
      const defaultExp = () =>
        expandAfterLoad ??
        getDefaultExpanded(src.id, activeSourceFilterRef.current, customSourcesCountRef.current);
      const cached = readCustomSourceCache()[src.id];
      const hasCachedApps = Boolean(cached && Array.isArray(cached.apps) && cached.apps.length > 0);

      setSourceStates((prev) => {
        const existing = prev[src.id];
        const hasApps = hasCachedApps || Boolean(existing?.apps && existing.apps.length > 0);
        return {
          ...prev,
          [src.id]: {
            ...existing,
            loading: !hasApps && !silent,
            refreshing: hasApps || silent,
            expanded: existing ? existing.expanded : defaultExp(),
            ...(hasApps ? {} : { errorMsg: undefined })
          }
        };
      });

      const srcPlatform: 'ios' | 'android' = src.platform === 'android' ? 'android' : 'ios';
      const parsed = await fetchAndParseAltSource(src.url, srcPlatform, { bypassCache });
      if (!getCustomSources().some((s) => s.id === src.id)) {
        return { ok: false, count: 0, error: '该源已删除' };
      }
      if (parsed.ok) {
        const nowMs = Date.now();
        saveCustomSourceCacheEntry(src.id, {
          sourceName: parsed.sourceName,
          sourceIconUrl: parsed.sourceIconUrl,
          tintColor: parsed.tintColor,
          apps: parsed.apps,
          lastRefreshedAt: nowMs
        });
        updateCustomSourceMeta(src.id, {
          name: parsed.sourceName,
          iconUrl: parsed.sourceIconUrl,
          tintColor: parsed.tintColor
        });
        setSourceStates((prev) => ({
          ...prev,
          [src.id]: {
            loading: false,
            refreshing: false,
            expanded: expandAfterLoad !== undefined ? expandAfterLoad : (prev[src.id]?.expanded ?? defaultExp()),
            sourceName: parsed.sourceName,
            sourceIconUrl: parsed.sourceIconUrl,
            tintColor: parsed.tintColor,
            apps: parsed.apps,
            lastRefreshedAt: nowMs,
            errorMsg: undefined
          }
        }));
        if (!silent && !suppressToast) {
          triggerHaptic('success');
          onToast(`已刷新「${parsed.sourceName}」：共 ${parsed.apps.length} 款`);
        }
        return { ok: true, count: parsed.apps.length };
      }

      setSourceStates((prev) => {
        const existing = prev[src.id];
        const hasApps = hasCachedApps || Boolean(existing?.apps && existing.apps.length > 0);
        return {
          ...prev,
          [src.id]: {
            ...existing,
            loading: false,
            refreshing: false,
            expanded: existing ? existing.expanded : defaultExp(),
            // Preserve last cached data silently when refresh fails
            ...(hasApps ? {} : { errorMsg: parsed.message })
          }
        };
      });
      if (!silent && !suppressToast) {
        onToast(parsed.message);
      }
      return { ok: false, count: 0, error: parsed.message };
    },
    [onToast]
  );

  const handleRefreshAllSources = useCallback(async () => {
    if (customSources.length === 0 || refreshingAll) return;
    setRefreshingAll(true);
    try {
      const results = await Promise.all(
        customSources.map((src) =>
          refreshCustomSource(src, { silent: false, bypassCache: true, suppressToast: true })
        )
      );
      const okResults = results.filter((r) => r.ok);
      const failResults = results.filter((r) => !r.ok);
      const totalApps = okResults.reduce((acc, r) => acc + r.count, 0);
      if (failResults.length === 0) {
        triggerHaptic('success');
        onToast(`已刷新全部 ${okResults.length} 个源：共 ${totalApps} 款`);
      } else if (okResults.length > 0) {
        onToast(`已刷新 ${okResults.length}/${customSources.length} 个源（共 ${totalApps} 款），${failResults.length} 个源暂不可达`);
      } else {
        onToast(failResults[0]?.error || '刷新失败，已保留本地缓存数据');
      }
    } finally {
      setRefreshingAll(false);
    }
  }, [customSources, refreshingAll, refreshCustomSource, onToast]);

  // 0ms SWR hydration + 30-minute throttled silent background refresh
  useEffect(() => {
    const cache = readCustomSourceCache();
    for (const src of customSources) {
      if (autoLoadedIdsRef.current.has(src.id)) continue;
      autoLoadedIdsRef.current.add(src.id);
      const cached = cache[src.id];
      if (cached && Array.isArray(cached.apps)) {
        setSourceStates((prev) =>
          prev[src.id]?.apps
            ? prev
            : {
                ...prev,
                [src.id]: {
                  loading: false,
                  refreshing: false,
                  expanded: getDefaultExpanded(
                    src.id,
                    activeSourceFilterRef.current,
                    customSources.length
                  ),
                  sourceName: cached.sourceName || src.name,
                  sourceIconUrl: cached.sourceIconUrl || src.iconUrl,
                  tintColor: cached.tintColor || src.tintColor,
                  apps: cached.apps,
                  lastRefreshedAt: cached.lastRefreshedAt
                }
              }
        );
      }
      if (isCustomSourceStale(cached)) {
        void refreshCustomSource(src, {
          silent: Boolean(cached && Array.isArray(cached.apps) && cached.apps.length > 0),
          bypassCache: false,
          suppressToast: true
        });
      }
    }
  }, [customSources, refreshCustomSource]);

  useEffect(() => {
    if (!pendingImport) return;
    if (pendingImport.error) {
      setImportPreview({ loading: false, errorMsg: pendingImport.error });
      return;
    }
    const rawUrl = (pendingImport.url || '').trim();
    if (!rawUrl) {
      setImportPreview({ loading: false, errorMsg: '未检测到有效的软件源链接。' });
      return;
    }
    if (!isSafeSourceUrl(rawUrl)) {
      setImportPreview({
        loading: false,
        url: rawUrl,
        errorMsg: '仅支持导入 https:// 或 http:// 开头的软件源链接。'
      });
      return;
    }
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      if (host === 't.me' || host === 'telegram.me' || host === 'telegram.dog') {
        setImportPreview({
          loading: false,
          url: rawUrl,
          errorMsg: '不支持导入 Telegram 频道链接，请分享 JSON 软件源地址。'
        });
        return;
      }
    } catch {
      setImportPreview({ loading: false, url: rawUrl, errorMsg: '链接格式无效，请检查后重试。' });
      return;
    }

    let cancelled = false;
    const isDup = existingSourceUrls.has(rawUrl);
    setImportPreview({ loading: true, url: rawUrl, duplicate: isDup });
    void fetchAndParseAltSource(rawUrl, platform).then((parsed) => {
      if (cancelled) return;
      if (parsed.ok) {
        setImportPreview({
          loading: false,
          url: rawUrl,
          sourceName: parsed.sourceName,
          sourceIconUrl: parsed.sourceIconUrl,
          tintColor: parsed.tintColor,
          apps: parsed.apps,
          duplicate: isDup
        });
      } else {
        setImportPreview({
          loading: false,
          url: rawUrl,
          errorMsg: parsed.message,
          duplicate: isDup
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pendingImport, platform, existingSourceUrls]);

  const closeImportPreview = useCallback(() => {
    setImportPreview(null);
    onClearPendingImport?.();
  }, [onClearPendingImport]);

  useEffect(() => {
    const onEsc = () => closeImportPreview();
    window.addEventListener('polaris:escape', onEsc);
    return () => window.removeEventListener('polaris:escape', onEsc);
  }, [closeImportPreview]);

  const handleConfirmImportSource = () => {
    if (!importPreview || !importPreview.url || !importPreview.apps || importPreview.apps.length === 0) {
      return;
    }
    if (importPreview.duplicate) {
      onToast('该软件源已在自定义源列表中');
      closeImportPreview();
      return;
    }
    const res = addCustomSource(importPreview.url, {
      name: importPreview.sourceName,
      platform
    });
    if (!res.ok) {
      setImportPreview((prev) => (prev ? { ...prev, errorMsg: res.error } : prev));
      return;
    }
    autoLoadedIdsRef.current.add(res.source.id);
    const nowMs = Date.now();
    saveCustomSourceCacheEntry(res.source.id, {
      sourceName: importPreview.sourceName || res.source.name,
      sourceIconUrl: importPreview.sourceIconUrl,
      tintColor: importPreview.tintColor,
      apps: importPreview.apps,
      lastRefreshedAt: nowMs
    });
    updateCustomSourceMeta(res.source.id, {
      name: importPreview.sourceName,
      iconUrl: importPreview.sourceIconUrl,
      tintColor: importPreview.tintColor
    });
    setSourceStates((prev) => ({
      ...prev,
      [res.source.id]: {
        loading: false,
        refreshing: false,
        expanded: true,
        sourceName: importPreview.sourceName,
        sourceIconUrl: importPreview.sourceIconUrl,
        tintColor: importPreview.tintColor,
        apps: importPreview.apps,
        lastRefreshedAt: nowMs
      }
    }));
    setSubCardOpen(false);
    onToast(`已加入「${importPreview.sourceName || res.source.name}」（${importPreview.apps.length} 款应用）`);
    closeImportPreview();
  };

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
    createdSources.forEach((src) => autoLoadedIdsRef.current.add(src.id));
    await Promise.all(
      createdSources.map((src) =>
        refreshCustomSource(src, { silent: false, bypassCache: true, suppressToast: true })
      )
    );
    setAddingPresets(false);
    if (addedCount > 0) setSubCardOpen(false);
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
    autoLoadedIdsRef.current.add(created.id);
    setAddingSource(true);
    const result = await refreshCustomSource(created, {
      silent: false,
      bypassCache: true,
      suppressToast: true
    });
    setAddingSource(false);
    if (result.ok && result.count > 0) {
      setSubCardOpen(false);
      onToast(`已添加软件源，解析出 ${result.count} 个应用`);
    } else {
      onToast('已保存源地址，可在下方复制或检查跨域限制');
    }
  };

  const openPreviewForUrl = useCallback(
    (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed) {
        onToast('剪贴板为空，请先复制软件源链接');
        return;
      }
      if (!isSafeSourceUrl(trimmed)) {
        setSourceError('仅支持导入 https:// 或 http:// 开头的软件源链接');
        return;
      }
      setSourceInput(trimmed);
      setSourceError(null);
      const isDup = existingSourceUrls.has(trimmed);
      setImportPreview({ loading: true, url: trimmed, duplicate: isDup });
      void fetchAndParseAltSource(trimmed, platform).then((parsed) => {
        if (parsed.ok) {
          setImportPreview({
            loading: false,
            url: trimmed,
            sourceName: parsed.sourceName,
            sourceIconUrl: parsed.sourceIconUrl,
            tintColor: parsed.tintColor,
            apps: parsed.apps,
            duplicate: isDup
          });
        } else {
          setImportPreview({
            loading: false,
            url: trimmed,
            errorMsg: parsed.message,
            duplicate: isDup
          });
        }
      });
    },
    [existingSourceUrls, platform, onToast]
  );

  // Explicit user-clicked paste ONLY (never auto-reads clipboard)
  const handlePasteAndAdd = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        onToast('当前环境不支持一键读取剪贴板，请在输入框长按粘贴');
        return;
      }
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        onToast('剪贴板为空，请先复制软件源链接');
        return;
      }
      openPreviewForUrl(text);
    } catch {
      onToast('无法读取剪贴板，请在输入框长按粘贴');
    }
  };

  const handleSearchAltSources = async () => {
    const q = sourceInput.trim();
    if (!q) return;
    setAltSourceSearch({ loading: true, query: q, items: [] });
    const res = await searchGitHubAltSources(q);
    if (res.ok) {
      setAltSourceSearch({ loading: false, query: q, items: res.items });
    } else {
      setAltSourceSearch({ loading: false, query: q, items: [], errorMsg: res.message });
    }
  };

  const trimmedCrossQuery = crossQuery.trim().toLowerCase();
  const crossMatchedApps = useMemo(() => {
    if (!trimmedCrossQuery) return [];
    const results: Array<{ key: string; app: AppEntry; sourceName: string }> = [];
    for (const src of customSources) {
      if (activeSourceFilter !== 'all' && src.id !== activeSourceFilter) continue;
      const st = sourceStates[src.id];
      const srcName = st?.sourceName || src.name;
      const srcNameMatch = srcName.toLowerCase().includes(trimmedCrossQuery);
      for (const app of st?.apps || []) {
        const hit =
          srcNameMatch ||
          app.name.toLowerCase().includes(trimmedCrossQuery) ||
          (app.author || '').toLowerCase().includes(trimmedCrossQuery) ||
          (app.bundleId || '').toLowerCase().includes(trimmedCrossQuery) ||
          app.summary.toLowerCase().includes(trimmedCrossQuery);
        if (hit) {
          results.push({
            key: `${src.id}:${app.canonicalId}`,
            app,
            sourceName: srcName
          });
        }
      }
    }
    return results;
  }, [trimmedCrossQuery, customSources, activeSourceFilter, sourceStates]);

  const visibleCustomSources = useMemo(() => {
    if (activeSourceFilter === 'all') return customSources;
    return customSources.filter((s) => s.id === activeSourceFilter);
  }, [customSources, activeSourceFilter]);

  useEffect(() => {
    const restored = readSessionActiveSource(platform, customSources);
    setActiveSourceFilter(restored);
    activeSourceFilterRef.current = restored;
    setSourceStates((prev) => {
      const next: Record<string, SourceLoadState> = { ...prev };
      let changed = false;
      for (const src of customSources) {
        const targetExp = getDefaultExpanded(src.id, restored, customSources.length);
        const existing = next[src.id];
        if (existing && (restored !== 'all' ? src.id === restored && !existing.expanded : customSources.length <= 1 ? !existing.expanded : existing.expanded)) {
          next[src.id] = { ...existing, expanded: targetExp };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [platform]);

  useEffect(() => {
    if (
      activeSourceFilter !== 'all' &&
      !customSources.some((s) => s.id === activeSourceFilter)
    ) {
      setActiveSourceFilter('all');
      activeSourceFilterRef.current = 'all';
      writeSessionActiveSource(platform, 'all');
    }
    if (activeSourceFilterRef.current === 'all' && customSources.length === 1) {
      const onlyId = customSources[0].id;
      setSourceStates((prev) =>
        prev[onlyId] && !prev[onlyId].expanded
          ? { ...prev, [onlyId]: { ...prev[onlyId], expanded: true } }
          : prev
      );
    }
  }, [customSources, activeSourceFilter, platform]);

  const isSourceInputKeyword = Boolean(
    sourceInput.trim() && !/^https?:\/\//i.test(sourceInput.trim())
  );

  return (
    <div className="space-y-3">
      {/* 有订阅源时顶部常驻跨源搜索框 + 紧凑管理栏 */}
      {customSources.length > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--polaris-muted)' }}
            />
            <input
              ref={crossSearchInputRef}
              data-polaris-search="true"
              type="search"
              value={crossQuery}
              onChange={(e) => setCrossQuery(e.target.value)}
              placeholder="搜索已订阅源的应用或源名称…"
              className="w-full pl-8 pr-8 py-2 rounded-xl border text-[16px] lg:text-xs outline-none"
              style={{
                backgroundColor: 'var(--polaris-card)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-text)'
              }}
            />
            {crossQuery && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => {
                  setCrossQuery('');
                  crossSearchInputRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full inline-flex items-center justify-center transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: 'var(--polaris-pill)',
                  color: 'var(--polaris-muted)'
                }}
              >
                <X size={11} />
              </button>
            )}
          </div>

          {customSources.length >= 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto polaris-scroll-hide polaris-mask-fade-r pr-6">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  selectActiveSourceFilter('all');
                }}
                className="shrink-0 px-2.5 py-1 rounded-full border text-[11px] polaris-btn-press"
                style={
                  activeSourceFilter === 'all'
                    ? {
                        backgroundColor: 'var(--polaris-primary-bg)',
                        borderColor: 'var(--polaris-primary-bg)',
                        color: 'var(--polaris-primary-fg)',
                        fontWeight: 600
                      }
                    : {
                        backgroundColor: 'var(--polaris-card)',
                        borderColor: 'var(--polaris-border)',
                        color: 'var(--polaris-muted)'
                      }
                }
              >
                全部源
              </button>
              {customSources.map((src) => {
                const active = activeSourceFilter === src.id;
                const label = sourceStates[src.id]?.sourceName || src.name;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      selectActiveSourceFilter(src.id);
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-full border text-[11px] max-w-[140px] truncate polaris-btn-press"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--polaris-primary-bg)',
                            borderColor: 'var(--polaris-primary-bg)',
                            color: 'var(--polaris-primary-fg)',
                            fontWeight: 600
                          }
                        : {
                            backgroundColor: 'var(--polaris-card)',
                            borderColor: 'var(--polaris-border)',
                            color: 'var(--polaris-muted)'
                          }
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
            <button
              type="button"
              aria-expanded={subCardOpen}
              onClick={() => setSubCardOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 font-medium polaris-num"
              style={{ color: 'var(--polaris-muted)' }}
            >
              <span>管理源 ({customSources.length})</span>
              {subCardOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="刷新全部软件源"
                title="全部刷新"
                disabled={refreshingAll}
                onClick={() => void handleRefreshAllSources()}
                className="inline-flex items-center justify-center w-7 h-7 rounded-full border transition-opacity hover:opacity-85 disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--polaris-card)',
                  borderColor: 'var(--polaris-border)',
                  color: 'var(--polaris-text)'
                }}
              >
                <RefreshCw size={12} className={refreshingAll ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                onClick={() => setSubCardOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold transition-transform active:scale-95"
                style={{
                  backgroundColor: subCardOpen ? 'var(--polaris-surface)' : 'var(--polaris-primary-bg)',
                  color: subCardOpen ? 'var(--polaris-text)' : 'var(--polaris-primary-fg)',
                  border: subCardOpen ? '1px solid var(--polaris-border)' : '1px solid transparent'
                }}
              >
                {subCardOpen ? <ChevronUp size={12} /> : <Plus size={12} />}
                <span>{subCardOpen ? '收起' : '添加源'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 软件源订阅卡片（无订阅源时默认展开；有订阅源时默认收起） */}
      {(customSources.length === 0 || subCardOpen) && (
      <section className="polaris-card border p-4 space-y-3">
        <button
          type="button"
          aria-expanded={subCardOpen}
          onClick={() => setSubCardOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="min-w-0 space-y-0.5">
            <h3 className="text-sm font-semibold">软件源订阅</h3>
            <p className="text-xs" style={{ color: 'var(--polaris-muted)' }}>
              {customSources.length > 0
                ? `已添加 ${customSources.length} 个源 · 点击${subCardOpen ? '收起' : '展开'}添加更多`
                : `勾选推荐公开源或粘贴自定义 JSON 源`}
            </p>
          </div>
          <span
            className="shrink-0 p-1.5 rounded-full"
            style={{ backgroundColor: 'var(--polaris-pill)', color: 'var(--polaris-muted)' }}
          >
            {subCardOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {subCardOpen && (
          <div className="pt-3 border-t space-y-3.5" style={{ borderColor: 'var(--polaris-border)' }}>
            {presetList.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">推荐公开源</span>
                  <span
                    className="px-1.5 py-0.5 rounded-full border text-[10px]"
                    style={{
                      backgroundColor: 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-muted)'
                    }}
                  >
                    第三方公开源
                  </span>
                </div>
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
                        backgroundColor: 'var(--polaris-surface)',
                        borderColor: checked ? 'var(--polaris-gold-border)' : 'var(--polaris-border)'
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
                                  backgroundColor: 'var(--polaris-primary-bg)',
                                  borderColor: 'var(--polaris-primary-bg)',
                                  color: 'var(--polaris-primary-fg)'
                                }
                            : {
                                backgroundColor: 'var(--polaris-bg)',
                                borderColor: 'var(--polaris-border)'
                              }
                        }
                      >
                        {(alreadyAdded || checked) && <Check size={11} />}
                      </button>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{preset.name}</span>
                          {alreadyAdded && (
                            <span style={{ color: 'var(--polaris-muted)' }}>已添加</span>
                          )}
                        </div>
                        <p style={{ color: 'var(--polaris-muted)' }}>{preset.summary}</p>
                      </div>
                    </label>
                  );
                })}
                {presetList.some((p) => !existingSourceUrls.has(p.url)) && (
                  <button
                    type="button"
                    disabled={
                      addingPresets ||
                      !presetList.some((p) => selectedPresets[p.id] && !existingSourceUrls.has(p.url))
                    }
                    onClick={() => void handleAddCheckedPresets()}
                    className="w-full py-2 rounded-xl text-xs font-semibold disabled:opacity-50 polaris-btn-press"
                    style={{
                      backgroundColor: 'var(--polaris-primary-bg)',
                      color: 'var(--polaris-primary-fg)'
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
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">添加社区源（JSON）</span>
                <span className="text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                  AltSource / Polaris JSON（支持 .ipa / .apk）
                </span>
              </div>

              <form noValidate onSubmit={handleAddSourceSubmit} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="url"
                    value={sourceInput}
                    onChange={(e) => {
                      setSourceInput(e.target.value);
                      if (sourceError) setSourceError(null);
                      if (!e.target.value.trim()) setAltSourceSearch(null);
                    }}
                    placeholder="https://example.com/apps.json 或搜索关键词"
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border text-[16px] lg:text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--polaris-bg)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
                    }}
                  />
                  <button
                    type="submit"
                    disabled={addingSource}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-medium disabled:opacity-60 polaris-btn-press"
                    style={{
                      backgroundColor: 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
                    }}
                  >
                    <Plus size={13} />
                    <span>{addingSource ? '解析中' : '添加'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void handlePasteAndAdd()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium polaris-btn-press"
                    style={{
                      backgroundColor: 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
                    }}
                  >
                    <ClipboardPaste size={11} />
                    <span>粘贴并添加</span>
                  </button>

                  {isSourceInputKeyword && (
                    <button
                      type="button"
                      disabled={altSourceSearch?.loading}
                      onClick={() => void handleSearchAltSources()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--polaris-primary-bg)',
                        color: 'var(--polaris-primary-fg)'
                      }}
                    >
                      <Search size={11} />
                      <span>
                        {altSourceSearch?.loading
                          ? '检索开源源中…'
                          : `搜 GitHub 开源源「${sourceInput.trim()}」`}
                      </span>
                    </button>
                  )}
                </div>
              </form>

              {altSourceSearch && !altSourceSearch.loading && (
                <div
                  className="p-2.5 rounded-xl border space-y-2 text-xs"
                  style={{
                    backgroundColor: 'var(--polaris-surface)',
                    borderColor: 'var(--polaris-border)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">
                      GitHub 开源源：{altSourceSearch.query}
                    </span>
                    <button
                      type="button"
                      aria-label="关闭检索结果"
                      onClick={() => setAltSourceSearch(null)}
                      style={{ color: 'var(--polaris-muted)' }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                  {altSourceSearch.errorMsg ? (
                    <p style={{ color: 'var(--polaris-muted)' }}>{altSourceSearch.errorMsg}</p>
                  ) : altSourceSearch.items.length === 0 ? (
                    <p style={{ color: 'var(--polaris-muted)' }}>未检索到相关 AltSource 开源仓库。</p>
                  ) : (
                    <div className="space-y-1.5">
                      {altSourceSearch.items.map((repo) => (
                        <div
                          key={repo.id}
                          className="p-2 rounded-lg border flex items-start justify-between gap-2"
                          style={{
                            backgroundColor: 'var(--polaris-card)',
                            borderColor: 'var(--polaris-border)'
                          }}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-medium truncate">{repo.fullName}</span>
                              <span
                                className="shrink-0 inline-flex items-center gap-0.5 text-[10px] polaris-num"
                                style={{ color: 'var(--polaris-muted)' }}
                              >
                                <Star size={9} />
                                {formatGitHubStars(repo.stars) || repo.stars}
                              </span>
                            </div>
                            <p className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
                              {repo.description}
                            </p>
                          </div>
                          <a
                            href={repo.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 inline-flex items-center gap-0.5 px-2 py-1 rounded-full border text-[10px]"
                            style={{
                              borderColor: 'var(--polaris-border)',
                              color: 'var(--polaris-text)'
                            }}
                          >
                            <span>查看</span>
                            <ExternalLink size={10} />
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {sourceError && <p className="text-xs text-red-400">{sourceError}</p>}

              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
                支持标准 AltSource / Polaris JSON，兼容 TeleStore 等外部转换源
              </p>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
                仅支持浏览器端直连解析（无服务端代理）。如遇源不支持跨域预览，可一键复制地址粘贴到签名工具中使用。
              </p>
            </div>
          </div>
        )}
      </section>
      )}

      {/* 跨源搜索结果（命中所有已订阅源，含折叠源） */}
      {customSources.length > 0 && trimmedCrossQuery && (
        <div className="space-y-2.5">
          {crossMatchedApps.length === 0 ? (
            <div
              className="polaris-card border p-5 text-center space-y-2.5 text-xs"
              style={{ color: 'var(--polaris-muted)' }}
            >
              <p className="font-medium" style={{ color: 'var(--polaris-text)' }}>
                已订阅源中未找到「{crossQuery.trim()}」
              </p>
              {onSearchGitHub && (
                <button
                  type="button"
                  onClick={() => onSearchGitHub(crossQuery.trim())}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--polaris-primary-bg)',
                    color: 'var(--polaris-primary-fg)'
                  }}
                >
                  <Search size={12} />
                  <span>搜 GitHub「{crossQuery.trim()}」</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
              {crossMatchedApps.map((entry) => (
                <AppCard
                  key={entry.key}
                  app={entry.app}
                  prefs={prefs}
                  siteConfig={siteConfig}
                  favorites={favorites}
                  showPlatformBadge={entry.app.platform === 'android'}
                  sourceBadgeLabel={entry.sourceName}
                  onToggleFavorite={onToggleFavorite}
                  onCopy={onCopy}
                  onToast={onToast}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 已添加软件源列表（统一 AppCard 格式） */}
      {customSources.length > 0 && !trimmedCrossQuery && (
        <div className="space-y-3">
          {visibleCustomSources.map((src) => {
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
                  } else if (!st?.loading && !st?.refreshing) {
                    void refreshCustomSource(src, {
                      silent: false,
                      bypassCache: true,
                      expandAfterLoad: true
                    });
                  }
                }}
                className="polaris-card border px-2.5 py-3.5 sm:px-3.5 space-y-2.5 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2 px-1 sm:px-0">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <SourceIconBadge
                      name={st?.sourceName || src.name}
                      iconUrl={st?.sourceIconUrl || src.iconUrl}
                      tintColor={st?.tintColor || src.tintColor}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold truncate">
                          {st?.sourceName || src.name}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] border"
                          style={{
                            backgroundColor: 'var(--polaris-surface)',
                            borderColor: 'var(--polaris-border)',
                            color: 'var(--polaris-muted)'
                          }}
                        >
                          {(() => {
                            const hasIos = (st?.apps || []).some((a) => a.platform !== 'android');
                            const hasAndroid = (st?.apps || []).some((a) => a.platform === 'android');
                            if (hasIos && hasAndroid) return '双端';
                            if (hasAndroid) return 'Android';
                            return src.kind === 'fdroid' ? 'F-Droid' : 'AltSource';
                          })()}
                        </span>
                      </div>
                      <p className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
                        {src.url}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="刷新该软件源"
                      title="刷新此源"
                      disabled={Boolean(st?.loading || st?.refreshing)}
                      onClick={(e) => {
                        e.stopPropagation();
                        void refreshCustomSource(src, { silent: false, bypassCache: true });
                      }}
                      className="p-1.5 rounded-lg border disabled:opacity-60"
                      style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
                    >
                      <RefreshCw size={12} className={st?.loading || st?.refreshing ? 'animate-spin' : ''} />
                    </button>
                    <button
                      type="button"
                      aria-label="复制源地址"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopy(src.url, '已复制源地址');
                      }}
                      className="p-1.5 rounded-lg border"
                      style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      type="button"
                      aria-label="删除软件源"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeCustomSourceCacheEntry(src.id);
                        removeCustomSource(src.id);
                        onToast('已删除该软件源');
                      }}
                      className="p-1.5 rounded-lg border"
                      style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div
                  className={st?.expanded ? 'pt-2 border-t space-y-2' : 'pt-1.5 border-t'}
                  style={{ borderColor: 'var(--polaris-border)' }}
                >
                  <div
                    className="flex items-center justify-between gap-2 text-xs px-1 sm:px-0 polaris-num"
                    style={{ color: 'var(--polaris-muted)' }}
                  >
                    <span className="min-w-0 truncate">
                      {st?.loading
                        ? '正在直连解析...'
                        : st?.apps
                          ? `${st.apps.length} 款应用${
                              st.refreshing
                                ? ' · 刷新中…'
                                : st.lastRefreshedAt
                                  ? ` · ${formatRelativeTime(new Date(st.lastRefreshedAt).toISOString())}`
                                  : ''
                            }`
                          : st?.errorMsg
                            ? '解析异常 · 点击查看详情'
                            : '点击加载并展开应用列表'}
                    </span>
                    <span className="shrink-0 inline-flex items-center gap-0.5 text-[11px] opacity-80">
                      <span>{st?.expanded ? '收起' : '展开'}</span>
                      {st?.expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </span>
                  </div>

                  {st?.expanded && st.errorMsg && (
                    <div
                      className="p-2.5 rounded-xl border text-xs space-y-2"
                      style={{
                        backgroundColor: 'var(--polaris-surface)',
                        borderColor: 'var(--polaris-border)'
                      }}
                    >
                      <p style={{ color: 'var(--polaris-muted)' }}>{st.errorMsg}</p>
                      <button
                        type="button"
                        onClick={() => onCopy(src.url, '已复制源地址')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs"
                        style={{
                          backgroundColor: 'var(--polaris-card)',
                          borderColor: 'var(--polaris-border)',
                          color: 'var(--polaris-text)'
                        }}
                      >
                        <Copy size={11} />
                        <span>一键复制源地址</span>
                      </button>
                    </div>
                  )}

                  {st?.expanded && st.apps && st.apps.length > 0 && (() => {
                    const sourceHasIos = st.apps.some((a) => a.platform !== 'android');
                    const sourceHasAndroid = st.apps.some((a) => a.platform === 'android');
                    const sourceMixed = sourceHasIos && sourceHasAndroid;
                    return (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
                      {st.apps.map((parsedApp) => (
                        <AppCard
                          key={parsedApp.canonicalId}
                          app={parsedApp}
                          prefs={prefs}
                          siteConfig={siteConfig}
                          favorites={favorites}
                          showCategoryBadge
                          showPlatformBadge={parsedApp.platform === 'android' || sourceMixed}
                          nested
                          onToggleFavorite={onToggleFavorite}
                          onCopy={onCopy}
                          onToast={onToast}
                        />
                      ))}
                    </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {importPreview && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[100] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            closeImportPreview();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="导入软件源预览"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[84dvh] polaris-sheet sm:rounded-[24px] border p-4 pt-3 flex flex-col gap-3 overflow-hidden"
            style={{
              color: 'var(--polaris-text)',
              paddingBottom: 'calc(1.1rem + env(safe-area-inset-bottom))'
            }}
          >
            <div className="polaris-sheet-handle sm:hidden" />
            <div
              className="flex items-center justify-between gap-2 pb-2 border-b"
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              <div className="min-w-0">
                <h3 className="text-sm font-semibold truncate">导入软件源预览</h3>
                {importPreview.url && (
                  <p className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
                    {importPreview.url}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="关闭预览"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  closeImportPreview();
                }}
                className="shrink-0 p-1.5 rounded-full"
                style={{ backgroundColor: 'var(--polaris-pill)', color: 'var(--polaris-muted)' }}
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 text-xs">
              {importPreview.loading && (
                <div className="py-6 text-center space-y-2" style={{ color: 'var(--polaris-muted)' }}>
                  <p>正在解析软件源并读取应用预览...</p>
                </div>
              )}

              {!importPreview.loading && importPreview.errorMsg && (
                <div
                  className="p-3 rounded-xl border flex items-start gap-2"
                  style={{
                    backgroundColor: 'var(--polaris-surface)',
                    borderColor: 'var(--polaris-border)',
                    color: 'var(--polaris-muted)'
                  }}
                >
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" style={{ color: '#f87171' }} />
                  <div className="space-y-1.5 min-w-0">
                    <div className="font-semibold" style={{ color: 'var(--polaris-text)' }}>
                      未能导入此软件源
                    </div>
                    <p className="leading-relaxed break-words">{importPreview.errorMsg}</p>
                    <p className="text-[11px]">未修改当前自定义源列表，不会写入坏数据。</p>
                  </div>
                </div>
              )}

              {!importPreview.loading && !importPreview.errorMsg && importPreview.apps && (
                <>
                  <div
                    className="px-3 py-2 rounded-xl border flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)'
                    }}
                  >
                    <span className="font-semibold truncate">
                      {importPreview.sourceName || '未命名软件源'}
                    </span>
                    <span className="shrink-0 polaris-num" style={{ color: 'var(--polaris-gold)' }}>
                      共 {importPreview.apps.length} 款
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {importPreview.apps.slice(0, 6).map((previewApp) => {
                      const ver = previewApp.latestVersion || previewApp.channels[0]?.version;
                      const previewIcon =
                        isPolarisSelfApp(previewApp) && isGitHubAvatarUrl(previewApp.iconUrl)
                          ? typeof document !== 'undefined' &&
                            document.documentElement.getAttribute('data-theme') === 'light'
                            ? '/icons/icon-light-192.png?v=21'
                            : '/icons/icon-192.png?v=21'
                          : previewApp.iconUrl;
                      return (
                        <div
                          key={previewApp.canonicalId}
                          className="p-2.5 rounded-xl border flex items-center gap-2.5"
                          style={{
                            backgroundColor: 'var(--polaris-surface)',
                            borderColor: 'var(--polaris-border)'
                          }}
                        >
                          <SourceIconBadge
                            name={previewApp.name}
                            iconUrl={previewIcon}
                            sizeClass="w-8 h-8 rounded-lg text-xs"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium truncate">{previewApp.name}</span>
                              {ver && (
                                <span className="shrink-0 text-[10px] polaris-num" style={{ color: 'var(--polaris-muted)' }}>
                                  {/^v/i.test(ver) ? ver : `v${ver}`}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
                              {previewApp.summary}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                    {importPreview.apps.length > 6 && (
                      <p className="text-center text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                        仅预览前 6 款，确认加入后可查看全部 {importPreview.apps.length} 款
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            <div
              className="pt-2 border-t flex items-center justify-end gap-2 text-xs"
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              <button
                type="button"
                onClick={closeImportPreview}
                className="px-3.5 py-2 rounded-xl border font-medium"
                style={{
                  backgroundColor: 'var(--polaris-surface)',
                  borderColor: 'var(--polaris-border)',
                  color: 'var(--polaris-text)'
                }}
              >
                {importPreview.errorMsg ? '知道了' : '取消'}
              </button>
              {!importPreview.loading && !importPreview.errorMsg && importPreview.apps && (
                <button
                  type="button"
                  disabled={importPreview.duplicate}
                  onClick={handleConfirmImportSource}
                  className="px-4 py-2 rounded-xl font-semibold disabled:opacity-50 polaris-btn-press"
                  style={{
                    backgroundColor: 'var(--polaris-primary-bg)',
                    color: 'var(--polaris-primary-fg)'
                  }}
                >
                  {importPreview.duplicate ? '已添加' : '确认加入自定义源'}
                </button>
              )}
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
