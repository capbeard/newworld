import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Pin,
  ShieldCheck
} from 'lucide-react';
import { deriveGitHubRepoUrl, fetchReleaseNotesWithStatus } from '@/lib/data';
import {
  extractGitHubRepoKey,
  fetchGitHubHistoryReleases,
  fetchLatestGitHubReleaseBody,
  type HistoryReleaseItem
} from '@/lib/githubReleases';
import {
  buildSignerUrl,
  getSignerById,
  openInSignerWithFallback,
  recordSignerLaunchAndScheduleResignReminder,
  triggerHaptic
} from '@/lib/native';
import { applyMirrorUrl, compareVersions, isVersionUpdatePending } from '@/lib/mirror';
import {
  STORAGE_CHANGE_EVENT,
  buildAppFavoriteSnapshot,
  findMatchingFavorite,
  getFavoriteTrackedVersion,
  isAppFavorited,
  markFavoriteInstalled,
  recordDownloadFavorite,
  savePrefs,
  skipFavoriteVersion,
  toggleFavoritePin,
  toggleFavoriteTrackingPaused
} from '@/lib/storage';
import { formatGitHubStars } from '@/lib/format';
import { formatRelativeTime } from '@/lib/time';
import {
  isGitHubAvatarUrl,
  isPolarisSelfApp,
  sanitizeAvatarSrc,
  sanitizeHttpsUrl,
  sanitizeSourceUrl
} from '@/lib/url';
import {
  APP_CATEGORY_META,
  type AppEntry,
  type FavoriteRecord,
  type IosSignerId,
  type SiteConfig,
  type UserPrefs
} from '@/types/contract';
import ReleaseNotesView from '../ReleaseNotesView';
import SignerPickerModal from './SignerPickerModal';

interface Props {
  app: AppEntry;
  prefs: UserPrefs;
  siteConfig: SiteConfig | null;
  favorites: FavoriteRecord[];
  showCategoryBadge?: boolean;
  showPlatformBadge?: boolean;
  showPinButton?: boolean;
  sourceBadgeLabel?: string;
  liveReleaseNotes?: string;
  onExpandInspect?: () => void;
  isPopping?: boolean;
  onToggleFavorite: (e: React.MouseEvent, app: AppEntry) => void;
  onCopy: (text: string, msg: string) => void;
  onToast?: (msg: string) => void;
  nested?: boolean;
  showDownloadedBanner?: boolean;
  initialExpanded?: boolean;
}

