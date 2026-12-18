import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import CuratedServicesSection from './CuratedServicesSection';
import OnboardingModal from './OnboardingModal';
import { detectCustomSourceKind, fetchAndParseAltSource } from '@/lib/altsource';
import {
  fetchAndroidApps,
  fetchEnhancements,
  fetchIosApps,
  fetchSiteConfig,
  sortAppsByTrending,
  sortAppsByUpdatedAt
} from '@/lib/data';
import { searchGitHubRepos, type GitHubRepoHit } from '@/lib/githubSearch';
import { applyMirrorUrl, compareVersions } from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  addCustomSource,
  getCustomSources,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  recordDownloadFavorite,
  removeCustomSource,
  savePrefs,
  toggleFavorite
} from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  APP_CATEGORY_META,
  ENHANCEMENT_GROUP_LABELS,
  ENHANCEMENT_KIND_LABELS,
  type AppCategory,
  type AppEntry,
  type Channel,
  type CustomSource,
  type EnhancementEntry,
  type EnhancementGroup,
  type FavoriteRecord,
  type SiteConfig,
  type UserPrefs
} from '@/types/contract';

type AppsTab = 'trending' | 'curated' | 'sources' | 'enhancements';

const APPS_PAGE_SIZE = 20;

const CHANNEL_KIND_LABELS: Record<Channel['kind'], string> = {
  official: '官方发布',
  altsource: 'AltSource / 订阅源',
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

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

interface SourceLoadState {
  loading: boolean;
  expanded: boolean;
  sourceName?: string;
  apps?: AppEntry[];
  errorMsg?: string;
}

export default function AppsHub() {
  const [hydrated, setHydrated] = useState(false);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [enhancements, setEnhancements] = useState<EnhancementEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppsTab>('trending');
  const [selectedCategory, setSelectedCategory] = useState<'all' | AppCategory>('all');
  const [sortBy, setSortBy] = useState<'stars' | 'updated'>('stars');
  const [visibleCount, setVisibleCount] = useState<number>(APPS_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [enhGroup, setEnhGroup] = useState<'all' | EnhancementGroup>('all');
  const [selectedPresets, setSelectedPresets] = useState<Record<string, boolean>>({});
  const [addingPresets, setAddingPresets] = useState(false);
  const [activeApp, setActiveApp] = useState<AppEntry | null>(null);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});
  const [favKeys, setFavKeys] = useState<Set<string>>(() => new Set());
  const [favMap, setFavMap] = useState<Record<string, FavoriteRecord>>({});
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

  const [customSources, setCustomSources] = useState<CustomSource[]>([]);
  const [sourceStates, setSourceStates] = useState<Record<string, SourceLoadState>>({});
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [addingSource, setAddingSource] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const platform: 'ios' | 'android' = prefs.platform === 'android' ? 'android' : 'ios';

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const syncLocalState = useCallback(() => {
    const nextPrefs = getPrefs();
    setPrefs(nextPrefs);

    const keys = new Set<string>();
    const map: Record<string, FavoriteRecord> = {};
    for (const f of getFavorites()) {
      keys.add(f.canonicalId);
      keys.add(`${f.type}:${f.id}`);
      map[f.canonicalId] = f;
    }
    setFavKeys(keys);
    setFavMap(map);

    const nextPlatform = nextPrefs.platform === 'android' ? 'android' : 'ios';
    const srcs = getCustomSources().filter(
      (s) => (s.platform || 'ios') === nextPlatform
    );
    setCustomSources(srcs);
    if (srcs.length === 0) {
      setAddFormOpen(true);
    }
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

  useEffect(() => {
    if (platform === 'android' && (activeTab === 'curated' || activeTab === 'enhancements')) {
      setActiveTab('trending');
    }
  }, [platform, activeTab]);

  const loadData = useCallback(
    async (bypassCache = false, targetPlatform: 'ios' | 'android' = platform) => {
      if (bypassCache) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [cfg, appsRes, enhRes] = await Promise.all([
          fetchSiteConfig(),
          targetPlatform === 'android'
            ? fetchAndroidApps(bypassCache)
            : fetchIosApps(bypassCache),
          targetPlatform === 'ios'
            ? fetchEnhancements(bypassCache).catch(() => ({
                version: 3,
                updatedAt: '',
                items: [] as EnhancementEntry[]
              }))
            : Promise.resolve({
                version: 3,
                updatedAt: '',
                items: [] as EnhancementEntry[]
              })
        ]);
        setSiteConfig(cfg);
        setApps(appsRes.items);
        setEnhancements(enhRes.items);

        if (!handledDeepLinkRef.current && typeof window !== 'undefined') {
          handledDeepLinkRef.current = true;
          const rawTarget = new URLSearchParams(window.location.search).get('app');
          if (rawTarget) {
            const normalized = rawTarget.includes(':')
              ? rawTarget
              : `${targetPlatform}:${rawTarget}`;
            if (normalized.startsWith('android:') && targetPlatform !== 'android') {
              savePrefs({ platform: 'android' });
            } else if (normalized.startsWith('ios:') && targetPlatform !== 'ios') {
              savePrefs({ platform: 'ios' });
            }
            const matched = appsRes.items.find(
              (a) => a.canonicalId === normalized || a.canonicalId === rawTarget
            );
            if (matched) {
              setActiveApp(matched);
              if (matched.featured && targetPlatform === 'ios') setActiveTab('curated');
            }
          }
        }
        if (bypassCache) showToast('已刷新应用列表');
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载应用数据失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [platform, showToast]
  );

  useEffect(() => {
    if (!hydrated) return;
    setGhState(null);
    void loadData(false, platform);
  }, [hydrated, platform, loadData]);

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

  const matchesSearch = useCallback(
    (app: AppEntry) => {
      if (!debouncedQuery) return true;
      return (
        app.name.toLowerCase().includes(debouncedQuery) ||
        app.summary.toLowerCase().includes(debouncedQuery) ||
        (app.bundleId || '').toLowerCase().includes(debouncedQuery)
      );
    },
    [debouncedQuery]
  );

  const matchesCategoryAndSearch = useCallback(
    (app: AppEntry) => {
      if (selectedCategory !== 'all' && app.category !== selectedCategory) return false;
      return matchesSearch(app);
    },
    [selectedCategory, matchesSearch]
  );

  const categoryCounts = useMemo(() => {
    const base = activeTab === 'curated' ? apps.filter((a) => a.featured) : apps;
    const counts: Record<'all' | AppCategory, number> = {
      all: base.length,
      media: 0,
      tool: 0,
      proxy: 0,
      game: 0,
      other: 0
    };
    for (const a of base) {
      counts[a.category] = (counts[a.category] || 0) + 1;
    }
    return counts;
  }, [apps, activeTab]);

  const trendingApps = useMemo(() => {
    const sorted = sortBy === 'updated' ? sortAppsByUpdatedAt(apps) : sortAppsByTrending(apps);
    return sorted.filter(matchesCategoryAndSearch);
  }, [apps, sortBy, matchesCategoryAndSearch]);

  const curatedApps = useMemo(() => {
    const base = apps.filter((a) => a.featured);
    const sorted = sortBy === 'updated' ? sortAppsByUpdatedAt(base) : base;
    return sorted.filter(matchesCategoryAndSearch);
  }, [apps, sortBy, matchesCategoryAndSearch]);

  useEffect(() => {
    setVisibleCount(APPS_PAGE_SIZE);
  }, [activeTab, platform, selectedCategory, sortBy, debouncedQuery]);

  const activeAppList = activeTab === 'curated' ? curatedApps : trendingApps;
  const displayedTrendingApps = useMemo(
    () => trendingApps.slice(0, visibleCount),
    [trendingApps, visibleCount]
  );
  const displayedCuratedApps = useMemo(
    () => curatedApps.slice(0, visibleCount),
    [curatedApps, visibleCount]
  );
  const hasMoreApps =
    (activeTab === 'trending' || activeTab === 'curated') &&
    visibleCount < activeAppList.length;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || error || !hasMoreApps) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => prev + APPS_PAGE_SIZE);
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, error, hasMoreApps]);

  const visibleEnhancements = useMemo(() => {
    if (enhGroup === 'all') return enhancements;
    return enhancements.filter((e) => (e.group || 'script-repo') === enhGroup);
  }, [enhancements, enhGroup]);

  const presetList = useMemo(() => {
    return (siteConfig?.presetSources || []).filter((p) => p.platform === platform);
  }, [siteConfig, platform]);

  const existingSourceUrls = useMemo(() => {
    return new Set(customSources.map((s) => s.url));
  }, [customSources]);

  const handleAddCheckedPresets = async () => {
    const checked = presetList.filter(
      (p) => selectedPresets[p.id] && !existingSourceUrls.has(p.url)
    );
    if (checked.length === 0) {
      showToast('请先勾选尚未添加的公开推荐源');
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
    showToast(`已添加 ${addedCount} 个推荐公开软件源`);
  };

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

  const handleToggleGhFav = (hit: GitHubRepoHit) => {
    const cid = `${platform}:gh:${hit.fullName}`;
    const saved = toggleFavorite({
      type: 'app',
      id: cid,
      canonicalId: cid,
      snapshot: {
        title: hit.name,
        summary: hit.description,
        category: 'other',
        url: hit.releaseUrl || hit.htmlUrl
      }
    });
    showToast(saved ? '已加入收藏夹' : '已取消收藏');
  };

  const handleGitHubSearch = async () => {
    const q = searchInput.trim();
    if (!q) return;
    setGhState({ loading: true, query: q, items: [] });
    const res = await searchGitHubRepos(q, platform);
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

  const handleDownloadChannel = (app: AppEntry, ch: Channel, originalUrl: string) => {
    recordDownloadFavorite({
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      version: ch.version || app.latestVersion,
      snapshot: {
        title: app.name,
        summary: app.summary,
        category: app.category,
        url: originalUrl
      }
    });
    showToast('已打开下载并自动加入收藏');
  };

  const handleToggleMirrorQuick = (enable: boolean) => {
    savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: enable
      }
    });
    showToast(enable ? '已开启镜像加速，下方链接已更新' : '已切回官方直连');
  };

  const loadCustomJsonSource = async (src: CustomSource) => {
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
    const favRecord = favMap[app.canonicalId];
    const hasUpdate =
      compareVersions(favRecord?.downloadedVersion, app.latestVersion || primary?.version) ===
      'update';
    const timeSource =
      app.versionDate || app.updatedAt || primary?.releasedAt || primary?.lastCheckedAt;
    const shortDate = formatShortDate(timeSource);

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
                {hasUpdate && (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-xs border font-medium"
                    style={{
                      backgroundColor: 'var(--nw-gold-soft)',
                      borderColor: 'var(--nw-gold-border)',
                      color: 'var(--nw-gold)'
                    }}
                  >
                    有新版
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
              <Star size={14} fill={isFav ? 'currentColor' : 'none'} />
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
              ? `${primary.label}${primary.version ? ` v${primary.version}` : app.latestVersion ? ` v${app.latestVersion}` : ''}`
              : '渠道信息'}
            {timeSource
              ? ` · 更新于 ${formatRelativeTime(timeSource)}${shortDate ? `（${shortDate}）` : ''}`
              : ''}
          </span>

          {typeof app.stars === 'number' && app.stars > 0 && (
            <span>{app.stars.toLocaleString()} 星标</span>
          )}
        </div>
      </article>
    );
  };

  const tabOptions: Array<{ id: AppsTab; label: string }> =
    platform === 'android'
      ? [
          { id: 'trending', label: '高星热门' },
          { id: 'sources', label: '我的软件源' }
        ]
      : [
          { id: 'trending', label: '高星热门' },
          { id: 'curated', label: `${curatorName} 精选` },
          { id: 'sources', label: '我的软件源' },
          { id: 'enhancements', label: '功能增强' }
        ];

  const currentObKey = platform === 'android' ? 'appsAndroid' : 'appsIos';
  const showOnboarding = hydrated && prefs.onboarding[currentObKey] === 'pending';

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
          onClick={() => void loadData(true, platform)}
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

      {/* 站内搜索 + GitHub 公开搜索栏 */}
      {(activeTab === 'trending' || activeTab === 'curated') && (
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
                placeholder={`搜索站内${platform === 'android' ? '安卓' : ' iOS '}应用或 GitHub 开源仓库...`}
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
                <p style={{ color: 'var(--nw-muted)' }}>
                  正在直连 GitHub 检索仓库并检查最新 Release 资产...
                </p>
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
                <p style={{ color: 'var(--nw-muted)' }}>未检索到相关开源仓库。</p>
              )}

              {!ghState.loading && ghState.items.length > 0 && (
                <div className="space-y-2">
                  {ghState.items.map((hit) => {
                    const cid = `${platform}:gh:${hit.fullName}`;
                    const isFav = favKeys.has(cid);
                    const assetUrl = hit.releaseAssetUrl
                      ? applyMirrorUrl(hit.releaseAssetUrl, prefs, siteConfig)
                      : null;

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
                              {(hit.assetKind === 'ipa' || hit.assetKind === 'apk') && (
                                <span
                                  className="px-1.5 py-0.5 rounded-full border text-xs"
                                  style={{
                                    backgroundColor: 'var(--nw-gold-soft)',
                                    color: 'var(--nw-gold)',
                                    borderColor: 'var(--nw-gold-border)'
                                  }}
                                >
                                  含 Release {hit.assetKind.toUpperCase()}
                                </span>
                              )}
                            </div>
                            <p style={{ color: 'var(--nw-muted)' }}>{hit.description}</p>
                          </div>

                          <button
                            type="button"
                            aria-label="收藏 GitHub 仓库"
                            onClick={() => handleToggleGhFav(hit)}
                            className="shrink-0 p-1.5 rounded-lg border"
                            style={{
                              borderColor: 'var(--nw-border)',
                              color: isFav ? 'var(--nw-gold)' : 'var(--nw-muted)'
                            }}
                          >
                            <Star size={13} fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-between gap-2 pt-1"
                          style={{ color: 'var(--nw-muted)' }}
                        >
                          <span>
                            {hit.stars.toLocaleString()} 星标
                            {hit.updatedAt ? ` · ${formatRelativeTime(hit.updatedAt)}` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            {assetUrl && (
                              <a
                                href={assetUrl.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() =>
                                  recordDownloadFavorite({
                                    type: 'app',
                                    id: cid,
                                    canonicalId: cid,
                                    version: hit.latestVersion,
                                    snapshot: {
                                      title: hit.name,
                                      summary: hit.description,
                                      category: 'other',
                                      url: hit.releaseAssetUrl
                                    }
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold"
                                style={{
                                  backgroundColor: 'var(--nw-gold)',
                                  color: 'var(--nw-gold-fg)'
                                }}
                              >
                                <span>下载包</span>
                                <ExternalLink size={11} />
                              </a>
                            )}
                            <a
                              href={hit.releaseUrl || hit.htmlUrl}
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
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* 分类快速筛选与排序切换（高星热门 / 精选） */}
      {(activeTab === 'trending' || (platform === 'ios' && activeTab === 'curated')) && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
            {(['all', 'media', 'tool', 'proxy', 'game', 'other'] as const)
              .filter((c) => c === 'all' || categoryCounts[c] > 0)
              .map((cat) => {
                const active = selectedCategory === cat;
                const label = cat === 'all' ? '全部分类' : APP_CATEGORY_META[cat].label;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className="shrink-0 px-2.5 py-1 rounded-full border text-xs transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--nw-gold-soft)',
                            borderColor: 'var(--nw-gold-border)',
                            color: 'var(--nw-gold)',
                            fontWeight: 600
                          }
                        : {
                            backgroundColor: 'var(--nw-card)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
                          }
                    }
                  >
                    {label} ({categoryCounts[cat]})
                  </button>
                );
              })}
          </div>

          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'stars' ? 'updated' : 'stars'))}
            className="shrink-0 px-2.5 py-1 rounded-full border text-xs font-medium"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            {sortBy === 'updated' ? '最近更新' : '默认排序'}
          </button>
        </div>
      )}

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
            onClick={() => void loadData(false, platform)}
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
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs" style={{ color: 'var(--nw-muted)' }}>
            <span>
              共 {trendingApps.length} 款（按星标与最近更新排列）
            </span>
            <span>{platform === 'android' ? '安卓平台（开源热榜 + 自填源）' : 'iOS 平台'}</span>
          </div>

          {trendingApps.length === 0 ? (
            <div
              className="rounded-2xl border p-5 text-center space-y-2.5 text-xs"
              style={{
                backgroundColor: 'var(--nw-card)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
            >
              <p className="font-medium" style={{ color: 'var(--nw-text)' }}>
                站内未找到匹配「{searchInput.trim()}」的应用
              </p>
              {searchInput.trim() && (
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
              )}
            </div>
          ) : (
            <>
              {displayedTrendingApps.map(renderAppCard)}
              <div ref={loadMoreRef} className="pt-1">
                {visibleCount < trendingApps.length ? (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + APPS_PAGE_SIZE)}
                    className="w-full py-2.5 rounded-2xl border text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--nw-card)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }}
                  >
                    加载更多应用（已展示 {displayedTrendingApps.length} / {trendingApps.length} 款）
                  </button>
                ) : (
                  <p className="text-center py-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
                    已展示全部 {trendingApps.length} 款应用
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: 站长精选（仅 iOS） */}
      {!loading && !error && platform === 'ios' && activeTab === 'curated' && (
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
              暂无匹配精选应用，可查看「高星热门」或搜索 GitHub。
            </div>
          ) : (
            <>
              {displayedCuratedApps.map(renderAppCard)}
              <div ref={loadMoreRef} className="pt-1">
                {visibleCount < curatedApps.length ? (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + APPS_PAGE_SIZE)}
                    className="w-full py-2.5 rounded-2xl border text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--nw-card)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }}
                  >
                    加载更多精选应用（已展示 {displayedCuratedApps.length} / {curatedApps.length} 款）
                  </button>
                ) : (
                  <p className="text-center py-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
                    已展示全部 {curatedApps.length} 款精选应用
                  </p>
                )}
              </div>
            </>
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
              {presetList.some((p) => !existingSourceUrls.has(p.id)) && (
                <button
                  type="button"
                  disabled={
                    addingPresets ||
                    !presetList.some((p) => selectedPresets[p.id] && !existingSourceUrls.has(p.id))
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
                          (p) => selectedPresets[p.id] && !existingSourceUrls.has(p.id)
                        ).length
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
      )}

      {/* Tab 4: 功能增强（仅 iOS） */}
      {!loading && !error && platform === 'ios' && activeTab === 'enhancements' && (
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

          <div className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
            {(
              [
                { id: 'all', label: '全部模块' },
                { id: 'script-repo', label: ENHANCEMENT_GROUP_LABELS['script-repo'] },
                { id: 'net-aggregate', label: ENHANCEMENT_GROUP_LABELS['net-aggregate'] }
              ] as const
            ).map((grp) => {
              const active = enhGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setEnhGroup(grp.id)}
                  className="shrink-0 px-3 py-1 rounded-full border text-xs transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--nw-gold-soft)',
                          borderColor: 'var(--nw-gold-border)',
                          color: 'var(--nw-gold)',
                          fontWeight: 600
                        }
                      : {
                          backgroundColor: 'var(--nw-card)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-muted)'
                        }
                  }
                >
                  {grp.label}
                </button>
              );
            })}
          </div>

          {visibleEnhancements.length === 0 ? (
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
              {visibleEnhancements.map((item) => {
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
                          <span
                            className="px-2 py-0.5 rounded-full border text-xs"
                            style={{
                              backgroundColor: 'var(--nw-bg)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-muted)'
                            }}
                          >
                            {ENHANCEMENT_GROUP_LABELS[item.group || 'script-repo']}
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

          {/* 从应用精选区移入的代理与配套服务参考 */}
          <CuratedServicesSection services={siteConfig?.curatedServices} placement="enhancements" />
        </div>
      )}

      {/* 获取抽屉（含镜像开关标注、失败兜底与自动收藏） */}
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
              客观说明：仅整理公开下载直链或原帖地址与检查时间，不代表对第三方包的安全担保；点击下载将自动存入你的收藏并记录版本。
            </p>

            <div className="space-y-2.5">
              {activeApp.channels.map((ch, idx) => {
                const safeUrl = sanitizeHttpsUrl(ch.url);
                const safeRelease = sanitizeHttpsUrl(ch.releaseUrl);
                const sizeMb = formatBytesMb(ch.sizeBytes);
                const isPostOnly = ch.kind === 'post' || ch.action === 'page';
                const isBroken = ch.status === 'broken';
                const mirrorInfo = safeUrl
                  ? applyMirrorUrl(safeUrl, prefs, siteConfig)
                  : null;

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

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" style={{ color: 'var(--nw-muted)' }}>
                      {ch.version && <span>版本 v{ch.version}</span>}
                      {sizeMb && <span>体积 {sizeMb}</span>}
                      <span>检查于 {formatRelativeTime(ch.lastCheckedAt)}</span>
                      {mirrorInfo && mirrorInfo.eligible && (
                        <span
                          className="px-2 py-0.5 rounded-full border"
                          style={
                            mirrorInfo.mirrored
                              ? {
                                  backgroundColor: 'var(--nw-gold-soft)',
                                  borderColor: 'var(--nw-gold-border)',
                                  color: 'var(--nw-gold)'
                                }
                              : {
                                  backgroundColor: 'var(--nw-card)',
                                  borderColor: 'var(--nw-border)',
                                  color: 'var(--nw-muted)'
                                }
                          }
                        >
                          {mirrorInfo.mirrored
                            ? `镜像加速（${mirrorInfo.mirrorLabel}）`
                            : '官方直连'}
                        </span>
                      )}
                    </div>

                    {!safeUrl || !mirrorInfo || isBroken ? (
                      <div style={{ color: 'var(--nw-muted)' }}>
                        {isBroken ? '该渠道最近检测不可用。' : '链接格式受限。'}
                      </div>
                    ) : isPostOnly ? (
                      <a
                        href={mirrorInfo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleDownloadChannel(activeApp, ch, safeUrl)}
                        className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl border font-medium"
                        style={{
                          backgroundColor: 'var(--nw-card)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <span>前往原帖 / 发布页</span>
                        <ExternalLink size={12} />
                      </a>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(
                                mirrorInfo.url,
                                mirrorInfo.mirrored ? '已复制镜像下载地址' : `已复制 ${ch.label} 直链`
                              )
                            }
                            className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium"
                            style={{
                              backgroundColor: 'var(--nw-card)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-text)'
                            }}
                          >
                            <Copy size={12} />
                            <span>{mirrorInfo.mirrored ? '复制镜像链接' : '复制直链'}</span>
                          </button>
                          <a
                            href={mirrorInfo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleDownloadChannel(activeApp, ch, safeUrl)}
                            className="inline-flex items-center justify-center gap-1 py-2 rounded-xl font-semibold"
                            style={{
                              backgroundColor: idx === 0 ? 'var(--nw-gold)' : 'var(--nw-card)',
                              color: idx === 0 ? 'var(--nw-gold-fg)' : 'var(--nw-text)',
                              border: idx === 0 ? 'none' : '1px solid var(--nw-border)'
                            }}
                          >
                            <span>{mirrorInfo.mirrored ? '镜像下载' : '下载文件'}</span>
                            <ExternalLink size={12} />
                          </a>
                        </div>

                        {mirrorInfo.eligible && !mirrorInfo.mirrored && (
                          <div
                            className="flex items-center justify-between gap-2 p-2 rounded-lg border"
                            style={{
                              backgroundColor: 'var(--nw-bg)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-muted)'
                            }}
                          >
                            <span>直连下载慢或打不开？</span>
                            <button
                              type="button"
                              onClick={() => handleToggleMirrorQuick(true)}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold"
                              style={{
                                backgroundColor: 'var(--nw-gold-soft)',
                                color: 'var(--nw-gold)',
                                border: '1px solid var(--nw-gold-border)'
                              }}
                            >
                              <Zap size={11} />
                              <span>一键开启镜像</span>
                            </button>
                          </div>
                        )}

                        {mirrorInfo.mirrored && (
                          <div
                            className="flex items-center justify-between gap-2 p-2 rounded-lg border"
                            style={{
                              backgroundColor: 'var(--nw-bg)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-muted)'
                            }}
                          >
                            <span>镜像为第三方转发加速，重要包请核对哈希。</span>
                            <button
                              type="button"
                              onClick={() => handleToggleMirrorQuick(false)}
                              className="shrink-0 underline underline-offset-4"
                              style={{ color: 'var(--nw-text)' }}
                            >
                              切回直连
                            </button>
                          </div>
                        )}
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
              {activeApp.platform === 'android' ? (
                <ol className="list-decimal pl-4 space-y-1" style={{ color: 'var(--nw-muted)' }}>
                  <li>下载得到的 `.apk` 安装包可在手机通知栏或「下载」目录找到。</li>
                  <li>点击安装包如提示风险，按引导开启「允许安装来自此来源的应用」。</li>
                  <li>安装后建议核对包名与 GitHub 官方发布版本号是否一致。</li>
                </ol>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 首次四步新手引导弹窗 */}
      {showOnboarding && (
        <OnboardingModal
          flow={currentObKey}
          siteConfig={siteConfig}
          onFinish={() => {
            savePrefs({
              onboarding: { ...prefs.onboarding, [currentObKey]: 'done' }
            });
            setActiveTab('trending');
          }}
          onSkip={() => {
            savePrefs({
              onboarding: { ...prefs.onboarding, [currentObKey]: 'skipped' }
            });
          }}
        />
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
