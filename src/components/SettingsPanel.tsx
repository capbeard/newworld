import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import ModalPortal from '@/components/ModalPortal';
import {
  Bell,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Gauge,
  Home,
  Info,
  KeyRound,
  MessageSquare,
  Palette,
  RefreshCw,
  Send,
  Shield,
  Upload,
  Wrench,
  X
} from 'lucide-react';
import siteConfigJson from '../../public/data/config/site.json';
import { fetchJsonWithTimeout, fetchSiteConfig } from '@/lib/data';
import { verifyGitHubTokenRateLimit } from '@/lib/githubReleases';
import {
  formatCacheTimestamp,
  getLocalNotifySummary,
  getNativeCapabilities,
  getSignerById,
  isNativeApp,
  requestLocalNotifyPermission,
  syncResignReminderSchedule,
  triggerHaptic
} from '@/lib/native';
import {
  compareVersions,
  ensureAutoMirrorSpeedtest,
  getCachedMirrorBenchmark,
  getMirrorRuntimeLabel
} from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  clearGitHubToken,
  exportBackupJson,
  getGitHubToken,
  getPrefs,
  importBackupJson,
  savePrefs,
  setGitHubToken
} from '@/lib/storage';
import { sanitizeHttpsUrl } from '@/lib/url';
import { APP_VERSION } from '@/lib/version';
import type { SiteConfig, ThemeMode, UserPrefs } from '@/types/contract';
import SignerPickerModal from './apps/SignerPickerModal';

const ExportBackupModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ExportBackupModal }))
);
const ImportBackupModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ImportBackupModal }))
);
const InfoLegalModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.InfoLegalModal }))
);

type SubmenuKey = 'backup' | null;

// Build-time static defaults guarantee zero CLS on first paint (no async row popping)
const STATIC_SITE_CONFIG = siteConfigJson as SiteConfig;