function formatCompactSize(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)}GB`;
  if (mb < 1) return `${Math.round(bytes / 1024)}KB`;
  return `${mb.toFixed(1)}MB`;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const rel = formatRelativeTime(iso);
  if (rel) return rel;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function extractFileNameFromUrl(url: string, fallbackName: string, ext: string): string {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
    if (seg && seg.toLowerCase().endsWith(ext)) return decodeURIComponent(seg);
  } catch {
    // ignore
  }
  const clean = fallbackName.replace(/[\\/:*?"<>|\s]+/g, '_').trim() || 'app';
  return clean.toLowerCase().endsWith(ext) ? clean : `${clean}${ext}`;
}

function getStaleWarningLabel(iso?: string): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const days = (Date.now() - ms) / (24 * 60 * 60 * 1000);
  if (days >= 365) return '超过 1 年未更新';
  if (days >= 180) return '超过半年未更新';
  return null;
}

export default function AppCard({
  app,
  prefs,
  siteConfig,
  favorites,
  showCategoryBadge = false,
  showPlatformBadge = false,
  showPinButton = false,
  sourceBadgeLabel,
  liveReleaseNotes,
  onExpandInspect,
  isPopping = false,
  onToggleFavorite,
  onCopy,
  onToast,
  nested = false,
  showDownloadedBanner = false,
  initialExpanded = false
}: Props) {
  const [expanded, setExpanded] = useState(initialExpanded);
  const [hasOpened, setHasOpened] = useState(initialExpanded);
  const [lazyNotes, setLazyNotes] = useState<string | undefined>(undefined);
  const [notesStatus, setNotesStatus] = useState<'idle' | 'loading' | 'success' | 'empty' | 'error'>(() =>
    liveReleaseNotes || app.releaseNotes ? 'success' : 'idle'
  );
  const [notesErrorMsg, setNotesErrorMsg] = useState<string>('更新说明加载失败');
  const [notesRetryCount, setNotesRetryCount] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<HistoryReleaseItem[] | null>(null);
  const [iconFailed, setIconFailed] = useState(false);
  const [showSignerPicker, setShowSignerPicker] = useState(false);
  const expandInspectCalledRef = useRef(false);
  const isPolarisSelf = isPolarisSelfApp(app);
  const [isLightTheme, setIsLightTheme] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light'
  );

  useEffect(() => {
    setIconFailed(false);
  }, [app.iconUrl]);

  useEffect(() => {
    if (!isPolarisSelf || typeof window === 'undefined') return;
    const sync = () => {
      setIsLightTheme(document.documentElement.getAttribute('data-theme') === 'light');
    };
    sync();
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    window.addEventListener(STORAGE_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    mq?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
      mq?.removeEventListener?.('change', sync);
    };
  }, [isPolarisSelf]);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (initialExpanded) {
      setExpanded(true);
      setHasOpened(true);
    }
  }, [initialExpanded]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const expandInspectRef = useRef(onExpandInspect);
  useEffect(() => {
    expandInspectRef.current = onExpandInspect;
  }, [onExpandInspect]);

  const primary = app.channels[0];
  const rawPrimaryUrl = sanitizeSourceUrl(primary?.url);
  const rawReleaseUrl = sanitizeSourceUrl(primary?.releaseUrl);
  const resolvedRepoUrl =
    sanitizeHttpsUrl(app.repoUrl) ||
    deriveGitHubRepoUrl(rawReleaseUrl || rawPrimaryUrl);
  const stableRepoKey =
    app.platform === 'ios' || app.platform === 'android'
      ? extractGitHubRepoKey(resolvedRepoUrl)
      : null;

  const inlineNotes = liveReleaseNotes || app.releaseNotes;
  const resolvedNotes = inlineNotes || lazyNotes;
  const hasInlineNotes = Boolean(inlineNotes && inlineNotes.trim());

  useEffect(() => {
    if (!expanded) return;
    if (expandInspectRef.current && !expandInspectCalledRef.current) {
      expandInspectCalledRef.current = true;
      expandInspectRef.current();
    }
    if (hasInlineNotes) {
      setNotesStatus('success');
      return;
    }
    if (lazyNotes) {
      setNotesStatus('success');
      return;
    }

    let active = true;
    const bypass = notesRetryCount > 0;
    const runFetch = async () => {
      if (app.platform !== 'ios' && app.platform !== 'android') {
        if (active) setNotesStatus('empty');
        return;
      }

      if (app.hasReleaseNotes) {
        setNotesStatus('loading');
        setNotesErrorMsg('更新说明加载失败');
        const idxRes = await fetchReleaseNotesWithStatus(app.platform, app.canonicalId);
        if (!active) return;
        if (idxRes.status === 'success') {
          setLazyNotes(idxRes.text);
          setNotesStatus('success');
          return;
        }
        if (stableRepoKey) {
          const ghRes = await fetchLatestGitHubReleaseBody(stableRepoKey, { bypassCache: bypass });
          if (!active) return;
          if (ghRes.status === 'success') {
            setLazyNotes(ghRes.text);
            setNotesStatus('success');
            return;
          }
          if (ghRes.status === 'empty') {
            setNotesStatus('empty');
            return;
          }
          setNotesErrorMsg(ghRes.message);
          setNotesStatus('error');
          return;
        }
        if (idxRes.status === 'empty') {
          setNotesStatus('empty');
        } else {
          setNotesErrorMsg(idxRes.message);
          setNotesStatus('error');
        }
        return;
      }

      if (stableRepoKey) {
        setNotesStatus('loading');
        setNotesErrorMsg('更新说明加载失败');
        const ghRes = await fetchLatestGitHubReleaseBody(stableRepoKey, { bypassCache: bypass });
        if (!active) return;
        if (ghRes.status === 'success') {
          setLazyNotes(ghRes.text);
          setNotesStatus('success');
        } else if (ghRes.status === 'empty') {
          setNotesStatus('empty');
        } else {
          setNotesErrorMsg(ghRes.message);
          setNotesStatus('error');
        }
        return;
      }

      setNotesStatus('empty');
    };

    void runFetch();
    return () => {
      active = false;
    };
  }, [expanded, hasInlineNotes, lazyNotes, app.hasReleaseNotes, app.platform, app.canonicalId, stableRepoKey, notesRetryCount]);

  const catMeta = APP_CATEGORY_META[app.category] || APP_CATEGORY_META.other;
  const safeIcon =
    isPolarisSelf && isGitHubAvatarUrl(app.iconUrl)
      ? isLightTheme
        ? '/icons/icon-light-192.png?v=21'
        : '/icons/icon-192.png?v=21'
      : sanitizeAvatarSrc(app.iconUrl);
  const showIcon = Boolean(safeIcon && !iconFailed);

  const actionBaseUrl = rawPrimaryUrl || rawReleaseUrl;
  const mirroredAction = actionBaseUrl
    ? applyMirrorUrl(actionBaseUrl, prefs, siteConfig)
    : null;
  const copyTargetUrl = mirroredAction?.url || resolvedRepoUrl || '';

  const isIosIpa =
    app.platform === 'ios' &&
    Boolean(rawPrimaryUrl && /\.ipa($|\?)/i.test(rawPrimaryUrl));
  const isAndroidApk =
    app.platform === 'android' &&
    Boolean(
      rawPrimaryUrl &&
        (/\.apk(?:$|\?|#)/i.test(rawPrimaryUrl) || primary?.action === 'apk')
    );
  const isDirectPackage = isIosIpa || isAndroidApk;

  // Android without .apk direct link must show 「发布页」, never 「下载」
  const primaryButtonLabel =
    app.platform === 'android' && !isAndroidApk ? '发布页' : isDirectPackage ? '下载' : '打开';

  const activeSigner = getSignerById(prefs.defaultSigner || 'lcsign');
  const ipaFileName = isIosIpa && mirroredAction
    ? extractFileNameFromUrl(mirroredAction.originalUrl, app.name, '.ipa')
    : '';
  const signerHref =
    isIosIpa && mirroredAction
      ? buildSignerUrl(activeSigner.id, mirroredAction.url, ipaFileName)
      : null;

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressStartRef.current = null;
  };

  const launchSigner = (signerId: IosSignerId, customIpaUrl?: string, customFileName?: string) => {
    const targetUrl = customIpaUrl || mirroredAction?.url;
    if (!targetUrl || (!customIpaUrl && !isIosIpa)) return;
    const targetName = customFileName || ipaFileName;
    triggerHaptic('medium');
    recordSignerLaunchAndScheduleResignReminder();
    if (!customIpaUrl) handleRecordDownload();
    void openInSignerWithFallback({
      signerId,
      ipaUrl: targetUrl,
      fileName: targetName,
      onFallbackCopy: (fallbackUrl, message) => {
        onCopy(fallbackUrl, message);
      }
    });
  };

  const favLookup = {
    canonicalId: app.canonicalId,
    name: app.name,
    url: rawPrimaryUrl,
    repoUrl: resolvedRepoUrl
  };
  const isFav = isAppFavorited(favorites, favLookup);
  const favRecord = findMatchingFavorite(favorites, favLookup);
  const rawVersion = app.latestVersion || primary?.version || '';
  const trackedVer = favRecord ? getFavoriteTrackedVersion(favRecord) : undefined;
  const isTrackingPaused = Boolean(favRecord?.trackingPaused);
  const hasUpdate =
    !isTrackingPaused &&
    isVersionUpdatePending(trackedVer, rawVersion, favRecord?.ignoredVersion);
  const verStatus = compareVersions(trackedVer, rawVersion);
  const isSkippedThisVersion = Boolean(
    !isTrackingPaused &&
      !hasUpdate &&
      verStatus === 'update' &&
      favRecord?.ignoredVersion &&
      rawVersion &&
      compareVersions(favRecord.ignoredVersion, rawVersion) !== 'update'
  );
  const trackedVerText = trackedVer
    ? /^v/i.test(trackedVer)
      ? trackedVer
      : `v${trackedVer}`
    : '';

  const versionText = rawVersion
    ? /^v/i.test(rawVersion)
      ? rawVersion
      : `v${rawVersion}`
    : '';
  const sizeText = formatCompactSize(primary?.sizeBytes);

  const releaseDateSource = app.versionDate || app.updatedAt || primary?.releasedAt;
  const staleWarning = getStaleWarningLabel(releaseDateSource);
  const timeSource = releaseDateSource || primary?.lastCheckedAt;
  const dateRight = staleWarning || formatShortDate(timeSource);
  const starsText = formatGitHubStars(app.stars);
  const historyRepoKey =
    app.platform === 'ios' || app.platform === 'android'
      ? extractGitHubRepoKey(resolvedRepoUrl)
      : null;

  const handleToggleHistory = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!historyRepoKey || (app.platform !== 'ios' && app.platform !== 'android')) return;
    const nextOpen = !historyOpen;
    setHistoryOpen(nextOpen);
    if (!nextOpen || historyItems !== null || historyLoading) return;
    setHistoryLoading(true);
    setHistoryError(null);
    void fetchGitHubHistoryReleases(historyRepoKey, app.platform)
      .then((res) => {
        if (res.ok) setHistoryItems(res.items);
        else setHistoryError(res.message);
      })
      .finally(() => setHistoryLoading(false));
  };

  const handleRecordDownload = () => {
    if (!actionBaseUrl) return;
    recordDownloadFavorite({
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      version: rawVersion || undefined,
      snapshot: buildAppFavoriteSnapshot(app)
    });
    if (onToast && mirroredAction?.mirrored) {
      onToast(`已通过${mirroredAction.mirrorLabel}打开`);
    }
  };

  const iconEl = showIcon ? (
    <img
      src={safeIcon}
      alt={app.name}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setIconFailed(true)}
      className="w-10 h-10 rounded-xl border object-cover shrink-0"
      style={{ borderColor: 'var(--polaris-border)', backgroundColor: 'var(--polaris-surface)' }}
    />
  ) : (
    <div
      className="w-10 h-10 rounded-xl border flex items-center justify-center text-sm font-bold shrink-0"
      style={{
        backgroundColor: 'var(--polaris-surface)',
        borderColor: 'var(--polaris-border)',
        color: 'var(--polaris-text)'
      }}
    >
      {app.name.slice(0, 1).toUpperCase()}
    </div>
  );

  return (
    <>
    <article
      data-nested-app-card={nested ? 'true' : undefined}
      aria-expanded={expanded}
      onClick={(e) => {
        if ((e.target as HTMLElement | null)?.closest('a, button, input, pre, code')) return;
        if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) return;
        setExpanded((prev) => {
          const next = !prev;
          if (next) setHasOpened(true);
          return next;
        });
      }}
      className={`border cursor-pointer space-y-2.5 ${
        nested ? 'rounded-xl px-2.5 py-3' : 'polaris-card polaris-card-press p-4'
      } ${showDownloadedBanner && hasUpdate ? 'polaris-card-updatable' : ''}`}
      style={
        nested
          ? { backgroundColor: 'var(--polaris-surface)', borderColor: 'var(--polaris-border)' }
          : undefined
      }
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          {resolvedRepoUrl ? (
            <a
              href={resolvedRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`打开 ${app.name} 官方仓库`}
              title="查看官方仓库"
              onClick={(e) => e.stopPropagation()}
              className="shrink-0 transition-opacity hover:opacity-85"
            >
              {iconEl}
            </a>
          ) : (
            <div className="shrink-0">{iconEl}</div>
          )}

          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-sm font-semibold leading-snug">{app.name}</h2>
              {app.isOfficial && (
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] border"
                  style={{
                    backgroundColor: 'var(--polaris-surface)',
                    borderColor: 'var(--polaris-border)',
                    color: 'var(--polaris-muted)'
                  }}
                >
                  <ShieldCheck size={10} />
                  <span>官方</span>
                </span>
              )}
              {hasUpdate && (
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] border font-medium"
                  style={{
                    backgroundColor: 'var(--polaris-gold-soft)',
                    borderColor: 'var(--polaris-gold-border)',
                    color: 'var(--polaris-gold)'
                  }}
                >
                  可更新
                </span>
              )}
            </div>

            {app.author && (
              <div className="text-[11px] truncate" style={{ color: 'var(--polaris-muted)' }}>
                {app.author}
              </div>
            )}

            <p className="text-xs leading-relaxed pt-0.5" style={{ color: 'var(--polaris-muted)' }}>
              {app.summary}
            </p>
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-1.5">
          {showPinButton && favRecord?.pinned && (
            <button
              type="button"
              aria-label={`取消置顶 ${app.name}`}
              title="取消置顶"
              onClick={(e) => {
                e.stopPropagation();
                toggleFavoritePin(favRecord.canonicalId);
                triggerHaptic('light');
                onToast?.(`已取消置顶 ${app.name}`);
              }}
              className="w-6 h-6 rounded-full border inline-flex items-center justify-center transition-colors"
              style={{
                backgroundColor: 'var(--polaris-gold-soft)',
                borderColor: 'var(--polaris-gold-border)',
                color: 'var(--polaris-gold)'
              }}
            >
              <Pin size={11} fill="currentColor" />
            </button>
          )}
          {starsText && (
            <span
              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium polaris-num"
              style={{
                backgroundColor: 'var(--polaris-surface)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-muted)'
              }}
              title={`GitHub 星标 ${starsText}`}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.91c.58.11.79-.25.79-.55v-2.14c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.42.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
              </svg>
              <span>{starsText}</span>
            </span>
          )}
        </div>
      </div>

      {/* 收藏页异常高亮条：仅「有新版本且未暂停追踪」时在主卡显示，常态收进展开区 */}
      {showDownloadedBanner && favRecord && hasUpdate && trackedVerText && versionText && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] polaris-num"
          style={{
            backgroundColor: 'var(--polaris-gold-soft)',
            borderColor: 'var(--polaris-gold-border)',
            color: 'var(--polaris-gold)'
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(true);
              setHasOpened(true);
            }}
            className="min-w-0 truncate text-left underline decoration-dotted underline-offset-2 font-medium"
            title="点击查看更新日志"
          >
            有新版本 {trackedVerText} → {versionText}
          </button>
          {rawVersion && (
            <div className="shrink-0 flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  markFavoriteInstalled(favRecord.canonicalId, rawVersion);
                  triggerHaptic('light');
                  onToast?.(`已标为最新 ${versionText}`);
                }}
                className="px-2 py-0.5 rounded-full border text-[10px] font-medium whitespace-nowrap transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: 'var(--polaris-card)',
                  borderColor: 'var(--polaris-gold-border)',
                  color: 'var(--polaris-gold)'
                }}
              >
                标记已更
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  skipFavoriteVersion(favRecord.canonicalId, rawVersion);
                  triggerHaptic('light');
                  onToast?.(`已跳过 ${versionText}，下个新版将自动提醒`);
                }}
                className="px-2 py-0.5 rounded-full border text-[10px] font-medium whitespace-nowrap transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: 'var(--polaris-surface)',
                  borderColor: 'var(--polaris-border)',
                  color: 'var(--polaris-muted)'
                }}
              >
                跳过
              </button>
            </div>
          )}
        </div>
      )}

      {/* 元信息行：平台微标(仅混排) + 来源徽标(仅跨源搜索) + 分类/版本/体积胶囊，日期右对齐弱色/停更预警 */}
      <div
        className="flex items-center justify-between gap-2 text-[10px] polaris-num"
        style={{ color: 'var(--polaris-muted)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          {showPlatformBadge && (app.platform === 'ios' || app.platform === 'android') && (
            <span
              className="px-1.5 py-0.5 rounded-full font-semibold border leading-none"
              style={{
                backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-text)'
              }}
            >
              {app.platform === 'android' ? 'APK' : 'IPA'}
            </span>
          )}
          {sourceBadgeLabel && (
            <span
              className="px-1.5 py-0.5 rounded-full border leading-none truncate max-w-[140px]"
              style={{
                backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-muted)'
              }}
            >
              来自 {sourceBadgeLabel}
            </span>
          )}
          {showCategoryBadge && (
            <span
              className="px-1.5 py-0.5 rounded-full font-medium border leading-none"
              style={{
                backgroundColor: catMeta.bg,
                color: catMeta.fg,
                borderColor: catMeta.border
              }}
            >
              {catMeta.label}
            </span>
          )}
          {versionText && (
            <span
              className="px-2 py-0.5 rounded-full border leading-none"
              style={{
                backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-text)'
              }}
            >
              {versionText}
            </span>
          )}
          {sizeText && (
            <span
              className="px-2 py-0.5 rounded-full border leading-none"
              style={{
                backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-muted)'
              }}
            >
              {sizeText}
            </span>
          )}
        </div>
        {dateRight && (
          <span
            className="shrink-0 text-right text-[11px]"
            style={{
              color: staleWarning ? 'var(--polaris-amber)' : 'var(--polaris-muted)',
              opacity: staleWarning ? 0.92 : 0.8
            }}
          >
            {dateRight}
          </span>
        )}
      </div>

      {/* 直接操作栏：收藏 / 复制 / (iOS .ipa 转 LCSign) / 下载或发布页 */}
      <div
        className="pt-2 border-t space-y-1.5"
        style={{ borderColor: 'var(--polaris-border)' }}
      >
        {(() => {
          const hasSplitSigner = Boolean(signerHref && mirroredAction);
          return (
            <div className="flex items-center justify-between gap-1.5 flex-nowrap">
              <div className={`flex items-center shrink-0 flex-nowrap ${nested ? 'gap-1' : 'gap-1.5'}`}>
                <button
                  type="button"
                  aria-label={isFav ? `取消收藏 ${app.name}` : `收藏 ${app.name}`}
                  title={isFav ? '取消收藏' : '收藏'}
                  onClick={(e) => onToggleFavorite(e, app)}
                  className={`inline-flex items-center justify-center gap-1 rounded-full border text-[11px] font-medium whitespace-nowrap transition-colors ${
                    nested ? 'px-2 py-1' : 'px-2.5 py-1'
                  } ${isPopping ? 'polaris-pop' : ''}`}
                  style={
                    isFav
                      ? {
                          backgroundColor: 'var(--polaris-gold-soft)',
                          borderColor: 'var(--polaris-gold-border)',
                          color: 'var(--polaris-gold)'
                        }
                      : {
                          backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                          borderColor: 'var(--polaris-border)',
                          color: 'var(--polaris-text)'
                        }
                  }
                >
                  <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
                  <span>{isFav ? '已收藏' : '收藏'}</span>
                </button>

                {copyTargetUrl && (
                  <button
                    type="button"
                    aria-label={`复制 ${app.name} 直链`}
                    title="复制下载直链"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopy(
                        copyTargetUrl,
                        mirroredAction?.mirrored
                          ? `已复制直链（${mirroredAction.mirrorLabel}）`
                          : '已复制下载直链'
                      );
                    }}
                    className={`inline-flex items-center justify-center gap-1 rounded-full border text-[11px] font-medium whitespace-nowrap transition-colors ${
                      nested ? 'px-2 py-1' : 'px-2.5 py-1'
                    }`}
                    style={{
                      backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
                    }}
                  >
                    <Copy size={11} />
                    <span>复制</span>
                  </button>
                )}

                {hasSplitSigner && mirroredAction && (
                  <a
                    href={mirroredAction.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isDirectPackage) handleRecordDownload();
                    }}
                    className={`inline-flex items-center justify-center gap-1 rounded-full border text-[11px] font-medium whitespace-nowrap transition-colors ${
                      nested ? 'px-2 py-1' : 'px-2.5 py-1'
                    }`}
                    style={{
                      backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
                    }}
                  >
                    {isDirectPackage ? <Download size={11} /> : <ExternalLink size={11} />}
                    <span>{primaryButtonLabel}</span>
                  </a>
                )}
              </div>

              <div className="shrink-0 flex items-center flex-nowrap">
                {hasSplitSigner && signerHref ? (
                  <div
                    className="inline-flex items-stretch rounded-full border overflow-hidden select-none shrink-0 shadow-sm"
                    style={{
                      backgroundColor: 'var(--polaris-primary-bg)',
                      borderColor: 'var(--polaris-primary-bg)',
                      color: 'var(--polaris-primary-fg)'
                    }}
                  >
                    <a
                      href={signerHref}
                      title={`用 ${activeSigner.name} 打开（短按直接唤起，长按或点右侧箭头切换）`}
                      onPointerDown={(e) => {
                        if (e.button !== 0 && e.pointerType === 'mouse') return;
                        cancelLongPress();
                        longPressTriggeredRef.current = false;
                        pressStartRef.current = { x: e.clientX, y: e.clientY };
                        longPressTimerRef.current = window.setTimeout(() => {
                          longPressTimerRef.current = null;
                          longPressTriggeredRef.current = true;
                          triggerHaptic('medium');
                          setShowSignerPicker(true);
                        }, 450);
                      }}
                      onPointerMove={(e) => {
                        if (!pressStartRef.current) return;
                        const dx = Math.abs(e.clientX - pressStartRef.current.x);
                        const dy = Math.abs(e.clientY - pressStartRef.current.y);
                        if (dx > 10 || dy > 10) cancelLongPress();
                      }}
                      onPointerUp={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        cancelLongPress();
                        longPressTriggeredRef.current = true;
                        setShowSignerPicker(true);
                      }}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (longPressTriggeredRef.current) {
                          longPressTriggeredRef.current = false;
                          return;
                        }
                        launchSigner(activeSigner.id);
                      }}
                      className={`inline-flex items-center py-1 text-[11px] font-semibold whitespace-nowrap touch-manipulation transition-opacity hover:opacity-90 ${
                        nested ? 'pl-2 pr-1.5' : 'pl-2.5 pr-1.5'
                      }`}
                    >
                      <span>{activeSigner.shortLabel}</span>
                    </a>
                    <button
                      type="button"
                      aria-label="切换签名工具"
                      title="切换默认签名工具"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic('medium');
                        setShowSignerPicker(true);
                      }}
                      className="inline-flex items-center justify-center px-1.5 py-1 border-l whitespace-nowrap transition-opacity hover:opacity-85"
                      style={{ borderColor: 'var(--polaris-primary-divider)' }}
                    >
                      <ChevronDown size={12} />
                    </button>
                  </div>
                ) : (
                  mirroredAction && (
                    <a
                      href={mirroredAction.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isDirectPackage) handleRecordDownload();
                      }}
                      className={`inline-flex items-center gap-1 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 shadow-sm transition-transform active:scale-95 ${
                        nested ? 'px-2.5' : 'px-3'
                      }`}
                      style={{
                        backgroundColor: 'var(--polaris-primary-bg)',
                        color: 'var(--polaris-primary-fg)'
                      }}
                    >
                      {isDirectPackage ? <Download size={12} /> : <ExternalLink size={12} />}
                      <span>{primaryButtonLabel}</span>
                    </a>
                  )
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* 展开当前版更新说明（平滑过渡 + 按需懒加载 + Markdown 渲染） */}
      {hasOpened && (
        <div className="polaris-collapse" data-open={expanded ? 'true' : 'false'}>
          <div className="polaris-collapse-inner">
            <div
              className="pt-2.5 border-t space-y-2 text-xs polaris-fade-in"
              style={{ borderColor: 'var(--polaris-border)' }}
            >
              {favRecord && (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b text-[11px] polaris-num"
                  style={{ borderColor: 'var(--polaris-border)' }}
                >
                  <span
                    className="min-w-0 truncate"
                    style={{ color: hasUpdate ? 'var(--polaris-gold)' : 'var(--polaris-muted)' }}
                  >
                    {isTrackingPaused
                      ? '已暂停追踪'
                      : hasUpdate && versionText
                        ? `有新版本 ${trackedVerText} → ${versionText}`
                        : isSkippedThisVersion && versionText
                          ? `已跳过 ${versionText}`
                          : trackedVerText
                            ? `已追踪 ${trackedVerText} · ${verStatus === 'current' ? '已是最新' : '监听中'}`
                            : '已收藏 · 监听中'}
                  </span>
                  <div className="shrink-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const pinned = toggleFavoritePin(favRecord.canonicalId);
                        triggerHaptic('light');
                        onToast?.(pinned ? `已置顶 ${app.name}` : `已取消置顶 ${app.name}`);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium whitespace-nowrap transition-colors"
                      style={
                        favRecord.pinned
                          ? {
                              backgroundColor: 'var(--polaris-gold-soft)',
                              borderColor: 'var(--polaris-gold-border)',
                              color: 'var(--polaris-gold)'
                            }
                          : {
                              backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                              borderColor: 'var(--polaris-border)',
                              color: 'var(--polaris-muted)'
                            }
                      }
                    >
                      <Pin size={10} fill={favRecord.pinned ? 'currentColor' : 'none'} />
                      <span>{favRecord.pinned ? '取消置顶' : '置顶'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const paused = toggleFavoriteTrackingPaused(favRecord.canonicalId);
                        triggerHaptic('light');
                        onToast?.(paused ? '已暂停更新提醒' : '已恢复更新追踪');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium whitespace-nowrap transition-colors"
                      style={
                        isTrackingPaused
                          ? {
                              backgroundColor: 'var(--polaris-gold-soft)',
                              borderColor: 'var(--polaris-gold-border)',
                              color: 'var(--polaris-gold)'
                            }
                          : {
                              backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                              borderColor: 'var(--polaris-border)',
                              color: 'var(--polaris-muted)'
                            }
                      }
                    >
                      {isTrackingPaused ? <Bell size={10} /> : <BellOff size={10} />}
                      <span>{isTrackingPaused ? '恢复追踪' : '暂停追踪'}</span>
                    </button>
                  </div>
                </div>
              )}
              <div className="font-semibold" style={{ color: 'var(--polaris-text)' }}>
                更新说明
              </div>
              {notesStatus === 'loading' ? (
                <div className="space-y-1.5 py-1 animate-pulse">
                  <div className="h-3 w-4/5 rounded" style={{ backgroundColor: 'var(--polaris-surface)' }} />
                  <div className="h-3 w-3/5 rounded" style={{ backgroundColor: 'var(--polaris-surface)' }} />
                </div>
              ) : notesStatus === 'error' ? (
                <div className="flex items-center justify-between gap-2 py-0.5 text-[11px]">
                  <span style={{ color: 'var(--polaris-muted)' }}>{notesErrorMsg}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setNotesRetryCount((c) => c + 1);
                    }}
                    className="shrink-0 px-2.5 py-0.5 rounded-full border font-medium transition-opacity hover:opacity-85"
                    style={{
                      backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
                    }}
                  >
                    重试
                  </button>
                </div>
              ) : notesStatus === 'empty' || !resolvedNotes?.trim() ? (
                <p className="text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                  该版本暂无更新说明
                </p>
              ) : (
                <ReleaseNotesView text={resolvedNotes} />
              )}

              {resolvedRepoUrl && (
                <a
                  href={resolvedRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 underline underline-offset-4"
                  style={{ color: 'var(--polaris-muted)' }}
                >
                  <span>前往官方仓库</span>
                  <ExternalLink size={11} />
                </a>
              )}

              {historyRepoKey && (
                <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--polaris-border)' }}>
                  <button
                    type="button"
                    aria-expanded={historyOpen}
                    onClick={handleToggleHistory}
                    className="inline-flex items-center gap-1 font-medium text-xs"
                    style={{ color: 'var(--polaris-text)' }}
                  >
                    <span>历史版本</span>
                    {historyOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>

                  {historyOpen && (
                    <div className="space-y-1.5">
                      {historyLoading && (
                        <p className="text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                          正在读取最近 5 个 Release 资产...
                        </p>
                      )}
                      {!historyLoading && historyError && (
                        <p className="text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                          {historyError}
                        </p>
                      )}
                      {!historyLoading && !historyError && historyItems && historyItems.length === 0 && (
                        <p className="text-[11px]" style={{ color: 'var(--polaris-muted)' }}>
                          最近 5 个 Release 中暂无匹配安装包资产。
                        </p>
                      )}
                      {!historyLoading && historyItems && historyItems.length > 0 && (
                        <div className="space-y-1.5">
                          {historyItems.map((rel) => {
                            const relMirrored = applyMirrorUrl(rel.assetUrl, prefs, siteConfig);
                            const relSize = formatCompactSize(rel.assetSize);
                            const relVer = /^v/i.test(rel.version) ? rel.version : `v${rel.version}`;
                            return (
                              <div
                                key={rel.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] polaris-num"
                                style={{
                                  backgroundColor: nested ? 'var(--polaris-card)' : 'var(--polaris-surface)',
                                  borderColor: 'var(--polaris-border)'
                                }}
                              >
                                <div className="min-w-0 flex items-center gap-1.5 truncate">
                                  <span className="font-medium" style={{ color: 'var(--polaris-text)' }}>
                                    {relVer}
                                  </span>
                                  {relSize && (
                                    <span style={{ color: 'var(--polaris-muted)' }}>{relSize}</span>
                                  )}
                                  {rel.publishedAt && (
                                    <span className="truncate opacity-80" style={{ color: 'var(--polaris-muted)' }}>
                                      {formatShortDate(rel.publishedAt)}
                                    </span>
                                  )}
                                </div>
                                <div className="shrink-0 flex items-center gap-1.5">
                                  {app.platform === 'ios' && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        launchSigner(activeSigner.id, relMirrored.url, rel.assetName);
                                      }}
                                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                                      style={{
                                        backgroundColor: 'var(--polaris-primary-bg)',
                                        color: 'var(--polaris-primary-fg)'
                                      }}
                                    >
                                      转签
                                    </button>
                                  )}
                                  <a
                                    href={relMirrored.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="px-2 py-0.5 rounded-full border text-[10px] font-medium"
                                    style={{
                                      backgroundColor: 'var(--polaris-card)',
                                      borderColor: 'var(--polaris-border)',
                                      color: 'var(--polaris-text)'
                                    }}
                                  >
                                    下载
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </article>

    {showSignerPicker && isIosIpa && (
      <SignerPickerModal
        mode="launch"
        activeSignerId={activeSigner.id}
        appName={app.name}
        onClose={() => setShowSignerPicker(false)}
        onSetDefault={(chosenId) => {
          savePrefs({ defaultSigner: chosenId });
          const chosen = getSignerById(chosenId);
          onToast?.(`已设为默认签名工具：${chosen.name}`);
        }}
        onSelect={(chosenId) => {
          savePrefs({ defaultSigner: chosenId });
          setShowSignerPicker(false);
          const chosen = getSignerById(chosenId);
          onToast?.(`已设为默认签名工具：${chosen.name}`);
          launchSigner(chosenId);
        }}
      />
    )}
    </>
  );
}
