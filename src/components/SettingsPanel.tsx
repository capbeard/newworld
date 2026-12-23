import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChevronRight,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Gauge,
  Info,
  MessageSquare,
  RefreshCw,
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
  requestLocalNotifyPermission
} from '@/lib/native';
import {
  benchmarkMirrors,
  compareVersions,
  type MirrorBenchmarkReport
} from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  exportBackupJson,
  getDefaultPrefs,
  getFavorites,
  getPrefs,
  importBackupJson,
  savePrefs
} from '@/lib/storage';
import { isSafeHttpsUrl, sanitizeHttpsUrl } from '@/lib/url';
import type {
  AppIconTheme,
  FavoriteRecord,
  SiteConfig,
  ThemeMode,
  UserPrefs
} from '@/types/contract';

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

type SubmenuKey = 'prefs' | 'telegram' | 'backup' | null;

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
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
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
  const [customMirrorInput, setCustomMirrorInput] = useState('');
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [mirrorTesting, setMirrorTesting] = useState(false);
  const [mirrorReport, setMirrorReport] = useState<MirrorBenchmarkReport | null>(null);
  const autoBenchmarkedRef = useRef(false);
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
    setFavorites(getFavorites());
    const nextPrefs = getPrefs();
    setPrefs(nextPrefs);
    setCustomMirrorInput(nextPrefs.mirror.customPrefix || '');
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
      if (sub === 'prefs' || sub === 'telegram' || sub === 'backup') {
        setActiveSubmenu(sub);
      }
    } catch {
      // ignore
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

  /**
   * Benchmark all built-in mirrors and ALWAYS apply the fastest working mirror
   * so switch state, active pill, and resolved download URL stay 100% consistent.
   */
  const runMirrorSpeedtest = useCallback(
    async (silent = false, forceApplyFastest = true) => {
      const mirrors = siteConfig?.mirrors || [];
      if (mirrors.length === 0) return;
      setMirrorTesting(true);
      const report = await benchmarkMirrors(mirrors, 4500);
      setMirrorReport(report);
      setMirrorTesting(false);

      const curr = getPrefs();
      if (report.fastestId) {
        const winner = report.results.find((r) => r.id === report.fastestId);
        if (forceApplyFastest || curr.mirror.mode !== 'manual') {
          const nextPrefs = savePrefs({
            mirror: {
              ...curr.mirror,
              enabled: true,
              mode: 'auto',
              activeMirrorId: report.fastestId,
              customPrefix: ''
            }
          });
          setPrefs(nextPrefs);
          setCustomMirrorInput('');
        }
        if (!silent && winner) {
          showToast(`已测速并启用最快镜像：${winner.name}（${winner.latencyMs}ms）`);
        }
      } else {
        const nextPrefs = savePrefs({
          mirror: {
            ...curr.mirror,
            enabled: false,
            mode: 'auto',
            customPrefix: ''
          }
        });
        setPrefs(nextPrefs);
        if (!silent) {
          showToast('全部镜像不可用，已自动回退官方直连');
        }
      }
    },
    [siteConfig, showToast]
  );

  useEffect(() => {
    if (!siteConfig?.mirrors?.length || autoBenchmarkedRef.current) return;
    if (
      prefs.mirror.enabled &&
      prefs.mirror.mode !== 'manual' &&
      !prefs.mirror.customPrefix.trim()
    ) {
      autoBenchmarkedRef.current = true;
      void runMirrorSpeedtest(true, false);
    }
  }, [
    siteConfig,
    prefs.mirror.enabled,
    prefs.mirror.mode,
    prefs.mirror.customPrefix,
    runMirrorSpeedtest
  ]);

  const handleToggleMirror = () => {
    const nextEnabled = !prefs.mirror.enabled;
    setMirrorError(null);
    if (nextEnabled) {
      if (prefs.mirror.mode !== 'manual' && !prefs.mirror.customPrefix.trim()) {
        const next = savePrefs({ mirror: { ...prefs.mirror, enabled: true, mode: 'auto' } });
        setPrefs(next);
        void runMirrorSpeedtest(false, true);
      } else {
        const next = savePrefs({ mirror: { ...prefs.mirror, enabled: true } });
        setPrefs(next);
        showToast('已开启镜像下载加速');
      }
    } else {
      const next = savePrefs({ mirror: { ...prefs.mirror, enabled: false } });
      setPrefs(next);
      showToast('已关闭加速，切换为官方直连');
    }
  };

  const handleSelectMirrorAuto = () => {
    setMirrorError(null);
    setCustomMirrorInput('');
    const next = savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: true,
        mode: 'auto',
        customPrefix: ''
      }
    });
    setPrefs(next);
    void runMirrorSpeedtest(false, true);
  };

  const handleSelectMirror = (mirrorId: string) => {
    setMirrorError(null);
    setCustomMirrorInput('');
    const matched = siteConfig?.mirrors.find((m) => m.id === mirrorId);
    const next = savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: true,
        mode: 'manual',
        activeMirrorId: mirrorId,
        customPrefix: ''
      }
    });
    setPrefs(next);
    showToast(`已手动启用：${matched?.name || '所选镜像'}`);
  };

  const handleSaveCustomMirror = () => {
    const raw = customMirrorInput.trim();
    if (!raw) {
      setMirrorError(null);
      const next = savePrefs({
        mirror: {
          ...prefs.mirror,
          mode: 'auto',
          customPrefix: ''
        }
      });
      setPrefs(next);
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
    const next = savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: true,
        mode: 'manual',
        customPrefix: normalized
      }
    });
    setPrefs(next);
    showToast('已启用自定义镜像前缀');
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
      const currentVer =
        document.body?.getAttribute('data-app-version') || siteConfig?.appVersion || '4.3.0';
      const latest = await fetchJsonWithTimeout<SiteConfig>('config/site.json', {
        bypassCache: true
      });
      setSiteConfig(latest);
      if (compareVersions(currentVer, latest.appVersion) === 'update') {
        showToast(`发现新版本 v${latest.appVersion}，正在刷新...`);
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
          await Promise.all(regs.map((r) => r.update().catch(() => {})));
        }
        setTimeout(() => window.location.reload(), 900);
      } else {
        showToast(`当前已是最新版本 v${latest.appVersion}`);
      }
    } catch {
      showToast('检查更新失败，请稍后重试');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const activeMirrorObj = useMemo(
    () => (siteConfig?.mirrors || []).find((m) => m.id === prefs.mirror.activeMirrorId),
    [siteConfig, prefs.mirror.activeMirrorId]
  );

  const mirrorStatusText = useMemo(() => {
    if (mirrorTesting) return '正在测速 3 个镜像源...';
    if (!prefs.mirror.enabled) return '当前：官方直连';
    if (prefs.mirror.customPrefix.trim()) return `当前：自定义镜像`;
    if (prefs.mirror.mode === 'manual') {
      return `当前：${activeMirrorObj?.name || '手动镜像'}（手动指定）`;
    }
    return `当前：${activeMirrorObj?.name || '自动镜像'}（自动择优）`;
  }, [mirrorTesting, prefs.mirror, activeMirrorObj]);

  const appVersion = siteConfig?.appVersion || '4.3.0';
  const safeRepoUrl = sanitizeHttpsUrl(siteConfig?.repoUrl);
  const safeGroupUrl = sanitizeHttpsUrl(
    siteConfig?.telegramGroupUrl || siteConfig?.telegramFeedbackUrl
  );
  const botHandle = (siteConfig?.telegramBotUsername || '')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');
  const safeBotUrl = botHandle ? sanitizeHttpsUrl(`https://t.me/${botHandle}`) : undefined;
  const boundTargets = useMemo(
    () =>
      favorites
        .filter((f) => f.type === 'app' || f.type === 'docker')
        .slice(0, 12)
        .map((f) => f.canonicalId),
    [favorites]
  );
  const bindCommand = boundTargets.length > 0 ? `/bind ${boundTargets.join(',')}` : '/bind';

  return (
    <div className="space-y-3.5">
      {/* 1. 镜像下载加速（开关状态与当前源 100% 一致） */}
      <section className="nw-card border p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold">
              <Gauge size={15} style={{ color: 'var(--nw-gold)' }} />
              <span>镜像下载加速</span>
            </div>
            <p className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
              {mirrorStatusText}
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void runMirrorSpeedtest(false, true)}
              disabled={mirrorTesting}
              className="px-2.5 py-1 rounded-full border text-[11px] font-medium disabled:opacity-60"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              {mirrorTesting ? '测速中' : '测速'}
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.mirror.enabled}
              onClick={handleToggleMirror}
              className="px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors"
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
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
          <button
            type="button"
            onClick={handleSelectMirrorAuto}
            className="shrink-0 px-2.5 py-1 rounded-full border transition-colors"
            style={
              prefs.mirror.enabled &&
              prefs.mirror.mode !== 'manual' &&
              !prefs.mirror.customPrefix.trim()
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
            自动择优
          </button>
          {(siteConfig?.mirrors || []).map((mirror) => {
            const probe = mirrorReport?.results.find((r) => r.id === mirror.id);
            const active =
              prefs.mirror.enabled &&
              !prefs.mirror.customPrefix.trim() &&
              prefs.mirror.activeMirrorId === mirror.id;
            return (
              <button
                key={mirror.id}
                type="button"
                onClick={() => handleSelectMirror(mirror.id)}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors"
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
                <span>{mirror.name}</span>
                {probe && (
                  <span
                    className="nw-num text-[10px]"
                    style={{ color: probe.ok ? '#4ade80' : '#f87171' }}
                  >
                    {probe.ok ? `${probe.latencyMs}ms` : probe.error || '失败'}
                  </span>
                )}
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
            placeholder="可选：自定义 https:// 镜像前缀"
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
      </section>

      {/* 2. 新手引导（站内弹窗，不跳转外部页面） */}
      <section className="nw-card border p-4 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Compass size={15} style={{ color: 'var(--nw-gold)' }} />
            <span>新手引导（含怎么装）</span>
          </div>
          <span className="text-[11px]" style={{ color: 'var(--nw-muted)' }}>
            站内弹窗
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

      {/* 3. 纯设置菜单：偏好 / 提醒 / 备份 */}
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
            <span className="font-medium text-sm">偏好设置</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0 truncate" style={{ color: 'var(--nw-muted)' }}>
            <span>{THEME_LABELS[prefs.theme]} · 图标风格</span>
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

        {hasLocalNotifyCap && (
          <div
            className="px-4 py-3 space-y-2"
            style={{ borderColor: 'var(--nw-border)' }}
          >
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

      {/* 4. 标准入口 */}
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

      {/* 底部版本号（点击检查更新） */}
      <div className="pt-2 pb-1 text-center">
        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={checkingUpdate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] nw-num transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ color: 'var(--nw-muted)' }}
        >
          {checkingUpdate && <RefreshCw size={11} className="animate-spin" />}
          <span>新世界 v{appVersion}</span>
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
                {activeSubmenu === 'prefs'
                  ? '偏好设置'
                  : activeSubmenu === 'telegram'
                    ? '提醒更新'
                    : '备份与恢复'}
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
              </div>
            )}

            {activeSubmenu === 'telegram' && (
              <div className="space-y-3 text-xs">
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
            appVersion={appVersion}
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
