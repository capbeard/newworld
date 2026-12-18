import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ChevronRight,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Info,
  MessageSquare,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Trash2,
  Upload,
  X,
  Zap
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
import {
  STORAGE_CHANGE_EVENT,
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
  CustomSource,
  FavoriteRecord,
  FavoriteType,
  FeedItem,
  Platform,
  SiteConfig,
  ThemeMode,
  UserPrefs
} from '@/types/contract';

const FAVORITE_TYPE_LABELS: Record<'all' | FavoriteType, string> = {
  all: '全部',
  feed: '动态',
  app: '应用',
  docker: '容器',
  guide: '教程',
  enhancement: '增强'
};

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function MePanel() {
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [latestMap, setLatestMap] = useState<
    Record<string, { version?: string; href: string }>
  >({});
  const [feedMap, setFeedMap] = useState<Record<string, FeedItem>>({});
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [customSources, setCustomSources] = useState<CustomSource[]>([]);

  const [favQuery, setFavQuery] = useState('');
  const [favTypeFilter, setFavTypeFilter] = useState<'all' | FavoriteType>('all');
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
  const [customChannelInput, setCustomChannelInput] = useState('');
  const [tgOverrideError, setTgOverrideError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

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
    setCustomChannelInput(nextPrefs.telegramOverride?.channelUrl || '');
    setCustomSources(getCustomSources());
  }, []);

  useEffect(() => {
    syncAll();
    void fetchSiteConfig().then(setSiteConfig);
    void Promise.all([
      fetchIosApps().catch(() => null),
      fetchAndroidApps().catch(() => null),
      fetchDockerProjects().catch(() => null),
      fetchFeedLatest().catch(() => null)
    ]).then(([iosRes, androidRes, dockerRes, feedRes]) => {
      const map: Record<string, { version?: string; href: string }> = {};
      for (const app of [...(iosRes?.items || []), ...(androidRes?.items || [])]) {
        map[app.canonicalId] = {
          version: app.latestVersion || app.channels[0]?.version,
          href: `/apps?app=${encodeURIComponent(app.canonicalId)}`
        };
      }
      for (const proj of dockerRes?.items || []) {
        map[proj.canonicalId] = {
          version: proj.latestVersion,
          href: `/selfhost?project=${encodeURIComponent(proj.canonicalId)}`
        };
      }
      setLatestMap(map);

      const fMap: Record<string, FeedItem> = {};
      for (const item of feedRes?.items || []) {
        fMap[item.id] = item;
        if (item.targetId) fMap[item.targetId] = item;
      }
      setFeedMap(fMap);
    });
    const onChange = () => syncAll();
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncAll]);

  const filteredFavorites = useMemo(() => {
    const q = favQuery.trim().toLowerCase();
    return favorites.filter((item) => {
      if (favTypeFilter === 'feed') {
        if (item.type !== 'feed' && !item.snapshot.feedId) return false;
      } else if (favTypeFilter !== 'all' && item.type !== favTypeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.snapshot.title.toLowerCase().includes(q) ||
        item.snapshot.summary.toLowerCase().includes(q)
      );
    });
  }, [favorites, favQuery, favTypeFilter]);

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

  const handleSaveCustomChannel = () => {
    const ch = customChannelInput.trim();
    if (ch && !isSafeHttpsUrl(ch)) {
      setTgOverrideError('自定义频道仅允许 https:// 开头的安全地址');
      return;
    }
    setTgOverrideError(null);
    savePrefs({
      telegramOverride: {
        channelUrl: ch,
        feedbackUrl: ''
      }
    });
    showToast(ch ? '已保存自定义 Telegram 频道' : '已恢复官方默认频道');
  };

  const handleResetCustomChannel = () => {
    setTgOverrideError(null);
    setCustomChannelInput('');
    savePrefs({
      telegramOverride: {
        channelUrl: '',
        feedbackUrl: ''
      }
    });
    showToast('已恢复官方默认频道');
  };

  const handleOpenExport = () => {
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

  const appVersion = siteConfig?.appVersion || '1.2.2';
  const safeRepoUrl = sanitizeHttpsUrl(siteConfig?.repoUrl);
  const safeGroupUrl = sanitizeHttpsUrl(
    siteConfig?.telegramGroupUrl || siteConfig?.telegramFeedbackUrl
  );
  const officialChannelUrl = sanitizeHttpsUrl(siteConfig?.telegramChannelUrl);
  const customChannelUrl = sanitizeHttpsUrl(prefs.telegramOverride?.channelUrl);
  const effectiveChannelUrl = customChannelUrl || officialChannelUrl;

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
    <div className="space-y-3">
      {/* 1. 顶部 3 格概览 */}
      <section className="grid grid-cols-3 gap-2 text-center">
        <div
          className="rounded-2xl border p-2.5"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <div className="text-base font-semibold">{favorites.length}</div>
          <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            我的收藏
          </div>
        </div>
        <div
          className="rounded-2xl border p-2.5"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <div className="text-base font-semibold">{customSources.length}</div>
          <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            自填软件源
          </div>
        </div>
        <div
          className="rounded-2xl border p-2.5"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <div className="text-base font-semibold truncate">{appVersion.split('-')[0]}</div>
          <div className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            当前版本
          </div>
        </div>
      </section>

      {/* 2. 我的收藏（高频：含动态筛选、详情回顾与版本对比） */}
      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">我的收藏</h2>
          <div className="relative w-36">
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
              className="w-full pl-7 pr-2.5 py-1 rounded-lg border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nw-bg)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
          {(['all', 'feed', 'app', 'docker', 'guide'] as const).map((t) => {
            const active = favTypeFilter === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setFavTypeFilter(t)}
                className="shrink-0 px-2.5 py-1 rounded-full text-xs transition-colors"
                style={
                  active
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
                {FAVORITE_TYPE_LABELS[t]}
              </button>
            );
          })}
        </div>

        {filteredFavorites.length === 0 ? (
          <div className="py-4 text-center space-y-1 text-xs" style={{ color: 'var(--nw-muted)' }}>
            <p className="font-medium" style={{ color: 'var(--nw-text)' }}>
              {favTypeFilter === 'feed' ? '还没有收藏动态条目' : '还没有收藏任何条目'}
            </p>
            <p>去「发现」「应用」或「私服」点亮星标或下载应用，即可保存到本地并回顾详情。</p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--nw-border)' }}>
            {filteredFavorites.map((fav) => {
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
                      <span>{FAVORITE_TYPE_LABELS[fav.type] || '收藏'}</span>
                      {fav.downloadedVersion ? (
                        <span>
                          · 已下载 v{fav.downloadedVersion}
                          {fav.downloadedAt ? `（${formatRelativeTime(fav.downloadedAt)}）` : ''}
                        </span>
                      ) : (
                        <span>· 离线快照已保存</span>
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
      </section>

      {/* 3. 应用平台切换（全局影响发现与软件源） */}
      <section
        className="rounded-2xl border p-3.5 space-y-2"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Smartphone size={14} style={{ color: 'var(--nw-muted)' }} />
              <h2 className="text-sm font-semibold">应用平台</h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
              切换「发现 → 应用动态」与「应用」页默认平台
            </p>
          </div>
          <div
            className="shrink-0 inline-flex rounded-full p-0.5 border text-xs"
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
      </section>

      {/* 4. 镜像下载加速开关 */}
      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Zap size={14} style={{ color: 'var(--nw-muted)' }} />
              <h2 className="text-sm font-semibold">镜像下载加速</h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
              开启后 GitHub Release 下载走镜像前缀，关闭则直连官方
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.mirror.enabled}
            onClick={handleToggleMirror}
            className="shrink-0 px-3 py-1 rounded-full text-xs border transition-colors"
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
                className="shrink-0 px-2.5 py-1 rounded-full text-xs border transition-colors"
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

        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={customMirrorInput}
              onChange={(e) => {
                setCustomMirrorInput(e.target.value);
                if (mirrorError) setMirrorError(null);
              }}
              placeholder="可选：自定义镜像前缀（如 https://ghfast.top/）"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nw-bg)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            />
            <button
              type="button"
              onClick={handleSaveCustomMirror}
              className="shrink-0 px-3 py-1.5 rounded-xl border text-xs font-medium"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              保存
            </button>
          </div>
          {mirrorError && (
            <p className="text-xs" style={{ color: '#f87171' }}>
              {mirrorError}
            </p>
          )}
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            镜像为第三方转发加速，重要安装包请核对官方哈希或切回直连。
          </p>
        </div>
      </section>

      {/* 5. 我的自填源速览 */}
      <section
        className="rounded-2xl border p-3.5 space-y-2"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">我的软件源（{customSources.length}）</h2>
          <a
            href="/apps"
            className="text-xs underline underline-offset-4"
            style={{ color: 'var(--nw-muted)' }}
          >
            去「应用」管理
          </a>
        </div>
        {customSources.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
            尚未添加自定义源，可在「应用 → 我的软件源」勾选推荐公开源或手动粘贴。
          </p>
        ) : (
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
                <button
                  type="button"
                  aria-label="删除源"
                  onClick={() => {
                    removeCustomSource(src.id);
                    showToast('已删除软件源');
                  }}
                  className="shrink-0 p-1.5 rounded-lg border"
                  style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6. Telegram 更新提醒 */}
      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Bell size={14} style={{ color: 'var(--nw-muted)' }} />
              <h2 className="text-sm font-semibold">Telegram 更新提醒</h2>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
              根据收藏生成绑定指令，仅推关注项目的新版本动态
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !prefs.botRemindersEnabled;
              savePrefs({ botRemindersEnabled: next });
              showToast(next ? '已标记为已绑定（需配合 Bot Token 推送）' : '已切换为未绑定');
            }}
            className="shrink-0 px-2.5 py-1 rounded-full border text-xs transition-colors"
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

        <div
          className="pt-2 border-t space-y-2 text-xs"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <code
              className="flex-1 min-w-0 truncate px-2 py-1 rounded border font-mono text-xs"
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
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium"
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
      </section>

      {/* 7. 重新查看新手引导 */}
      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div>
          <div className="flex items-center gap-1.5">
            <Compass size={14} style={{ color: 'var(--nw-muted)' }} />
            <h2 className="text-sm font-semibold">新手引导</h2>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
            重置引导状态后，进入对应页面将重新展示首次四步引导
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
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
            <div className="font-medium">重新查看应用引导</div>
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
            <div className="font-medium">重新查看私服引导</div>
            <div style={{ color: 'var(--nw-muted)' }}>
              当前：{formatObStatus(prefs.onboarding.selfhost)}
            </div>
          </button>
        </div>
        <div className="flex items-center justify-between text-xs pt-0.5" style={{ color: 'var(--nw-muted)' }}>
          <a href="/apps" className="underline underline-offset-4" style={{ color: 'var(--nw-text)' }}>
            前往应用页查看引导 &rsaquo;
          </a>
          <a href="/selfhost" className="underline underline-offset-4" style={{ color: 'var(--nw-text)' }}>
            前往私服页查看引导 &rsaquo;
          </a>
        </div>
      </section>

      {/* 8. 备份与恢复（换机/清缓存低频使用） */}
      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div>
          <h2 className="text-sm font-semibold">备份与恢复</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
            导出 JSON 备份收藏、软件源与设置，防止换机或清理浏览器数据时丢失
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleOpenExport}
            className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium"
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
              setImportFeedback(null);
              setImportModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium"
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
      </section>

      {/* 9. 外观模式（顶部已有快捷按钮） */}
      <section
        className="rounded-2xl border p-3.5 flex items-center justify-between gap-2"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <h2 className="text-sm font-semibold">外观模式</h2>
        <div
          className="inline-flex rounded-full p-0.5 border text-xs"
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
      </section>

      {/* 10. 自定义 Telegram 频道（留空默认官方，填写覆盖） */}
      <section
        className="rounded-2xl border p-3.5 space-y-2.5"
        style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
      >
        <div>
          <h2 className="text-sm font-semibold">自定义 Telegram 频道</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--nw-muted)' }}>
            留空默认使用官方频道（{officialChannelUrl || siteConfig?.telegramNote || '待站长确认'}），填写后本地覆盖生效
          </p>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={customChannelInput}
              onChange={(e) => {
                setCustomChannelInput(e.target.value);
                if (tgOverrideError) setTgOverrideError(null);
              }}
              placeholder="https://t.me/your_channel"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--nw-bg)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            />
            <button
              type="button"
              onClick={handleSaveCustomChannel}
              className="shrink-0 px-3 py-1.5 rounded-xl border text-xs font-medium"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              保存
            </button>
            {customChannelUrl && (
              <button
                type="button"
                onClick={handleResetCustomChannel}
                className="shrink-0 px-2.5 py-1.5 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--nw-bg)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }}
              >
                默认
              </button>
            )}
          </div>
          {tgOverrideError && (
            <p className="text-xs" style={{ color: '#f87171' }}>
              {tgOverrideError}
            </p>
          )}
        </div>
      </section>

      {/* 11. 标准 App 入口：加入群组 / 官方频道 / 关于 / 检查更新 / 协议隐私 / 开源仓库 */}
      <section
        className="rounded-2xl border divide-y text-xs"
        style={{
          backgroundColor: 'var(--nw-card)',
          borderColor: 'var(--nw-border)'
        }}
      >
        {safeGroupUrl ? (
          <a
            href={safeGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2"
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
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <MessageSquare size={14} style={{ color: 'var(--nw-muted)' }} />
              <span>加入 Telegram 群组</span>
            </span>
            <span style={{ color: 'var(--nw-muted)' }}>待站长填地址</span>
          </div>
        )}

        {effectiveChannelUrl ? (
          <a
            href={effectiveChannelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <span className="font-medium">Telegram 官方频道</span>
            <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--nw-muted)' }}>
              <span>{customChannelUrl ? '自定义覆盖' : '官方默认'}</span>
              <ExternalLink size={13} />
            </span>
          </a>
        ) : (
          <div
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <span className="font-medium">Telegram 官方频道</span>
            <span style={{ color: 'var(--nw-muted)' }}>
              {siteConfig?.telegramNote || '待站长确认'}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setInfoModal('about')}
          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left"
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
          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left disabled:opacity-60"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <RefreshCw size={14} className={checkingUpdate ? 'animate-spin' : ''} style={{ color: 'var(--nw-muted)' }} />
            <span>检查更新</span>
          </span>
          <span style={{ color: 'var(--nw-muted)' }}>v{appVersion}</span>
        </button>

        <button
          type="button"
          onClick={() => setInfoModal('legal')}
          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left"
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
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <span className="font-medium">开源仓库（GitHub）</span>
            <ExternalLink size={13} style={{ color: 'var(--nw-muted)' }} />
          </a>
        )}
      </section>

      {/* 收藏详情回顾抽屉 */}
      {reviewFav && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setReviewFav(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={reviewFav.snapshot.title}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[82dvh] rounded-t-2xl border-t p-4 overflow-y-auto space-y-3 shadow-2xl"
            style={{
              backgroundColor: 'var(--nw-sheet-bg)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div
              className="flex items-start justify-between gap-2 pb-2 border-b"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <h3 className="text-sm font-semibold leading-snug">{reviewFav.snapshot.title}</h3>
              <button
                type="button"
                aria-label="关闭详情回顾"
                onClick={() => setReviewFav(null)}
                className="shrink-0 p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--nw-muted)' }}>
              <span>{FAVORITE_TYPE_LABELS[reviewFav.type] || '收藏'}</span>
              {(reviewFav.snapshot.sourceName || resolvedReviewFeed?.sources[0]?.name) && (
                <span>
                  · 来源：{reviewFav.snapshot.sourceName || resolvedReviewFeed?.sources[0]?.name}
                </span>
              )}
              {(reviewFav.snapshot.publishedAt || resolvedReviewFeed?.publishedAt) && (
                <span>
                  · {formatShortDate(reviewFav.snapshot.publishedAt || resolvedReviewFeed?.publishedAt)}
                </span>
              )}
            </div>

            {(reviewFav.snapshot.summary || resolvedReviewFeed?.summary) && (
              <p className="text-xs leading-relaxed">
                {reviewFav.snapshot.summary || resolvedReviewFeed?.summary}
              </p>
            )}

            {((reviewFav.snapshot.keyPoints && reviewFav.snapshot.keyPoints.length > 0) ||
              (resolvedReviewFeed?.keyPoints && resolvedReviewFeed.keyPoints.length > 0)) && (
              <div
                className="p-3 rounded-xl border space-y-1.5 text-xs"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)'
                }}
              >
                <div className="font-semibold">核心要点</div>
                <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--nw-muted)' }}>
                  {(
                    (reviewFav.snapshot.keyPoints && reviewFav.snapshot.keyPoints.length > 0
                      ? reviewFav.snapshot.keyPoints
                      : resolvedReviewFeed?.keyPoints) || []
                  ).map((pt, i) => (
                    <li key={i} className="leading-relaxed">
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(reviewFav.snapshot.background ||
              resolvedReviewFeed?.background ||
              resolvedReviewFeed?.detail) && (
              <div
                className="p-3 rounded-xl border space-y-1 text-xs leading-relaxed"
                style={{
                  backgroundColor: 'var(--nw-bg)',
                  borderColor: 'var(--nw-border)'
                }}
              >
                <div className="font-semibold">背景说明</div>
                <p style={{ color: 'var(--nw-muted)' }}>
                  {reviewFav.snapshot.background ||
                    resolvedReviewFeed?.background ||
                    resolvedReviewFeed?.detail}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1 text-xs">
              {latestMap[reviewFav.canonicalId] && (
                <a
                  href={latestMap[reviewFav.canonicalId].href}
                  className="flex-1 py-2.5 rounded-xl text-center font-semibold"
                  style={{
                    backgroundColor: 'var(--nw-gold)',
                    color: 'var(--nw-gold-fg)'
                  }}
                >
                  前往对应页面查看
                </a>
              )}
              {sanitizeHttpsUrl(
                reviewFav.snapshot.url || resolvedReviewFeed?.sources[0]?.url
              ) && (
                <a
                  href={
                    sanitizeHttpsUrl(
                      reviewFav.snapshot.url || resolvedReviewFeed?.sources[0]?.url
                    )!
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1 py-2.5 rounded-xl border font-medium"
                  style={{
                    backgroundColor: 'var(--nw-surface)',
                    borderColor: 'var(--nw-border)',
                    color: 'var(--nw-text)'
                  }}
                >
                  <span>前往原链接</span>
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 导出 JSON 抽屉 */}
      {exportModalJson && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setExportModalJson(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="导出备份"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[82dvh] rounded-t-2xl border-t p-4 overflow-y-auto space-y-3 shadow-2xl"
            style={{
              backgroundColor: 'var(--nw-sheet-bg)',
              borderColor: 'var(--nw-border)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <h3 className="text-sm font-semibold">导出备份（version: 3）</h3>
              <button
                type="button"
                onClick={() => setExportModalJson(null)}
                className="p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>
            <pre
              className="p-3 rounded-xl border font-mono text-xs overflow-x-auto max-h-60"
              style={{
                backgroundColor: 'var(--nw-bg)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
            >
              {exportModalJson}
            </pre>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copyText(exportModalJson, '已复制完整备份 JSON')}
                className="py-2 rounded-xl border text-xs font-medium"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-text)'
                }}
              >
                一键复制
              </button>
              <button
                type="button"
                onClick={handleDownloadExport}
                className="py-2 rounded-xl text-xs font-semibold"
                style={{ backgroundColor: 'var(--nw-gold)', color: 'var(--nw-gold-fg)' }}
              >
                下载 .json 文件
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 导入 JSON 抽屉 */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setImportModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="导入恢复"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[82dvh] rounded-t-2xl border-t p-4 overflow-y-auto space-y-3 shadow-2xl"
            style={{
              backgroundColor: 'var(--nw-sheet-bg)',
              borderColor: 'var(--nw-border)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <h3 className="text-sm font-semibold">导入恢复（JSON）</h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>
            <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
              兼容 version 1 / 2 / 3 备份文件；自动校验 https:// 协议并忽略未知字段。
            </p>
            <label
              className="block w-full py-2 px-3 rounded-xl border text-xs text-center cursor-pointer"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              选择本地 .json 文件
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleFileImport}
                className="hidden"
              />
            </label>
            <textarea
              rows={5}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='粘贴备份 JSON，例如 {"version":3,"favorites":[],"customSources":[]}'
              className="w-full p-2.5 rounded-xl border font-mono text-xs outline-none"
              style={{
                backgroundColor: 'var(--nw-bg)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            />
            {importFeedback && (
              <div
                className="p-2.5 rounded-xl border text-xs space-y-1"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)'
                }}
              >
                <div className={importFeedback.ok ? 'text-emerald-400' : 'text-red-400'}>
                  {importFeedback.message}
                </div>
                {importFeedback.warnings.map((w, i) => (
                  <div key={i} style={{ color: 'var(--nw-muted)' }}>
                    {w}
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleConfirmImport}
              className="w-full py-2.5 rounded-xl text-xs font-semibold"
              style={{ backgroundColor: 'var(--nw-gold)', color: 'var(--nw-gold-fg)' }}
            >
              校验并恢复数据
            </button>
          </div>
        </div>
      )}

      {/* 关于 / 协议抽屉 */}
      {infoModal && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setInfoModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={infoModal === 'about' ? '关于新世界' : '用户协议与隐私说明'}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[80dvh] rounded-t-2xl border-t p-4 overflow-y-auto space-y-3 shadow-2xl"
            style={{
              backgroundColor: 'var(--nw-sheet-bg)',
              borderColor: 'var(--nw-border)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <h3 className="text-sm font-semibold">
                {infoModal === 'about' ? '关于新世界' : '用户协议与隐私说明'}
              </h3>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>
            {infoModal === 'about' ? (
              <div className="space-y-2 text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                <p style={{ color: 'var(--nw-text)' }} className="font-medium">
                  新世界 v{appVersion} · {siteConfig?.slogan || '推开门，就是新世界'}
                </p>
                <p>{siteConfig?.aboutText}</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                <div>
                  <div className="font-semibold mb-1" style={{ color: 'var(--nw-text)' }}>
                    用户协议
                  </div>
                  <p>{siteConfig?.termsSummary}</p>
                </div>
                <div>
                  <div className="font-semibold mb-1" style={{ color: 'var(--nw-text)' }}>
                    隐私说明
                  </div>
                  <p>{siteConfig?.privacySummary}</p>
                </div>
              </div>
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
