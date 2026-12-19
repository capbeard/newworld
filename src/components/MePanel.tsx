import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Info,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import {
  fetchAndroidApps,
  fetchDockerProjects,
  fetchFeedLatest,
  fetchIosApps,
  fetchSiteConfig
} from '@/lib/data';
import { compareVersions } from '@/lib/mirror';
import { formatRelativeTime } from '@/lib/time';
import { useSwipeTabs } from '@/lib/useSwipeTabs';
import {
  STORAGE_CHANGE_EVENT,
  addCustomSource,
  exportBackupJson,
  getCustomSources,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  importBackupJson,
  removeCustomSource,
  removeFavorite,
  savePrefs
} from '@/lib/storage';
import { isSafeHttpsUrl, sanitizeHttpsUrl } from '@/lib/url';
import type {
  AppIconTheme,
  CustomSource,
  FavoriteRecord,
  FeedItem,
  Platform,
  SiteConfig,
  ThemeMode,
  UserPrefs
} from '@/types/contract';

const ReviewFavoriteModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ReviewFavoriteModal }))
);
const ExportBackupModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ExportBackupModal }))
);
const ImportBackupModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ImportBackupModal }))
);
const InfoLegalModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.InfoLegalModal }))
);

type SubmenuKey = 'prefs' | 'sources' | 'telegram' | 'backup' | null;
type FavFilter = 'all' | 'downloaded' | 'updatable';

const THEME_LABELS: Record<ThemeMode, string> = {
  dark: '深色',
  light: '浅色',
  system: '跟随系统'
};

