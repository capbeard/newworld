import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  ChevronRight,
  Compass,
  Download,
  ExternalLink,
  Gauge,
  Info,
  MessageSquare,
  RefreshCw,
  Server,
  Shield,
  SlidersHorizontal,
  Upload,
  X
} from 'lucide-react';
import type { OnboardingFlow } from './OnboardingModal';
import { fetchJsonWithTimeout, fetchSiteConfig } from '@/lib/data';
import {
  checkFavoriteUpdatesAndNotify,
  formatCacheTimestamp,
  getLocalNotifySummary,
  getNativeCapabilities,
  isNativeApp,
  requestLocalNotifyPermission
} from '@/lib/native';
import {
  compareVersions,
  ensureAutoMirrorSpeedtest,
  getMirrorRuntimeLabel
} from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  exportBackupJson,
  getDefaultPrefs,
  getPrefs,
  importBackupJson,
  savePrefs
} from '@/lib/storage';
import { sanitizeHttpsUrl } from '@/lib/url';
import { APP_VERSION } from '@/lib/version';
import type { SiteConfig, ThemeMode, UserPrefs } from '@/types/contract';

const ExportBackupModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ExportBackupModal }))
);
const ImportBackupModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.ImportBackupModal }))
);
const InfoLegalModal = lazy(() =>
  import('./me/MeModals').then((m) => ({ default: m.InfoLegalModal }))
);
const OnboardingModal = lazy(() => import('./OnboardingModal'));

type SubmenuKey = 'prefs' | 'backup' | null;

const THEME_LABELS: Record<ThemeMode, string> = {
  dark: '深色',
  light: '浅色',
  system: '跟随系统'
};

const ONBOARDING_BUTTONS: Array<{ flow: OnboardingFlow; label: string }> = [
  { flow: 'appsIos', label: 'iOS 怎么装' },
  { flow: 'appsAndroid', label: '安卓怎么装' },
  { flow: 'selfhost', label: '私服入门' }
];