export default function SettingsPanel() {
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(STATIC_SITE_CONFIG);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getPrefs());
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuKey>(null);
  const [showSignerPicker, setShowSignerPicker] = useState(false);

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
  const [mirrorTesting, setMirrorTesting] = useState<boolean>(() => {
    const init = getPrefs();
    return init.mirror.enabled && !getCachedMirrorBenchmark().fresh;
  });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [hasGhToken, setHasGhToken] = useState<boolean>(() => Boolean(getGitHubToken()));
  const [ghTokenInput, setGhTokenInput] = useState<string>(() => getGitHubToken());
  const [tokenCheckState, setTokenCheckState] = useState<
    'idle' | 'checking' | 'verified' | 'invalid' | 'unverified'
  >('idle');
  const [tokenQuota, setTokenQuota] = useState<{ remaining: number; limit: number } | null>(null);
  const [tokenFeedback, setTokenFeedback] = useState<{
    kind: 'ok' | 'error' | 'warn';
    text: string;
  } | null>(null);
  const [hasLocalNotifyCap, setHasLocalNotifyCap] = useState(false);
  const [lastNotifyCheckAt, setLastNotifyCheckAt] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const syncAll = useCallback(() => {
    setPrefs(getPrefs());
    setHasGhToken(Boolean(getGitHubToken()));
  }, []);

  const runMirrorProbe = useCallback(async (cfg: SiteConfig, force: boolean) => {
    const currPrefs = getPrefs();
    if (!currPrefs.mirror.enabled) {
      setMirrorTesting(false);
      return;
    }
    const cached = getCachedMirrorBenchmark();
    if (!force && cached.fresh) {
      setMirrorTesting(false);
      setPrefs(getPrefs());
      return;
    }
    setMirrorTesting(true);
    try {
      const report = await ensureAutoMirrorSpeedtest(cfg, force);
      setPrefs(getPrefs());
      if (force && report) {
        if (!report.fastestId) {
          showToast('全部镜像暂不可用，已自动回退直连');
        } else {
          const hit = report.results.find((r) => r.id === report.fastestId);
          showToast(
            hit && typeof hit.latencyMs === 'number'
              ? `已选最快镜像：${hit.name}（${hit.latencyMs}ms）`
              : '已完成镜像测速'
          );
        }
      }
    } finally {
      setMirrorTesting(false);
    }
  }, [showToast]);

  useEffect(() => {
    const currPrefs = getPrefs();
    setPrefs(currPrefs);
    const cached = getCachedMirrorBenchmark();
    if (!currPrefs.mirror.enabled || cached.fresh) {
      setMirrorTesting(false);
    }

    const caps = getNativeCapabilities();
    setHasLocalNotifyCap(caps.isNative && caps.localNotifications);
    if (caps.isNative && caps.localNotifications) {
      setLastNotifyCheckAt(getLocalNotifySummary().lastCheckAt);
    }
    try {
      const sub = new URLSearchParams(window.location.search).get('submenu');
      if (sub === 'backup') {
        setActiveSubmenu(sub);
      }
    } catch {
      // ignore
    }

    void fetchSiteConfig()
      .then((cfg) => {
        setSiteConfig(cfg);
        return runMirrorProbe(cfg, false);
      })
      .catch(() => {
        setMirrorTesting(false);
      });

    const onChange = () => syncAll();
    const onEsc = () => {
      setActiveSubmenu(null);
      setShowSignerPicker(false);
      setExportModalJson(null);
      setImportModalOpen(false);
      setInfoModal(null);
    };
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    window.addEventListener('polaris:escape', onEsc);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
      window.removeEventListener('polaris:escape', onEsc);
    };
  }, [syncAll, runMirrorProbe]);

  const copyText = async (text: string, msg: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      triggerHaptic('light');
      showToast(msg);
    } catch {
      showToast('已生成内容，请手动复制');
    }
  };

  const handleToggleMirror = () => {
    const nextEnabled = !prefs.mirror.enabled;
    const next = savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: nextEnabled,
        mode: 'auto'
      }
    });
    setPrefs(next);
    if (nextEnabled) {
      void runMirrorProbe(siteConfig, true);
    } else {
      setMirrorTesting(false);
      showToast('已关闭加速，切换为官方直连');
    }
  };

  const handleThemeChange = (mode: ThemeMode) => {
    savePrefs({ theme: mode });
    triggerHaptic('selection');
    showToast(mode === 'dark' ? '已切换深色模式' : mode === 'light' ? '已切换浅色模式' : '已设为跟随系统');
  };

  const handleDefaultHomeChange = (home: 'apps' | 'favorites') => {
    savePrefs({ defaultHomeTab: home });
    triggerHaptic('selection');
    showToast(home === 'favorites' ? '默认首页已设为「收藏」' : '默认首页已设为「应用」');
  };

  const handleOpenExport = () => {
    setActiveSubmenu(null);
    setExportModalJson(JSON.stringify(exportBackupJson(), null, 2));
  };

  const handleDownloadExport = () => {
    if (!exportModalJson) return;
    const blob = new Blob([exportModalJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `polaris-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下载 JSON 备份文件');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImportText(reader.result);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmImport = () => {
    const res = importBackupJson(importText);
    setImportFeedback(res);
    if (res.ok) showToast(res.message);
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const latest = await fetchJsonWithTimeout<SiteConfig>('config/site.json', {
        bypassCache: true
      });
      setSiteConfig(latest);
      if (compareVersions(APP_VERSION, latest.appVersion) === 'update') {
        if (isNativeApp()) {
          showToast(`发现新版本 v${latest.appVersion}，请前往 Release 或签名源更新`);
        } else {
          showToast(`发现新版本 v${latest.appVersion}，正在刷新...`);
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
            await Promise.all(regs.map((r) => r.update().catch(() => {})));
          }
          setTimeout(() => window.location.reload(), 900);
        }
      } else {
        showToast(`当前已是最新版本 v${APP_VERSION}`);
      }
    } catch {
      showToast('检查更新失败，请稍后重试');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const checkTokenQuota = useCallback(
    async (
      rawToken: string,
      mode: 'save' | 'test' | 'silent'
    ): Promise<void> => {
      const trimmed = rawToken.trim();
      if (!trimmed) {
        if (mode === 'save') {
          clearGitHubToken();
          setHasGhToken(false);
          setTokenCheckState('idle');
          setTokenQuota(null);
          setTokenFeedback(null);
          showToast('已清除本地 GitHub Token');
        }
        return;
      }

      setTokenCheckState('checking');
      if (mode !== 'silent') setTokenFeedback(null);
      const res = await verifyGitHubTokenRateLimit(trimmed);

      if (res.status === 'ok') {
        if (mode === 'save') {
          setGitHubToken(trimmed);
          setHasGhToken(true);
          triggerHaptic('medium');
        }
        setTokenCheckState('verified');
        setTokenQuota({ remaining: res.remaining, limit: res.limit });
        const summaryText = `验证通过 · 剩余 ${res.remaining.toLocaleString()} / ${res.limit.toLocaleString()}`;
        setTokenFeedback({ kind: 'ok', text: summaryText });
        if (mode !== 'silent') {
          showToast(summaryText);
        }
        return;
      }

      if (res.status === 'invalid') {
        // Strictly reject invalid/expired tokens when saving so future API requests won't all 401
        if (mode === 'save') {
          setTokenCheckState(hasGhToken ? 'idle' : 'invalid');
        } else {
          setTokenCheckState('invalid');
          setTokenQuota(null);
        }
        setTokenFeedback({
          kind: 'error',
          text: 'Token 无效或已过期，请检查后重试'
        });
        if (mode !== 'silent') {
          showToast('Token 无效或已过期');
        }
        return;
      }

      // Network timeout / offline: allow saving locally with honest unverified hint
      if (mode === 'save') {
        setGitHubToken(trimmed);
        setHasGhToken(true);
      }
      setTokenCheckState('unverified');
      setTokenQuota(null);
      const warnText = '已存本地，当前网络暂未连通验证，可稍后点击测试';
      setTokenFeedback({ kind: 'warn', text: warnText });
      if (mode !== 'silent') {
        showToast(warnText);
      }
    },
    [hasGhToken, showToast]
  );

  useEffect(() => {
    if (advancedOpen && hasGhToken && tokenCheckState === 'idle') {
      void checkTokenQuota(getGitHubToken(), 'silent');
    }
  }, [advancedOpen, hasGhToken, tokenCheckState, checkTokenQuota]);

  const mirrorStatusText = getMirrorRuntimeLabel(prefs, siteConfig, mirrorTesting);
  const activeSigner = getSignerById(prefs.defaultSigner || 'lcsign');
  const safeRepoUrl = sanitizeHttpsUrl(siteConfig.repoUrl || STATIC_SITE_CONFIG.repoUrl);
  const safeTelegramGroupUrl = sanitizeHttpsUrl(
    siteConfig.telegramGroupUrl || STATIC_SITE_CONFIG.telegramGroupUrl
  );

  return (
    <div className="space-y-3.5 pt-2">
      {/* 第 1 组（核心偏好）：默认签名工具 -> 镜像下载加速 -> 外观与偏好（+ 原生本地通知） */}
      <section
        className="polaris-card border divide-y text-xs overflow-hidden"
        style={{ borderColor: 'var(--polaris-border)' }}
      >
        <button
          type="button"
          onClick={() => setShowSignerPicker(true)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Wrench size={15} style={{ color: 'var(--polaris-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">默认签名工具</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0" style={{ color: 'var(--polaris-muted)' }}>
            <span>{activeSigner.name}</span>
            <ChevronRight size={14} />
          </span>
        </button>

        <div className="px-4 py-3.5" style={{ borderColor: 'var(--polaris-border)' }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2.5 text-sm font-medium">
                <Gauge size={15} style={{ color: 'var(--polaris-gold)' }} className="shrink-0" />
                <span>镜像下载加速</span>
              </div>
              <p className="text-[11px] polaris-num pl-[25px] leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
                {mirrorStatusText}
              </p>
              <p className="text-[11px] pl-[25px] leading-relaxed opacity-85" style={{ color: 'var(--polaris-muted)' }}>
                仅建议直连 GitHub 困难时开启，海外网络或已开启代理建议保持关闭
              </p>
            </div>
            <div className="shrink-0 flex items-center gap-1.5">
              {prefs.mirror.enabled && (
                <button
                  type="button"
                  disabled={mirrorTesting}
                  onClick={() => void runMirrorProbe(siteConfig, true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--polaris-surface)',
                    borderColor: 'var(--polaris-border)',
                    color: 'var(--polaris-text)'
                  }}
                >
                  <RefreshCw size={11} className={mirrorTesting ? 'animate-spin' : ''} />
                  <span>重测</span>
                </button>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={prefs.mirror.enabled}
                aria-label="镜像下载加速开关"
                onClick={handleToggleMirror}
                className="px-3 py-1 rounded-full border text-[11px] font-semibold transition-colors"
                style={
                  prefs.mirror.enabled
                    ? {
                        backgroundColor: 'var(--polaris-primary-bg)',
                        color: 'var(--polaris-primary-fg)',
                        borderColor: 'var(--polaris-primary-bg)'
                      }
                    : {
                        backgroundColor: 'var(--polaris-surface)',
                        color: 'var(--polaris-muted)',
                        borderColor: 'var(--polaris-border)'
                      }
                }
              >
                {prefs.mirror.enabled ? '已开' : '已关'}
              </button>
            </div>
          </div>
        </div>

        {/* 外观：内联 3 格迷你分段控件（浅色 | 深色 | 系统） */}
        <div
          className="px-4 py-3 flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Palette size={15} style={{ color: 'var(--polaris-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">外观</span>
          </span>
          <div
            role="group"
            aria-label="外观模式"
            className="shrink-0 inline-flex rounded-full p-0.5 border"
            style={{ backgroundColor: 'var(--polaris-bg)', borderColor: 'var(--polaris-border)' }}
          >
            {(
              [
                { id: 'light', label: '浅色' },
                { id: 'dark', label: '深色' },
                { id: 'system', label: '系统' }
              ] as const
            ).map((opt) => {
              const active = prefs.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleThemeChange(opt.id)}
                  className="px-2.5 py-1 rounded-full text-[11px] polaris-btn-press"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--polaris-primary-bg)',
                          color: 'var(--polaris-primary-fg)',
                          fontWeight: 600
                        }
                      : { color: 'var(--polaris-muted)' }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 默认首页：内联 2 格分段控件（应用 | 收藏） */}
        <div
          className="px-4 py-3 flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Home size={15} style={{ color: 'var(--polaris-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">默认首页</span>
          </span>
          <div
            role="group"
            aria-label="默认首页"
            className="shrink-0 inline-flex rounded-full p-0.5 border"
            style={{ backgroundColor: 'var(--polaris-bg)', borderColor: 'var(--polaris-border)' }}
          >
            {(
              [
                { id: 'apps', label: '应用' },
                { id: 'favorites', label: '收藏' }
              ] as const
            ).map((opt) => {
              const active = (prefs.defaultHomeTab || 'apps') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleDefaultHomeChange(opt.id)}
                  className="px-3 py-1 rounded-full text-[11px] polaris-btn-press"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--polaris-primary-bg)',
                          color: 'var(--polaris-primary-fg)',
                          fontWeight: 600
                        }
                      : { color: 'var(--polaris-muted)' }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {hasLocalNotifyCap && (
          <>
            <div className="px-4 py-3" style={{ borderColor: 'var(--polaris-border)' }}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2.5 text-sm font-medium">
                    <Bell size={15} style={{ color: 'var(--polaris-muted)' }} className="shrink-0" />
                    <span>本地更新通知</span>
                  </div>
                  <div className="text-[11px] pl-[25px] leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
                    {lastNotifyCheckAt
                      ? `启动与每日最多 1 次检查收藏更新（上次 ${formatCacheTimestamp(lastNotifyCheckAt)}）`
                      : '启动与每日最多 1 次检查收藏更新，同版本不重复提醒'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.localUpdateNotifyEnabled !== false}
                  onClick={() => {
                    void (async () => {
                      const nextEnabled = prefs.localUpdateNotifyEnabled === false;
                      if (nextEnabled) {
                        const perm = await requestLocalNotifyPermission();
                        if (perm === 'denied') {
                          showToast('未获得系统通知权限，可在 iOS 设置中开启');
                        }
                      }
                      const next = savePrefs({ localUpdateNotifyEnabled: nextEnabled });
                      setPrefs(next);
                      triggerHaptic('selection');
                      showToast(nextEnabled ? '已开启本地更新通知' : '已关闭本地更新通知');
                    })();
                  }}
                  className="shrink-0 px-3 py-1 rounded-full border text-[11px] font-semibold transition-colors"
                  style={
                    prefs.localUpdateNotifyEnabled !== false
                      ? {
                          backgroundColor: 'var(--polaris-primary-bg)',
                          color: 'var(--polaris-primary-fg)',
                          borderColor: 'var(--polaris-primary-bg)'
                        }
                      : {
                          backgroundColor: 'var(--polaris-surface)',
                          color: 'var(--polaris-muted)',
                          borderColor: 'var(--polaris-border)'
                        }
                  }
                >
                  {prefs.localUpdateNotifyEnabled !== false ? '已开' : '已关'}
                </button>
              </div>
            </div>

            <div className="px-4 py-3" style={{ borderColor: 'var(--polaris-border)' }}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2.5 text-sm font-medium">
                    <Clock size={15} style={{ color: 'var(--polaris-muted)' }} className="shrink-0" />
                    <span>6 天重签提醒</span>
                  </div>
                  <div className="text-[11px] pl-[25px] leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
                    {prefs.lastSignedAt
                      ? `SideStore / AltStore 续签提醒（上次转签 ${formatCacheTimestamp(prefs.lastSignedAt)}）`
                      : '面向 SideStore / AltStore 用户，在点击转签 6 天后提醒续签'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(prefs.resignReminderEnabled)}
                  onClick={() => {
                    void (async () => {
                      const nextEnabled = !prefs.resignReminderEnabled;
                      if (nextEnabled) {
                        const perm = await requestLocalNotifyPermission();
                        if (perm === 'denied') {
                          showToast('未获得系统通知权限，可在 iOS 设置中开启');
                        }
                      }
                      const next = savePrefs({ resignReminderEnabled: nextEnabled });
                      setPrefs(next);
                      await syncResignReminderSchedule(nextEnabled, next.lastSignedAt);
                      triggerHaptic('selection');
                      showToast(nextEnabled ? '已开启 6 天重签提醒' : '已关闭 6 天重签提醒');
                    })();
                  }}
                  className="shrink-0 px-3 py-1 rounded-full border text-[11px] font-semibold transition-colors"
                  style={
                    prefs.resignReminderEnabled
                      ? {
                          backgroundColor: 'var(--polaris-primary-bg)',
                          color: 'var(--polaris-primary-fg)',
                          borderColor: 'var(--polaris-primary-bg)'
                        }
                      : {
                          backgroundColor: 'var(--polaris-surface)',
                          color: 'var(--polaris-muted)',
                          borderColor: 'var(--polaris-border)'
                        }
                  }
                >
                  {prefs.resignReminderEnabled ? '已开' : '已关'}
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* 第 2 组（数据与进阶）：备份与恢复 -> 进阶（GitHub Token） */}
      <section
        className="polaris-card border divide-y text-xs overflow-hidden"
        style={{ borderColor: 'var(--polaris-border)' }}
      >
        <button
          type="button"
          onClick={() => setActiveSubmenu('backup')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Download size={15} style={{ color: 'var(--polaris-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">备份与恢复</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0" style={{ color: 'var(--polaris-muted)' }}>
            <span>JSON 导入 / 导出</span>
            <ChevronRight size={14} />
          </span>
        </button>

        <div style={{ borderColor: 'var(--polaris-border)' }}>
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((prev) => !prev)}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <KeyRound size={15} style={{ color: 'var(--polaris-muted)' }} className="shrink-0" />
              <span className="font-medium text-sm">进阶</span>
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0 polaris-num" style={{ color: 'var(--polaris-muted)' }}>
              <span>
                {!hasGhToken
                  ? '60 次/时'
                  : tokenCheckState === 'checking'
                    ? '验证中…'
                    : tokenCheckState === 'verified' && tokenQuota
                      ? `剩余 ${tokenQuota.remaining.toLocaleString()} / ${tokenQuota.limit.toLocaleString()}`
                      : tokenCheckState === 'invalid'
                        ? '已失效'
                        : tokenCheckState === 'unverified'
                          ? '已存（待验证）'
                          : '已配置'}
              </span>
              {advancedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </span>
          </button>

          {advancedOpen && (
            <div
              className="px-4 pb-4 pt-3 border-t space-y-2.5"
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              <div className="space-y-0.5">
                <div className="font-medium" style={{ color: 'var(--polaris-text)' }}>
                  GitHub Personal Access Token（仅存本地）
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
                  {hasGhToken && tokenCheckState === 'verified' && tokenQuota
                    ? `当前真实剩余额度：${tokenQuota.remaining.toLocaleString()} / ${tokenQuota.limit.toLocaleString()} 次/小时（仅存当前设备 localStorage，不随备份导出）。`
                    : '可选配置，仅存当前设备 localStorage（不随备份导出、不经任何服务器）。保存时将真实请求 GitHub 接口校验额度。'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={ghTokenInput}
                  onChange={(e) => {
                    setGhTokenInput(e.target.value);
                    if (tokenFeedback?.kind === 'error') setTokenFeedback(null);
                  }}
                  placeholder="ghp_... 或 github_pat_..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border font-mono text-[16px] lg:text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--polaris-bg)',
                    borderColor: tokenFeedback?.kind === 'error' ? '#f87171' : 'var(--polaris-border)',
                    color: 'var(--polaris-text)'
                  }}
                />
                <button
                  type="button"
                  disabled={tokenCheckState === 'checking'}
                  onClick={() => void checkTokenQuota(ghTokenInput, 'save')}
                  className="shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-semibold disabled:opacity-60 polaris-btn-press"
                  style={{
                    backgroundColor: 'var(--polaris-primary-bg)',
                    color: 'var(--polaris-primary-fg)'
                  }}
                >
                  {tokenCheckState === 'checking' ? '验证中' : '保存'}
                </button>
                {hasGhToken && (
                  <>
                    <button
                      type="button"
                      disabled={tokenCheckState === 'checking'}
                      onClick={() => void checkTokenQuota(getGitHubToken(), 'test')}
                      className="shrink-0 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium disabled:opacity-60 polaris-btn-press"
                      style={{
                        backgroundColor: 'var(--polaris-surface)',
                        borderColor: 'var(--polaris-border)',
                        color: 'var(--polaris-text)'
                      }}
                    >
                      测试
                    </button>
                    <button
                      type="button"
                      disabled={tokenCheckState === 'checking'}
                      onClick={() => {
                        clearGitHubToken();
                        setGhTokenInput('');
                        setHasGhToken(false);
                        setTokenCheckState('idle');
                        setTokenQuota(null);
                        setTokenFeedback(null);
                        showToast('已清除本地 GitHub Token');
                      }}
                      className="shrink-0 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--polaris-surface)',
                        borderColor: 'var(--polaris-border)',
                        color: 'var(--polaris-muted)'
                      }}
                    >
                      清除
                    </button>
                  </>
                )}
              </div>
              {tokenFeedback && (
                <p
                  className="text-[11px] leading-relaxed polaris-num"
                  style={{
                    color:
                      tokenFeedback.kind === 'error'
                        ? '#f87171'
                        : tokenFeedback.kind === 'warn'
                          ? 'var(--polaris-amber)'
                          : 'var(--polaris-muted)'
                  }}
                >
                  {tokenFeedback.text}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 第 3 组（社区与关于）：Telegram 群组 -> 新手指南 -> 开源仓库 -> 关于 -> 协议 */}
      <section
        className="polaris-card border divide-y text-xs overflow-hidden"
        style={{ borderColor: 'var(--polaris-border)' }}
      >
        {safeTelegramGroupUrl && (
          <a
            href={safeTelegramGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--polaris-border)' }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <Send size={14} style={{ color: 'var(--polaris-muted)' }} />
              <span>Telegram 交流反馈群</span>
            </span>
            <ExternalLink size={13} style={{ color: 'var(--polaris-muted)' }} />
          </a>
        )}

        {safeRepoUrl && (
          <a
            href={`${safeRepoUrl.replace(/\/+$/, '')}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--polaris-border)' }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <MessageSquare size={14} style={{ color: 'var(--polaris-muted)' }} />
              <span>GitHub Issues 反馈</span>
            </span>
            <ExternalLink size={13} style={{ color: 'var(--polaris-muted)' }} />
          </a>
        )}

        {safeRepoUrl && (
          <a
            href={`${safeRepoUrl.replace(/\/+$/, '')}#快速上手`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--polaris-border)' }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <BookOpen size={14} style={{ color: 'var(--polaris-muted)' }} />
              <span>新手指南（README）</span>
            </span>
            <ExternalLink size={13} style={{ color: 'var(--polaris-muted)' }} />
          </a>
        )}

        {safeRepoUrl && (
          <a
            href={safeRepoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full px-4 py-3 flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--polaris-border)' }}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ color: 'var(--polaris-muted)' }} className="shrink-0" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.91c.58.11.79-.25.79-.55v-2.14c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.42.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
              </svg>
              <span>开源仓库（GitHub）</span>
            </span>
            <ExternalLink size={13} style={{ color: 'var(--polaris-muted)' }} />
          </a>
        )}

        <button
          type="button"
          onClick={() => setInfoModal('about')}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Info size={14} style={{ color: 'var(--polaris-muted)' }} />
            <span>关于 Polaris</span>
          </span>
          <ChevronRight size={14} style={{ color: 'var(--polaris-muted)' }} />
        </button>

        <button
          type="button"
          onClick={() => setInfoModal('legal')}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Shield size={14} style={{ color: 'var(--polaris-muted)' }} />
            <span>用户协议与隐私说明</span>
          </span>
          <ChevronRight size={14} style={{ color: 'var(--polaris-muted)' }} />
        </button>
      </section>

      {/* 底部版本号（构建期注入真实版本，点击检查更新） */}
      <div className="pt-2 pb-1 text-center">
        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={checkingUpdate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] polaris-num transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ color: 'var(--polaris-muted)' }}
        >
          {checkingUpdate && <RefreshCw size={11} className="animate-spin" />}
          <span>Polaris v{APP_VERSION}</span>
          <span>·</span>
          <span>{checkingUpdate ? '检查中...' : '点击检查更新'}</span>
        </button>
      </div>

      {/* 二级设置抽屉 */}
      {activeSubmenu && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[100] bg-black/60 flex items-end justify-center lg:items-center"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setActiveSubmenu(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="设置详情"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] max-h-[84dvh] polaris-sheet lg:rounded-3xl border-t lg:border p-4 pt-3 overflow-y-auto space-y-4"
            style={{
              color: 'var(--polaris-text)',
              paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
            }}
          >
            <div className="polaris-sheet-handle lg:hidden" />
            <div
              className="flex items-center justify-between gap-2 pb-2.5 border-b"
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              <h3 className="text-sm font-semibold">备份与恢复</h3>
              <button
                type="button"
                aria-label="关闭"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveSubmenu(null);
                }}
                className="p-1 rounded-lg border"
                style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            {activeSubmenu === 'backup' && (
              <div className="space-y-3 text-xs">
                <p style={{ color: 'var(--polaris-muted)' }}>
                  导出完整 JSON 备份你的收藏夹、软件源与外观设置（升级至 v0.3.0 新包名 app.polaris.ios 前请务必先导出备份）。
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleOpenExport}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border font-medium"
                    style={{
                      backgroundColor: 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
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
                      backgroundColor: 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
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
        </ModalPortal>
      )}

      {showSignerPicker && (
        <SignerPickerModal
          mode="settings"
          activeSignerId={activeSigner.id}
          onClose={() => setShowSignerPicker(false)}
          onSelect={(chosenId) => {
            savePrefs({ defaultSigner: chosenId });
            setShowSignerPicker(false);
            showToast(`默认签名工具已设为 ${getSignerById(chosenId).name}`);
          }}
        />
      )}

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

      {infoModal && (
        <Suspense fallback={null}>
          <InfoLegalModal
            mode={infoModal}
            appVersion={APP_VERSION}
            siteConfig={siteConfig}
            onClose={() => setInfoModal(null)}
          />
        </Suspense>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[110] polaris-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{ borderColor: 'var(--polaris-gold-border)', color: 'var(--polaris-text)' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