export default function MePanel() {
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [latestMap, setLatestMap] = useState<
    Record<string, { version?: string; href: string }>
  >({});
  const [feedMap, setFeedMap] = useState<Record<string, FeedItem>>({});
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [customSources, setCustomSources] = useState<CustomSource[]>([]);

  const [favSectionOpen, setFavSectionOpen] = useState(false);
  const [favFilter, setFavFilter] = useState<FavFilter>('all');
  const [openFavGroups, setOpenFavGroups] = useState<Record<string, boolean>>({
    feed: true,
    app: true,
    docker: true,
    other: true
  });
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuKey>(null);

  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [newSourceError, setNewSourceError] = useState<string | null>(null);
  const [favQuery, setFavQuery] = useState('');
  const [reviewFav, setReviewFav] = useState<FavoriteRecord | null>(null);

  const [exportModalJson, setExportModalJson] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFeedback, setImportFeedback] = useState<{
    ok: boolean;
    message: string;
    warnings: string[];
  } | null>(null);

  const [infoModal, setInfoModal] = useState<'about' | 'legal' | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [customMirrorInput, setCustomMirrorInput] = useState('');
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const favSectionRef = useRef<HTMLElement | null>(null);
  const loadedCatalogsRef = useRef({ ios: false, android: false, docker: false, feed: false });

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const syncAll = useCallback(() => {
    setFavorites(getFavorites());
    const nextPrefs = getPrefs();
    setPrefs(nextPrefs);
    setCustomMirrorInput(nextPrefs.mirror.customPrefix || '');
    setCustomSources(getCustomSources());
  }, []);

  useEffect(() => {
    syncAll();
    try {
      const params = new URLSearchParams(window.location.search);
      const filterParam = params.get('filter');
      if (filterParam === 'updatable' || filterParam === 'downloaded') {
        setFavSectionOpen(true);
        setFavFilter(filterParam);
        setOpenFavGroups({ feed: true, app: true, docker: true, other: true });
      }
      const sub = params.get('submenu');
      if (sub === 'prefs' || sub === 'sources' || sub === 'telegram' || sub === 'backup') {
        setActiveSubmenu(sub);
      }
    } catch {
      // Ignore URLSearchParams errors
    }
    void fetchSiteConfig().then(setSiteConfig);
    const onChange = () => syncAll();
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncAll]);

  useEffect(() => {
    if (favorites.length === 0) return;
    const needIos =
      !loadedCatalogsRef.current.ios &&
      favorites.some(
        (f) =>
          (f.type === 'app' && !f.canonicalId.startsWith('android:')) ||
          (f.snapshot.targetId?.startsWith('ios:') ?? false)
      );
    const needAndroid =
      !loadedCatalogsRef.current.android &&
      favorites.some(
        (f) =>
          (f.type === 'app' && f.canonicalId.startsWith('android:')) ||
          (f.snapshot.targetId?.startsWith('android:') ?? false)
      );
    const needDocker =
      !loadedCatalogsRef.current.docker &&
      favorites.some(
        (f) => f.type === 'docker' || (f.snapshot.targetId?.startsWith('docker:') ?? false)
      );

    if (!needIos && !needAndroid && !needDocker) return;
    if (needIos) loadedCatalogsRef.current.ios = true;
    if (needAndroid) loadedCatalogsRef.current.android = true;
    if (needDocker) loadedCatalogsRef.current.docker = true;

    void Promise.all([
      needIos ? fetchIosApps().catch(() => null) : Promise.resolve(null),
      needAndroid ? fetchAndroidApps().catch(() => null) : Promise.resolve(null),
      needDocker ? fetchDockerProjects().catch(() => null) : Promise.resolve(null)
    ]).then(([iosRes, androidRes, dockerRes]) => {
      const updates: Record<string, { version?: string; href: string }> = {};
      for (const app of [...(iosRes?.items || []), ...(androidRes?.items || [])]) {
        updates[app.canonicalId] = {
          version: app.latestVersion || app.channels[0]?.version,
          href: `/apps?app=${encodeURIComponent(app.canonicalId)}`
        };
      }
      for (const proj of dockerRes?.items || []) {
        updates[proj.canonicalId] = {
          version: proj.latestVersion,
          href: `/selfhost?project=${encodeURIComponent(proj.canonicalId)}`
        };
      }
      if (Object.keys(updates).length > 0) {
        setLatestMap((prev) => ({ ...prev, ...updates }));
      }
    });
  }, [favorites]);

  useEffect(() => {
    if (!reviewFav) return;
    if (loadedCatalogsRef.current.feed) return;
    if (reviewFav.type !== 'feed' && !reviewFav.snapshot.feedId) return;
    loadedCatalogsRef.current.feed = true;
    void fetchFeedLatest()
      .then((feedRes) => {
        const fMap: Record<string, FeedItem> = {};
        for (const item of feedRes.items || []) {
          fMap[item.id] = item;
          if (item.targetId) fMap[item.targetId] = item;
        }
        setFeedMap(fMap);
      })
      .catch(() => {});
  }, [reviewFav]);

  const isFavUpdatable = useCallback(
    (fav: FavoriteRecord): boolean => {
      const latestInfo =
        latestMap[fav.canonicalId] ||
        (fav.snapshot.targetId ? latestMap[fav.snapshot.targetId] : undefined);
      if (!fav.downloadedVersion || !latestInfo?.version) return false;
      return compareVersions(fav.downloadedVersion, latestInfo.version) === 'update';
    },
    [latestMap]
  );

  const downloadedCount = useMemo(
    () => favorites.filter((f) => Boolean(f.downloadedVersion?.trim())).length,
    [favorites]
  );

  const updatableCount = useMemo(
    () => favorites.filter((f) => isFavUpdatable(f)).length,
    [favorites, isFavUpdatable]
  );

  useEffect(() => {
    const hasDownloaded = favorites.some((f) => Boolean(f.downloadedVersion));
    if (hasDownloaded && Object.keys(latestMap).length === 0) return;
    try {
      localStorage.setItem('nw:updatable-count:v1', String(updatableCount));
      const badgeEl = document.getElementById('nw-me-badge');
      const linkEl = document.getElementById('nw-nav-me') as HTMLAnchorElement | null;
      if (badgeEl) badgeEl.classList.toggle('hidden', updatableCount <= 0);
      if (linkEl) linkEl.setAttribute('href', updatableCount > 0 ? '/me?filter=updatable' : '/me');
    } catch {
      // Ignore storage errors
    }
  }, [favorites, latestMap, updatableCount]);

  const favoriteGroupCounts = useMemo(() => {
    const counts = { feed: 0, app: 0, docker: 0, other: 0 };
    for (const item of favorites) {
      if (item.type === 'feed' || item.snapshot.feedId) counts.feed += 1;
      else if (item.type === 'app') counts.app += 1;
      else if (item.type === 'docker') counts.docker += 1;
      else counts.other += 1;
    }
    return counts;
  }, [favorites]);

  const filteredFavorites = useMemo(() => {
    const q = favQuery.trim().toLowerCase();
    return favorites.filter((item) => {
      if (favFilter === 'updatable' && !isFavUpdatable(item)) return false;
      if (favFilter === 'downloaded' && !item.downloadedVersion?.trim()) return false;
      if (!q) return true;
      return (
        item.snapshot.title.toLowerCase().includes(q) ||
        item.snapshot.summary.toLowerCase().includes(q)
      );
    });
  }, [favorites, favQuery, favFilter, isFavUpdatable]);

  const groupedFavorites = useMemo(() => {
    const groups: Array<{
      key: 'feed' | 'app' | 'docker' | 'other';
      label: string;
      items: FavoriteRecord[];
    }> = [
      { key: 'feed', label: '动态', items: [] },
      { key: 'app', label: '应用', items: [] },
      { key: 'docker', label: '容器', items: [] },
      { key: 'other', label: '教程 / 其他', items: [] }
    ];
    for (const item of filteredFavorites) {
      if (item.type === 'feed' || item.snapshot.feedId) groups[0].items.push(item);
      else if (item.type === 'app') groups[1].items.push(item);
      else if (item.type === 'docker') groups[2].items.push(item);
      else groups[3].items.push(item);
    }
    return groups.filter((g) => g.key !== 'other' || g.items.length > 0);
  }, [filteredFavorites]);

  const jumpToFavorites = (filter: FavFilter) => {
    setFavSectionOpen(true);
    setFavFilter(filter);
    setOpenFavGroups({ feed: true, app: true, docker: true, other: true });
    setTimeout(() => {
      favSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleQuickAddSource = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newSourceUrl.trim();
    if (!trimmed) {
      setNewSourceError('请先粘贴软件源或频道链接');
      return;
    }
    const res = addCustomSource(trimmed, { platform: prefs.platform });
    if (!res.ok) {
      setNewSourceError(res.error);
      return;
    }
    setNewSourceError(null);
    setNewSourceUrl('');
    showToast(`已添加软件源：${res.source.name}`);
  };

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

  const handleThemeChange = (mode: ThemeMode) => {
    savePrefs({ theme: mode });
    showToast(mode === 'dark' ? '已切换深色模式' : mode === 'light' ? '已切换浅色模式' : '已设为跟随系统');
  };

  const handlePlatformChange = (platform: Platform) => {
    savePrefs({ platform });
    showToast(platform === 'ios' ? '已切换为 iOS 平台' : '已切换为安卓平台');
  };

  const handleToggleMirror = () => {
    const nextEnabled = !prefs.mirror.enabled;
    setMirrorError(null);
    savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: nextEnabled
      }
    });
    showToast(nextEnabled ? '已开启镜像下载加速' : '已切换为官方直连');
  };

  const handleSelectMirror = (mirrorId: string) => {
    setMirrorError(null);
    setCustomMirrorInput('');
    savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: true,
        activeMirrorId: mirrorId,
        customPrefix: ''
      }
    });
    showToast('已切换下载镜像源');
  };

  const handleSaveCustomMirror = () => {
    const raw = customMirrorInput.trim();
    if (!raw) {
      setMirrorError(null);
      savePrefs({
        mirror: {
          ...prefs.mirror,
          customPrefix: ''
        }
      });
      showToast('已清空自定义镜像前缀');
      return;
    }
    if (!isSafeHttpsUrl(raw)) {
      setMirrorError('只允许 https:// 开头的镜像前缀');
      return;
    }
    const normalized = raw.endsWith('/') ? raw : `${raw}/`;
    setMirrorError(null);
    setCustomMirrorInput(normalized);
    savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: true,
        customPrefix: normalized
      }
    });
    showToast('已保存自定义镜像前缀');
  };

  const handleResetOnboarding = (target: 'apps' | 'selfhost') => {
    if (target === 'apps') {
      savePrefs({
        onboarding: {
          ...prefs.onboarding,
          appsIos: 'pending',
          appsAndroid: 'pending'
        }
      });
      showToast('已重置应用新手引导');
      return;
    }
    savePrefs({
      onboarding: {
        ...prefs.onboarding,
        selfhost: 'pending'
      }
    });
    showToast('已重置私服新手引导');
  };

  const formatObStatus = (status: 'pending' | 'done' | 'skipped') =>
    status === 'done' ? '已完成' : status === 'skipped' ? '已跳过' : '待查看';

  const handleOpenExport = () => {
    setActiveSubmenu(null);
    const payload = exportBackupJson();
    setExportModalJson(JSON.stringify(payload, null, 2));
  };

  const handleDownloadExport = () => {
    if (!exportModalJson) return;
    const blob = new Blob([exportModalJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newworld-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下载 JSON 备份文件');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmImport = () => {
    const res = importBackupJson(importText);
    setImportFeedback(res);
    if (res.ok) {
      showToast(res.message);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    const latest = await fetchSiteConfig();
    setSiteConfig(latest);
    setCheckingUpdate(false);
    showToast(`当前已是最新版本 v${latest.appVersion}`);
  };

  const favSwipeHandlers = useSwipeTabs(
    ['all', 'downloaded', 'updatable'] as const,
    favFilter,
    setFavFilter
  );

  const appVersion = siteConfig?.appVersion || '3.1.1';
  const safeRepoUrl = sanitizeHttpsUrl(siteConfig?.repoUrl);
  const safeGroupUrl = sanitizeHttpsUrl(
    siteConfig?.telegramGroupUrl || siteConfig?.telegramFeedbackUrl
  );

  const botHandle = (siteConfig?.telegramBotUsername || '')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');
  const safeBotUrl = botHandle ? sanitizeHttpsUrl(`https://t.me/${botHandle}`) : undefined;
  const boundTargets = useMemo(() => {
    return favorites
      .filter((f) => f.type === 'app' || f.type === 'docker')
      .slice(0, 12)
      .map((f) => f.canonicalId);
  }, [favorites]);
  const bindCommand = boundTargets.length > 0 ? `/bind ${boundTargets.join(',')}` : '/bind';
  const activeAppOnboardingStatus =
    prefs.platform === 'android' ? prefs.onboarding.appsAndroid : prefs.onboarding.appsIos;

  const resolvedReviewFeed = reviewFav
    ? feedMap[reviewFav.snapshot.feedId || reviewFav.id] || feedMap[reviewFav.canonicalId]
    : undefined;

  return (
    <div className="space-y-3.5">
      {/* 1. 顶部 3 格交互统计：已收藏 + 已下载 + 可更新 */}
      <section className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => jumpToFavorites('all')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            已收藏
          </div>
          <div className="text-xl font-bold nw-num leading-none" style={{ color: 'var(--nw-text)' }}>
            {favorites.length}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            收藏明细
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToFavorites('downloaded')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            已下载
          </div>
          <div className="text-xl font-bold nw-num leading-none" style={{ color: 'var(--nw-text)' }}>
            {downloadedCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            已记版本
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToFavorites('updatable')}
          className="nw-card nw-card-press border p-3 text-left space-y-1 min-w-0"
          style={{
            borderColor: updatableCount > 0 ? 'var(--nw-gold-border)' : 'var(--nw-border)'
          }}
        >
          <div className="text-[11px] font-medium truncate" style={{ color: 'var(--nw-muted)' }}>
            可更新
          </div>
          <div
            className="text-xl font-bold nw-num leading-none"
            style={{ color: updatableCount > 0 ? 'var(--nw-gold)' : 'var(--nw-text)' }}
          >
            {updatableCount}
          </div>
          <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
            {updatableCount > 0 ? '点此查看' : '均已最新'}
          </div>
        </button>
      </section>

      {/* 2. 我的收藏（默认折叠只显示统计，点击展开，内按动态/应用/容器分组折叠） */}
      <section
        ref={favSectionRef}
        className="nw-card border p-4 space-y-3 scroll-mt-4"
      >
        <button
          type="button"
          aria-expanded={favSectionOpen}
          onClick={() => setFavSectionOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold">我的收藏</h2>
              <span
                className="px-2 py-0.5 rounded-full border text-xs nw-num"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                {favorites.length} 项
              </span>
              {updatableCount > 0 && (
                <span
                  className="px-2 py-0.5 rounded-full border text-xs font-medium nw-num"
                  style={{
                    backgroundColor: 'var(--nw-gold-soft)',
                    borderColor: 'var(--nw-gold-border)',
                    color: 'var(--nw-gold)'
                  }}
                >
                  {updatableCount} 个可更新
                </span>
              )}
            </div>
            <p className="text-xs nw-num" style={{ color: 'var(--nw-muted)' }}>
              动态 {favoriteGroupCounts.feed} · 应用 {favoriteGroupCounts.app} · 容器 {favoriteGroupCounts.docker}
            </p>
          </div>
          <span
            className="shrink-0 p-1.5 rounded-full"
            style={{ backgroundColor: 'var(--nw-pill)', color: 'var(--nw-muted)' }}
          >
            {favSectionOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {favSectionOpen && (
          <div
            {...favSwipeHandlers}
            className="pt-2.5 border-t space-y-3"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFavFilter('all')}
                  className="px-2.5 py-1 rounded-full text-xs transition-colors"
                  style={
                    favFilter === 'all'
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
                  全部（{favorites.length}）
                </button>
                <button
                  type="button"
                  onClick={() => setFavFilter('downloaded')}
                  className="px-2.5 py-1 rounded-full text-xs transition-colors nw-num"
                  style={
                    favFilter === 'downloaded'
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
                  已下载（{downloadedCount}）
                </button>
                <button
                  type="button"
                  onClick={() => setFavFilter('updatable')}
                  className="px-2.5 py-1 rounded-full text-xs transition-colors nw-num"
                  style={
                    favFilter === 'updatable'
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
                  待更新（{updatableCount}）
                </button>
              </div>

              <div className="relative flex-1 min-w-[140px]">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--nw-muted)' }}
                />
                <input
                  type="search"
                  value={favQuery}
                  onChange={(e) => setFavQuery(e.target.value)}
                  placeholder="搜索收藏..."
                  className="w-full pl-7 pr-2.5 py-1.5 rounded-xl border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--nw-bg)',
                    borderColor: 'var(--nw-border)',
                    color: 'var(--nw-text)'
                  }}
                />
              </div>
            </div>

            {filteredFavorites.length === 0 ? (
              <div className="py-4 text-center space-y-1 text-xs" style={{ color: 'var(--nw-muted)' }}>
                <p className="font-medium" style={{ color: 'var(--nw-text)' }}>
                  {favFilter === 'updatable'
                    ? '当前没有检测到待更新应用'
                    : favFilter === 'downloaded'
                      ? '当前还没有记录已下载的应用'
                      : '还没有匹配的收藏条目'}
                </p>
                <p>
                  {favFilter === 'updatable'
                    ? '所有已记录下载版本的条目均已是目录最新版本，或尚未通过下载入藏记录版本号。'
                    : favFilter === 'downloaded'
                      ? '在「应用」点击「获取」打开外链时会自动记录当前下载版本，便于后续追踪更新。'
                      : '去「应用」或「私服」点亮星标或下载应用，即可保存到本地并检测更新。'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {groupedFavorites.map((grp) => {
                  const isOpen = Boolean(openFavGroups[grp.key]);
                  const grpUpdatable = grp.items.filter((x) => isFavUpdatable(x)).length;
                  return (
                    <div
                      key={grp.key}
                      className="rounded-2xl border overflow-hidden"
                      style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setOpenFavGroups((prev) => ({
                            ...prev,
                            [grp.key]: !prev[grp.key]
                          }))
                        }
                        className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold">{grp.label}</span>
                          <span style={{ color: 'var(--nw-muted)' }} className="nw-num">
                            {grp.items.length} 条
                          </span>
                          {grpUpdatable > 0 && (
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[11px] font-medium nw-num"
                              style={{
                                backgroundColor: 'var(--nw-gold-soft)',
                                color: 'var(--nw-gold)'
                              }}
                            >
                              {grpUpdatable} 可更新
                            </span>
                          )}
                        </div>
                        {isOpen ? (
                          <ChevronUp size={14} style={{ color: 'var(--nw-muted)' }} />
                        ) : (
                          <ChevronDown size={14} style={{ color: 'var(--nw-muted)' }} />
                        )}
                      </button>

                      {isOpen && grp.items.length > 0 && (
                        <div
                          className="px-3 divide-y border-t"
                          style={{
                            backgroundColor: 'var(--nw-card)',
                            borderColor: 'var(--nw-border)'
                          }}
                        >
                          {grp.items.map((fav) => {
                            const safeUrl = sanitizeHttpsUrl(fav.snapshot.url);
                            const latestInfo =
                              latestMap[fav.canonicalId] ||
                              (fav.snapshot.targetId ? latestMap[fav.snapshot.targetId] : undefined);
                            const verStatus = compareVersions(fav.downloadedVersion, latestInfo?.version);
                            const linkedFeed =
                              feedMap[fav.snapshot.feedId || fav.id] || feedMap[fav.canonicalId];
                            const canReview =
                              fav.type === 'feed' ||
                              Boolean(fav.snapshot.feedId) ||
                              Boolean(fav.snapshot.summary) ||
                              Boolean(linkedFeed);

                            return (
                              <div
                                key={fav.canonicalId}
                                className="py-2.5 flex items-start justify-between gap-2 text-xs"
                                style={{ borderColor: 'var(--nw-border)' }}
                              >
                                <div className="min-w-0 space-y-1 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => canReview && setReviewFav(fav)}
                                      className="font-medium leading-snug text-left hover:underline underline-offset-4"
                                    >
                                      {fav.snapshot.title}
                                    </button>
                                    {verStatus === 'update' && latestInfo?.version && (
                                      <a
                                        href={latestInfo.href}
                                        className="px-1.5 py-0.5 rounded-full border text-xs font-medium"
                                        style={{
                                          backgroundColor: 'var(--nw-gold-soft)',
                                          borderColor: 'var(--nw-gold-border)',
                                          color: 'var(--nw-gold)'
                                        }}
                                      >
                                        有新版 v{latestInfo.version}
                                      </a>
                                    )}
                                    {verStatus === 'current' && fav.downloadedVersion && (
                                      <span
                                        className="px-1.5 py-0.5 rounded-full border text-xs"
                                        style={{
                                          backgroundColor: 'var(--nw-surface)',
                                          borderColor: 'var(--nw-border)',
                                          color: 'var(--nw-muted)'
                                        }}
                                      >
                                        已是最新
                                      </span>
                                    )}
                                  </div>
                                  <div
                                    className="flex flex-wrap items-center gap-2"
                                    style={{ color: 'var(--nw-muted)' }}
                                  >
                                    {fav.downloadedVersion ? (
                                      <span>
                                        已下载 v{fav.downloadedVersion}
                                        {fav.downloadedAt
                                          ? `（${formatRelativeTime(fav.downloadedAt)}）`
                                          : ''}
                                      </span>
                                    ) : (
                                      <span>离线快照已保存</span>
                                    )}
                                    {canReview && (
                                      <button
                                        type="button"
                                        onClick={() => setReviewFav(fav)}
                                        className="underline underline-offset-4"
                                        style={{ color: 'var(--nw-text)' }}
                                      >
                                        回顾详情
                                      </button>
                                    )}
                                    {latestInfo && (
                                      <a
                                        href={latestInfo.href}
                                        className="underline underline-offset-4"
                                        style={{ color: 'var(--nw-text)' }}
                                      >
                                        站内查看
                                      </a>
                                    )}
                                    {safeUrl && (
                                      <a
                                        href={safeUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-0.5 underline underline-offset-4"
                                        style={{ color: 'var(--nw-text)' }}
                                      >
                                        <span>原链接</span>
                                        <ExternalLink size={11} />
                                      </a>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`移除 ${fav.snapshot.title}`}
                                  onClick={() => {
                                    removeFavorite(fav.type, fav.id);
                                    showToast('已移除收藏');
                                  }}
                                  className="shrink-0 p-1.5 rounded-lg border"
                                  style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {isOpen && grp.items.length === 0 && (
                        <div
                          className="px-3 py-2.5 text-xs border-t"
                          style={{
                            backgroundColor: 'var(--nw-card)',
                            borderColor: 'var(--nw-border)',
                            color: 'var(--nw-muted)'
                          }}
                        >
                          暂无{grp.label}收藏
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. 我的软件源统计卡 + 偏好设置二级菜单列表卡 */}
      <section
        className="nw-card border divide-y text-xs overflow-hidden"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        <button
          type="button"
          onClick={() => setActiveSubmenu('sources')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Package size={15} style={{ color: 'var(--nw-gold)' }} className="shrink-0" />
            <span className="font-medium text-sm">我的软件源</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0" style={{ color: 'var(--nw-muted)' }}>
            <span
              className="px-2 py-0.5 rounded-full border text-xs nw-num"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              已添加 {customSources.length} 个
            </span>
            <ChevronRight size={14} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubmenu('prefs')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal size={15} style={{ color: 'var(--nw-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">偏好设置</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0 truncate" style={{ color: 'var(--nw-muted)' }}>
            <span>
              {prefs.platform === 'android' ? '安卓' : 'iOS'} · {THEME_LABELS[prefs.theme]}
              {prefs.mirror.enabled ? ' · 镜像开' : ''}
            </span>
            <ChevronRight size={14} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubmenu('telegram')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Bell size={15} style={{ color: 'var(--nw-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">提醒更新</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0" style={{ color: 'var(--nw-muted)' }}>
            <span>{prefs.botRemindersEnabled ? '已绑定' : '未绑定'}</span>
            <ChevronRight size={14} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubmenu('backup')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Download size={15} style={{ color: 'var(--nw-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">备份与恢复</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0" style={{ color: 'var(--nw-muted)' }}>
            <span>JSON 导入 / 导出</span>
            <ChevronRight size={14} />
          </span>
        </button>
      </section>

      {/* 4. 标准 App 入口：加入群组 / 关于 / 检查更新 / 协议隐私 / 开源仓库 */}
      <section
        className="nw-card border divide-y text-xs overflow-hidden"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        {safeGroupUrl ? (
          <a
            href={safeGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <MessageSquare size={14} style={{ color: 'var(--nw-gold)' }} />
              <span>加入 Telegram 群组</span>
            </span>
            <ExternalLink size={13} style={{ color: 'var(--nw-muted)' }} />
          </a>
        ) : (
          <div
            className="w-full px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <MessageSquare size={14} style={{ color: 'var(--nw-muted)' }} />
              <span>加入 Telegram 群组</span>
            </span>
            <span style={{ color: 'var(--nw-muted)' }}>待站长填地址</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setInfoModal('about')}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Info size={14} style={{ color: 'var(--nw-muted)' }} />
            <span>关于新世界</span>
          </span>
          <ChevronRight size={14} style={{ color: 'var(--nw-muted)' }} />
        </button>

        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={checkingUpdate}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left disabled:opacity-60"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <RefreshCw size={14} className={checkingUpdate ? 'animate-spin' : ''} style={{ color: 'var(--nw-muted)' }} />
            <span>检查更新</span>
          </span>
          <span className="nw-num" style={{ color: 'var(--nw-muted)' }}>
            v{appVersion}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setInfoModal('legal')}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Shield size={14} style={{ color: 'var(--nw-muted)' }} />
            <span>用户协议与隐私说明</span>
          </span>
          <ChevronRight size={14} style={{ color: 'var(--nw-muted)' }} />
        </button>

        {safeRepoUrl && (
          <a
            href={safeRepoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <span className="font-medium">开源仓库（GitHub）</span>
            <ExternalLink size={13} style={{ color: 'var(--nw-muted)' }} />
          </a>
        )}
      </section>

      {/* 二级菜单抽屉 */}
      {activeSubmenu && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setActiveSubmenu(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="我的二级菜单"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[84dvh] nw-sheet border-t p-4 pt-3 overflow-y-auto space-y-4"
            style={{
              color: 'var(--nw-text)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div className="nw-sheet-handle" />
            <div
              className="flex items-center justify-between gap-2 pb-2.5 border-b"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <h3 className="text-sm font-semibold">
                {activeSubmenu === 'prefs'
                  ? '偏好设置'
                  : activeSubmenu === 'sources'
                    ? `我的软件源（${customSources.length}）`
                    : activeSubmenu === 'telegram'
                      ? '提醒更新'
                      : '备份与恢复'}
              </h3>
              <button
                type="button"
                aria-label="关闭二级菜单"
                onClick={() => setActiveSubmenu(null)}
                className="p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            {activeSubmenu === 'prefs' && (
              <div className="space-y-4 text-xs">
                {/* 外观模式（全站唯一切换处） */}
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">外观模式</div>
                    <div style={{ color: 'var(--nw-muted)' }}>支持深色、浅色或跟随系统</div>
                  </div>
                  <div
                    className="inline-flex rounded-full p-0.5 border"
                    style={{ backgroundColor: 'var(--nw-bg)', borderColor: 'var(--nw-border)' }}
                  >
                    {(
                      [
                        { id: 'dark', label: '深色' },
                        { id: 'light', label: '浅色' },
                        { id: 'system', label: '系统' }
                      ] as const
                    ).map((opt) => {
                      const active = prefs.theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleThemeChange(opt.id)}
                          className="px-2.5 py-1 rounded-full transition-colors"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--nw-gold)',
                                  color: 'var(--nw-gold-fg)',
                                  fontWeight: 600
                                }
                              : { color: 'var(--nw-muted)' }
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 应用图标切换（专业门光 vs 一家三口萌系小猪） */}
                <div
                  className="pt-3 border-t space-y-2.5"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  <div>
                    <div className="text-sm font-semibold">修改图标</div>
                    <div style={{ color: 'var(--nw-muted)' }}>切换顶部品牌标识与桌面快捷图标风格</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        {
                          id: 'pro',
                          label: '专业门光',
                          desc: '苹果极简立方体',
                          src: '/icons/icon-192.png?v=20'
                        },
                        {
                          id: 'piggy',
                          label: '一家三口小猪',
                          desc: '治愈萌系风格',
                          src: '/icons/themes/piggy-192.png?v=20'
                        }
                      ] as const
                    ).map((opt) => {
                      const active = (prefs.appIcon || 'pro') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            savePrefs({ appIcon: opt.id as AppIconTheme });
                            showToast(`已切换为「${opt.label}」图标`);
                          }}
                          className="flex items-center gap-2.5 p-2.5 rounded-2xl border text-left transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--nw-gold-soft)' : 'var(--nw-surface)',
                            borderColor: active ? 'var(--nw-gold-border)' : 'var(--nw-border)'
                          }}
                        >
                          <img
                            src={opt.src}
                            alt={opt.label}
                            className="w-10 h-10 rounded-xl border object-cover shrink-0"
                            style={{ borderColor: 'var(--nw-border)' }}
                          />
                          <div className="min-w-0">
                            <div
                              className="font-semibold truncate"
                              style={{ color: active ? 'var(--nw-gold)' : 'var(--nw-text)' }}
                            >
                              {opt.label}
                            </div>
                            <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
                              {opt.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 应用平台切换 */}
                <div
                  className="pt-3 border-t flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  <div>
                    <div className="text-sm font-semibold">应用平台</div>
                    <div style={{ color: 'var(--nw-muted)' }}>影响「发现 → 应用动态」与「应用」页</div>
                  </div>
                  <div
                    className="inline-flex rounded-full p-0.5 border"
                    style={{ backgroundColor: 'var(--nw-bg)', borderColor: 'var(--nw-border)' }}
                  >
                    {(
                      [
                        { id: 'ios', label: 'iOS' },
                        { id: 'android', label: '安卓' }
                      ] as const
                    ).map((opt) => {
                      const active = prefs.platform === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handlePlatformChange(opt.id)}
                          className="px-3 py-1 rounded-full transition-colors"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--nw-gold)',
                                  color: 'var(--nw-gold-fg)',
                                  fontWeight: 600
                                }
                              : { color: 'var(--nw-muted)' }
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 镜像下载加速 */}
                <div
                  className="pt-3 border-t space-y-2.5"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">镜像下载加速</div>
                      <div style={{ color: 'var(--nw-muted)' }}>开启后 GitHub Release 走镜像前缀</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs.mirror.enabled}
                      onClick={handleToggleMirror}
                      className="px-3 py-1 rounded-full border transition-colors"
                      style={
                        prefs.mirror.enabled
                          ? {
                              backgroundColor: 'var(--nw-gold)',
                              color: 'var(--nw-gold-fg)',
                              borderColor: 'var(--nw-gold)',
                              fontWeight: 600
                            }
                          : {
                              backgroundColor: 'var(--nw-surface)',
                              color: 'var(--nw-muted)',
                              borderColor: 'var(--nw-border)'
                            }
                      }
                    >
                      {prefs.mirror.enabled ? '已开启' : '已关闭'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
                    {(siteConfig?.mirrors || []).map((mirror) => {
                      const active =
                        prefs.mirror.enabled &&
                        !prefs.mirror.customPrefix &&
                        prefs.mirror.activeMirrorId === mirror.id;
                      return (
                        <button
                          key={mirror.id}
                          type="button"
                          onClick={() => handleSelectMirror(mirror.id)}
                          className="shrink-0 px-2.5 py-1 rounded-full border transition-colors"
                          style={
                            active
                              ? {
                                  backgroundColor: 'var(--nw-gold-soft)',
                                  color: 'var(--nw-gold)',
                                  borderColor: 'var(--nw-gold-border)',
                                  fontWeight: 600
                                }
                              : {
                                  backgroundColor: 'var(--nw-surface)',
                                  color: 'var(--nw-muted)',
                                  borderColor: 'var(--nw-border)'
                                }
                          }
                        >
                          {mirror.name}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={customMirrorInput}
                      onChange={(e) => {
                        setCustomMirrorInput(e.target.value);
                        if (mirrorError) setMirrorError(null);
                      }}
                      placeholder="可选：自定义镜像前缀（如 https://ghfast.top/）"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border outline-none"
                      style={{
                        backgroundColor: 'var(--nw-bg)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleSaveCustomMirror}
                      className="shrink-0 px-3 py-1.5 rounded-xl border font-medium"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      保存
                    </button>
                  </div>
                  {mirrorError && <p style={{ color: '#f87171' }}>{mirrorError}</p>}
                </div>

                {/* 新手引导重置 */}
                <div
                  className="pt-3 border-t space-y-2"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <Compass size={14} style={{ color: 'var(--nw-muted)' }} />
                    <span>新手引导</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleResetOnboarding('apps')}
                      className="px-3 py-2 rounded-xl border text-left space-y-0.5"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <div className="font-medium">重置应用引导</div>
                      <div style={{ color: 'var(--nw-muted)' }}>
                        当前：{formatObStatus(activeAppOnboardingStatus)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResetOnboarding('selfhost')}
                      className="px-3 py-2 rounded-xl border text-left space-y-0.5"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <div className="font-medium">重置私服引导</div>
                      <div style={{ color: 'var(--nw-muted)' }}>
                        当前：{formatObStatus(prefs.onboarding.selfhost)}
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeSubmenu === 'sources' && (
              <div className="space-y-3 text-xs">
                <form noValidate onSubmit={handleQuickAddSource} className="flex items-center gap-2">
                  <input
                    type="url"
                    inputMode="url"
                    value={newSourceUrl}
                    onChange={(e) => {
                      setNewSourceUrl(e.target.value);
                      if (newSourceError) setNewSourceError(null);
                    }}
                    placeholder="粘贴 https:// AltSource / F-Droid 或 t.me/ 频道"
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border outline-none"
                    style={{
                      backgroundColor: 'var(--nw-bg)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  />
                  <button
                    type="submit"
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border font-medium"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <Plus size={13} />
                    <span>添加</span>
                  </button>
                </form>
                {newSourceError && <p style={{ color: '#f87171' }}>{newSourceError}</p>}

                {customSources.length === 0 ? (
                  <p style={{ color: 'var(--nw-muted)' }}>
                    尚未添加自定义源，可直接在上方粘贴地址添加，或去「应用 → 我的软件源」勾选推荐公开源。
                  </p>
                ) : (
                  <div className="divide-y" style={{ borderColor: 'var(--nw-border)' }}>
                    {customSources.map((src) => (
                      <div
                        key={src.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                        style={{ borderColor: 'var(--nw-border)' }}
                      >
                        <div className="min-w-0 space-y-0.5 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium truncate">{src.name}</span>
                            <span
                              className="shrink-0 px-1.5 py-0.5 rounded-full border text-[11px]"
                              style={{
                                backgroundColor: 'var(--nw-surface)',
                                borderColor: 'var(--nw-border)',
                                color: 'var(--nw-muted)'
                              }}
                            >
                              {src.platform === 'android' ? '安卓' : 'iOS'} · {src.kind}
                            </span>
                          </div>
                          <div className="truncate" style={{ color: 'var(--nw-muted)' }}>
                            {src.url}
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
                            aria-label="删除源"
                            onClick={() => {
                              removeCustomSource(src.id);
                              showToast('已删除软件源');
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
                )}

                <div className="flex justify-end pt-1">
                  <a
                    href="/apps"
                    className="underline underline-offset-4"
                    style={{ color: 'var(--nw-muted)' }}
                  >
                    前往「应用 → 我的软件源」管理或勾选公开预设 &rsaquo;
                  </a>
                </div>
              </div>
            )}

            {activeSubmenu === 'telegram' && (
              <div className="space-y-4 text-xs">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">Bot 更新提醒</div>
                      <div style={{ color: 'var(--nw-muted)' }}>仅推送收藏项目的新版本动态</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !prefs.botRemindersEnabled;
                        savePrefs({ botRemindersEnabled: next });
                        showToast(next ? '已标记为已绑定（需配合 Bot Token 推送）' : '已切换为未绑定');
                      }}
                      className="shrink-0 px-2.5 py-1 rounded-full border transition-colors"
                      style={
                        prefs.botRemindersEnabled
                          ? {
                              backgroundColor: 'var(--nw-gold-soft)',
                              borderColor: 'var(--nw-gold-border)',
                              color: 'var(--nw-gold)',
                              fontWeight: 600
                            }
                          : {
                              backgroundColor: 'var(--nw-surface)',
                              borderColor: 'var(--nw-border)',
                              color: 'var(--nw-muted)'
                            }
                      }
                    >
                      {prefs.botRemindersEnabled ? '已绑定' : '未绑定'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <code
                      className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded-xl border font-mono"
                      style={{
                        backgroundColor: 'var(--nw-bg)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-muted)'
                      }}
                    >
                      {bindCommand}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText(bindCommand, '已复制绑定指令')}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border font-medium"
                      style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-text)' }}
                    >
                      <Copy size={12} />
                      <span>复制指令</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2" style={{ color: 'var(--nw-muted)' }}>
                    <span>
                      {safeBotUrl
                        ? `已配置订阅 Bot：@${botHandle}`
                        : siteConfig?.telegramBotNote || '待站长接入 Bot Token 后启用'}
                    </span>
                    {safeBotUrl && (
                      <a
                        href={safeBotUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 inline-flex items-center gap-1 underline underline-offset-4"
                        style={{ color: 'var(--nw-text)' }}
                      >
                        <span>打开 Bot</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeSubmenu === 'backup' && (
              <div className="space-y-3 text-xs">
                <p style={{ color: 'var(--nw-muted)' }}>
                  导出完整 JSON 备份你的收藏夹、软件源、平台与外观设置，防止换机或清理浏览器数据时丢失。
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleOpenExport}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border font-medium"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <Download size={13} />
                    <span>导出备份</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSubmenu(null);
                      setImportFeedback(null);
                      setImportModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border font-medium"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <Upload size={13} />
                    <span>导入恢复</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 收藏详情回顾抽屉 */}
      {reviewFav && (
        <Suspense fallback={null}>
          <ReviewFavoriteModal
            fav={reviewFav}
            resolvedFeed={resolvedReviewFeed}
            latestHref={latestMap[reviewFav.canonicalId]?.href}
            onClose={() => setReviewFav(null)}
          />
        </Suspense>
      )}

      {/* 导出 JSON 抽屉 */}
      {exportModalJson && (
        <Suspense fallback={null}>
          <ExportBackupModal
            exportJson={exportModalJson}
            onClose={() => setExportModalJson(null)}
            onCopy={(text, msg) => void copyText(text, msg)}
            onDownload={handleDownloadExport}
          />
        </Suspense>
      )}

      {/* 导入 JSON 抽屉 */}
      {importModalOpen && (
        <Suspense fallback={null}>
          <ImportBackupModal
            importText={importText}
            importFeedback={importFeedback}
            onChangeText={setImportText}
            onFileChange={handleFileImport}
            onConfirm={handleConfirmImport}
            onClose={() => setImportModalOpen(false)}
          />
        </Suspense>
      )}

      {/* 关于 / 协议抽屉 */}
      {infoModal && (
        <Suspense fallback={null}>
          <InfoLegalModal
            mode={infoModal}
            appVersion={appVersion}
            siteConfig={siteConfig}
            onClose={() => setInfoModal(null)}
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