export default function SettingsPanel() {
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [prefs, setPrefs] = useState<UserPrefs>(() => getDefaultPrefs());
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuKey>(null);
  const [onboardingFlow, setOnboardingFlow] = useState<OnboardingFlow | null>(null);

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
  const [mirrorTesting, setMirrorTesting] = useState(false);
  const [hasLocalNotifyCap, setHasLocalNotifyCap] = useState(false);
  const [lastNotifyCheckAt, setLastNotifyCheckAt] = useState<string | null>(null);
  const [checkingLocalNotify, setCheckingLocalNotify] = useState(false);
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
  }, []);

  useEffect(() => {
    syncAll();
    const caps = getNativeCapabilities();
    setHasLocalNotifyCap(caps.isNative && caps.localNotifications);
    if (caps.isNative && caps.localNotifications) {
      setLastNotifyCheckAt(getLocalNotifySummary().lastCheckAt);
    }
    try {
      const sub = new URLSearchParams(window.location.search).get('submenu');
      if (sub === 'prefs' || sub === 'backup') {
        setActiveSubmenu(sub);
      }
    } catch {
      // ignore
    }
    void fetchSiteConfig().then((cfg) => {
      setSiteConfig(cfg);
      if (getPrefs().mirror.enabled) {
        setMirrorTesting(true);
        void ensureAutoMirrorSpeedtest(cfg, false)
          .then(() => setPrefs(getPrefs()))
          .finally(() => setMirrorTesting(false));
      }
    });
    const onChange = () => syncAll();
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncAll]);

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
      showToast('已开启镜像下载加速，正在自动测速');
      if (siteConfig) {
        setMirrorTesting(true);
        void ensureAutoMirrorSpeedtest(siteConfig, true)
          .then((report) => {
            setPrefs(getPrefs());
            if (report && !report.fastestId) {
              showToast('全部镜像暂不可用，已自动回退直连');
            }
          })
          .finally(() => setMirrorTesting(false));
      }
    } else {
      showToast('已关闭加速，切换为官方直连');
    }
  };

  const handleThemeChange = (mode: ThemeMode) => {
    savePrefs({ theme: mode });
    showToast(mode === 'dark' ? '已切换深色模式' : mode === 'light' ? '已切换浅色模式' : '已设为跟随系统');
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

  const mirrorStatusText = mirrorTesting
    ? '正在自动测速择优...'
    : getMirrorRuntimeLabel(prefs, siteConfig);

  const safeRepoUrl = sanitizeHttpsUrl(siteConfig?.repoUrl);
  const safeGroupUrl = sanitizeHttpsUrl(
    siteConfig?.telegramGroupUrl || siteConfig?.telegramFeedbackUrl
  );

  return (
    <div className="space-y-3.5">
      {/* 1. 镜像下载加速（默认开启、自动测速、只留单一开关） */}
      <section className="nw-card border p-4 text-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold">
              <Gauge size={15} style={{ color: 'var(--nw-gold)' }} />
              <span>镜像下载加速</span>
            </div>
            <p className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
              {mirrorStatusText}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.mirror.enabled}
            aria-label="镜像下载加速开关"
            onClick={handleToggleMirror}
            className="shrink-0 px-3 py-1 rounded-full border text-[11px] font-semibold transition-colors"
            style={
              prefs.mirror.enabled
                ? {
                    backgroundColor: 'var(--nw-gold)',
                    color: 'var(--nw-gold-fg)',
                    borderColor: 'var(--nw-gold)'
                  }
                : {
                    backgroundColor: 'var(--nw-surface)',
                    color: 'var(--nw-muted)',
                    borderColor: 'var(--nw-border)'
                  }
            }
          >
            {prefs.mirror.enabled ? '已开' : '已关'}
          </button>
        </div>
      </section>

      {/* 2. 使用说明（站内弹窗，绝不自动强弹） */}
      <section className="nw-card border p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Compass size={15} style={{ color: 'var(--nw-gold)' }} />
            <span>使用说明</span>
          </div>
          <span className="text-[11px]" style={{ color: 'var(--nw-muted)' }}>
            按需查看
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {ONBOARDING_BUTTONS.map((btn) => (
            <button
              key={btn.flow}
              type="button"
              onClick={() => setOnboardingFlow(btn.flow)}
              className="px-2 py-2.5 rounded-xl border flex items-center justify-center font-semibold transition-colors hover:opacity-90"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              <span className="truncate">{btn.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. 核心设置：偏好 / 原生本地通知 / 备份 */}
      <section
        className="nw-card border divide-y text-xs overflow-hidden"
        style={{ borderColor: 'var(--nw-border)' }}
      >
        <button
          type="button"
          onClick={() => setActiveSubmenu('prefs')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal size={15} style={{ color: 'var(--nw-muted)' }} className="shrink-0" />
            <span className="font-medium text-sm">外观与偏好</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0 truncate" style={{ color: 'var(--nw-muted)' }}>
            <span>{THEME_LABELS[prefs.theme]}</span>
            <ChevronRight size={14} />
          </span>
        </button>

        {hasLocalNotifyCap && (
          <div className="px-4 py-3 space-y-2" style={{ borderColor: 'var(--nw-border)' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="font-medium text-sm">本地更新通知</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
                  {lastNotifyCheckAt
                    ? `启动 + 每日最多 1 次（上次 ${formatCacheTimestamp(lastNotifyCheckAt)}）`
                    : '启动 + 每日最多 1 次检查收藏更新，同版本不重复'}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={checkingLocalNotify || prefs.localUpdateNotifyEnabled === false}
                  onClick={() => {
                    void (async () => {
                      setCheckingLocalNotify(true);
                      const res = await checkFavoriteUpdatesAndNotify('manual');
                      setLastNotifyCheckAt(getLocalNotifySummary().lastCheckAt);
                      setCheckingLocalNotify(false);
                      if (res.newlyNotified > 0) {
                        showToast(`已发送 ${res.newlyNotified} 项新版通知`);
                      } else if (res.permission === 'denied') {
                        showToast('未获得系统通知权限，请在系统设置开启');
                      } else if (res.updatableTotal > 0) {
                        showToast('当前版本已提醒过，不重复通知');
                      } else {
                        showToast('收藏应用均已是最新');
                      }
                    })();
                  }}
                  className="px-2.5 py-1 rounded-full border text-[11px] font-medium disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--nw-surface)',
                    borderColor: 'var(--nw-border)',
                    color: 'var(--nw-text)'
                  }}
                >
                  {checkingLocalNotify ? '检查中' : '立即检查'}
                </button>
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
                      showToast(nextEnabled ? '已开启本地更新通知' : '已关闭本地更新通知');
                    })();
                  }}
                  className="px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors"
                  style={
                    prefs.localUpdateNotifyEnabled !== false
                      ? {
                          backgroundColor: 'var(--nw-gold)',
                          color: 'var(--nw-gold-fg)',
                          borderColor: 'var(--nw-gold)'
                        }
                      : {
                          backgroundColor: 'var(--nw-surface)',
                          color: 'var(--nw-muted)',
                          borderColor: 'var(--nw-border)'
                        }
                  }
                >
                  {prefs.localUpdateNotifyEnabled !== false ? '已开' : '已关'}
                </button>
              </div>
            </div>
          </div>
        )}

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

      {/* 4. 进阶（私服容器保留完整数据与卡片，收进此入口） */}
      <section className="nw-card border overflow-hidden text-xs">
        <div
          className="px-4 pt-3 pb-1 text-[11px] font-medium"
          style={{ color: 'var(--nw-muted)' }}
        >
          进阶
        </div>
        <a
          href="/selfhost"
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left transition-colors hover:bg-[var(--nw-surface)]"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Server size={15} style={{ color: 'var(--nw-gold)' }} className="shrink-0" />
            <span className="min-w-0">
              <span className="block font-medium text-sm" style={{ color: 'var(--nw-text)' }}>
                私服容器
              </span>
              <span className="block text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
                Docker 影音 / 代理 / AI / 存储自建方案
              </span>
            </span>
          </span>
          <ChevronRight size={14} className="shrink-0" style={{ color: 'var(--nw-muted)' }} />
        </a>
      </section>

      {/* 5. 标准入口 */}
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
            <span>关于 Polaris</span>
          </span>
          <ChevronRight size={14} style={{ color: 'var(--nw-muted)' }} />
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

      {/* 底部版本号（构建期注入真实版本，点击检查更新） */}
      <div className="pt-2 pb-1 text-center">
        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={checkingUpdate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] nw-num transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ color: 'var(--nw-muted)' }}
        >
          {checkingUpdate && <RefreshCw size={11} className="animate-spin" />}
          <span>Polaris v{APP_VERSION}</span>
          <span>·</span>
          <span>{checkingUpdate ? '检查中...' : '点击检查更新'}</span>
        </button>
      </div>

      {/* 二级设置抽屉 */}
      {activeSubmenu && (
        <div
          className="fixed inset-0 z-40 bg-black/60 flex items-end justify-center"
          onClick={() => setActiveSubmenu(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="设置详情"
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
                {activeSubmenu === 'prefs' ? '外观与偏好' : '备份与恢复'}
              </h3>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setActiveSubmenu(null)}
                className="p-1 rounded-lg border"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <X size={15} />
              </button>
            </div>

            {activeSubmenu === 'prefs' && (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">外观模式</div>
                    <div style={{ color: 'var(--nw-muted)' }}>深浅切换时自动适配北极星图标</div>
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
              </div>
            )}

            {activeSubmenu === 'backup' && (
              <div className="space-y-3 text-xs">
                <p style={{ color: 'var(--nw-muted)' }}>
                  导出完整 JSON 备份你的收藏夹、软件源与外观设置，防止换机或清理浏览器数据时丢失。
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

      {onboardingFlow && (
        <Suspense fallback={null}>
          <OnboardingModal
            flow={onboardingFlow}
            siteConfig={siteConfig}
            onFinish={() => setOnboardingFlow(null)}
            onSkip={() => setOnboardingFlow(null)}
          />
        </Suspense>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 nw-glass px-4 py-2 rounded-full text-xs font-medium border whitespace-nowrap"
          style={{ borderColor: 'var(--nw-gold-border)', color: 'var(--nw-text)' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
