import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { buildCustomSourceAppMap } from '@/lib/customSourceCache';
import { fetchAndroidApps, fetchIosApps } from '@/lib/data';
import { isVersionUpdatePending } from '@/lib/mirror';
import { getFavoriteTrackedVersion, getFavorites, getPrefs, savePrefs } from '@/lib/storage';
import { toNativeRouteUrl } from './internalLinks';
import { getNativeCapabilities, isNativeApp } from './platform';

const NOTIFY_STATE_KEY = 'polaris:local-notify-state:v1';
const STARTUP_CHECK_SESSION_KEY = 'polaris:startup-notify-checked:v1';
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const RESIGN_REMINDER_MS = 6 * 24 * 60 * 60 * 1000;
const SUMMARY_NOTIFICATION_ID = 9001;
const RESIGN_NOTIFICATION_ID = 9002;

interface LocalNotifyState {
  lastCheckAt?: string;
  notifiedVersions: Record<string, string>;
}

let listenerRegistered = false;
let isChecking = false;

function readState(): LocalNotifyState {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return { notifiedVersions: {} };
  }
  try {
    const raw = window.localStorage.getItem(NOTIFY_STATE_KEY);
    if (!raw) return { notifiedVersions: {} };
    const parsed = JSON.parse(raw) as Partial<LocalNotifyState>;
    return {
      lastCheckAt: typeof parsed.lastCheckAt === 'string' ? parsed.lastCheckAt : undefined,
      notifiedVersions:
        parsed.notifiedVersions && typeof parsed.notifiedVersions === 'object'
          ? (parsed.notifiedVersions as Record<string, string>)
          : {}
    };
  } catch {
    return { notifiedVersions: {} };
  }
}

function writeState(next: LocalNotifyState): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIFY_STATE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function getLocalNotifySummary(): {
  lastCheckAt: string | null;
  dedupeCount: number;
} {
  const state = readState();
  return {
    lastCheckAt: state.lastCheckAt || null,
    dedupeCount: Object.keys(state.notifiedVersions).length
  };
}

export async function requestLocalNotifyPermission(): Promise<
  'granted' | 'denied' | 'unavailable'
> {
  const caps = getNativeCapabilities();
  if (!caps.isNative || !caps.localNotifications) return 'unavailable';
  try {
    const curr = await LocalNotifications.checkPermissions();
    if (curr.display === 'granted') return 'granted';
    const next = await LocalNotifications.requestPermissions();
    return next.display === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export interface UpdateCheckResult {
  checked: boolean;
  reason: 'ok' | 'unavailable' | 'disabled' | 'throttled' | 'busy' | 'no-favorites' | 'error';
  updatableTotal: number;
  newlyNotified: number;
  permission?: 'granted' | 'denied' | 'unavailable';
}

/**
 * 纯本地收藏更新检查（无 APNs）：
 * - 启动检查 + 切回前台每日最多 1 次；
 * - 同版本只通知 1 次（按 canonicalId -> latestVersion 去重）；
 * - 点击通知直达 /favorites?filter=updatable。
 */
export async function checkFavoriteUpdatesAndNotify(
  trigger: 'startup' | 'daily-resume' | 'manual'
): Promise<UpdateCheckResult> {
  const caps = getNativeCapabilities();
  if (!caps.isNative || !caps.localNotifications) {
    return { checked: false, reason: 'unavailable', updatableTotal: 0, newlyNotified: 0 };
  }
  const prefs = getPrefs();
  if (prefs.localUpdateNotifyEnabled === false) {
    return { checked: false, reason: 'disabled', updatableTotal: 0, newlyNotified: 0 };
  }
  if (isChecking) {
    return { checked: false, reason: 'busy', updatableTotal: 0, newlyNotified: 0 };
  }

  if (trigger === 'startup' && typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
    try {
      if (window.sessionStorage.getItem(STARTUP_CHECK_SESSION_KEY) === '1') {
        return { checked: false, reason: 'throttled', updatableTotal: 0, newlyNotified: 0 };
      }
      window.sessionStorage.setItem(STARTUP_CHECK_SESSION_KEY, '1');
    } catch {
      // Ignore sessionStorage errors
    }
  }

  const state = readState();
  if (trigger === 'daily-resume' && state.lastCheckAt) {
    const elapsed = Date.now() - Date.parse(state.lastCheckAt);
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < CHECK_INTERVAL_MS) {
      return { checked: false, reason: 'throttled', updatableTotal: 0, newlyNotified: 0 };
    }
  }

  const trackedFavs = getFavorites().filter(
    (f) => f.type === 'app' && !f.trackingPaused && Boolean(getFavoriteTrackedVersion(f))
  );
  if (trackedFavs.length === 0) {
    writeState({ ...state, lastCheckAt: new Date().toISOString() });
    return { checked: true, reason: 'no-favorites', updatableTotal: 0, newlyNotified: 0 };
  }

  isChecking = true;
  try {
    const needIos = trackedFavs.some(
      (f) => f.type === 'app' && !f.canonicalId.startsWith('android:')
    );
    const needAndroid = trackedFavs.some(
      (f) => f.type === 'app' && f.canonicalId.startsWith('android:')
    );

    const [iosRes, androidRes] = await Promise.all([
      needIos ? fetchIosApps().catch(() => null) : Promise.resolve(null),
      needAndroid ? fetchAndroidApps().catch(() => null) : Promise.resolve(null)
    ]);

    const latestMap = new Map<string, { name: string; version: string }>();
    const customApps = Object.values(buildCustomSourceAppMap());
    for (const app of [...(iosRes?.items || []), ...(androidRes?.items || []), ...customApps]) {
      const ver = app.latestVersion || app.channels[0]?.version;
      if (ver) latestMap.set(app.canonicalId, { name: app.name, version: ver });
    }

    const updatable: Array<{ canonicalId: string; name: string; latestVersion: string }> = [];
    for (const fav of trackedFavs) {
      const latest =
        latestMap.get(fav.canonicalId) ||
        (fav.snapshot.targetId ? latestMap.get(fav.snapshot.targetId) : undefined);
      if (!latest) continue;
      if (isVersionUpdatePending(getFavoriteTrackedVersion(fav), latest.version, fav.ignoredVersion)) {
        updatable.push({
          canonicalId: fav.canonicalId,
          name: latest.name || fav.snapshot.title,
          latestVersion: latest.version
        });
      }
    }

    const freshItems = updatable.filter(
      (item) => state.notifiedVersions[item.canonicalId] !== item.latestVersion
    );

    const nextState: LocalNotifyState = {
      lastCheckAt: new Date().toISOString(),
      notifiedVersions: { ...state.notifiedVersions }
    };

    if (freshItems.length === 0) {
      writeState(nextState);
      return {
        checked: true,
        reason: 'ok',
        updatableTotal: updatable.length,
        newlyNotified: 0
      };
    }

    let permission: 'granted' | 'denied' | 'unavailable' = 'unavailable';
    if (trigger === 'manual' || trigger === 'startup') {
      permission = await requestLocalNotifyPermission();
    } else {
      const curr = await LocalNotifications.checkPermissions().catch(() => null);
      permission = curr?.display === 'granted' ? 'granted' : 'denied';
    }

    if (permission !== 'granted') {
      writeState(nextState);
      return {
        checked: true,
        reason: 'ok',
        updatableTotal: updatable.length,
        newlyNotified: 0,
        permission
      };
    }

    const preview = freshItems
      .slice(0, 3)
      .map((x) => `${x.name} ${/^v/i.test(x.latestVersion) ? x.latestVersion : `v${x.latestVersion}`}`)
      .join('、');
    const suffix = freshItems.length > 3 ? ` 等 ${freshItems.length} 项` : '';

    await LocalNotifications.schedule({
      notifications: [
        {
          id: SUMMARY_NOTIFICATION_ID,
          title: `Polaris · 发现 ${freshItems.length} 款收藏有新版本`,
          body: `${preview}${suffix}，点击前往待更新列表`,
          schedule: { at: new Date(Date.now() + 800) },
          extra: { route: '/favorites?filter=updatable' }
        }
      ]
    });

    for (const item of freshItems) {
      nextState.notifiedVersions[item.canonicalId] = item.latestVersion;
    }
    writeState(nextState);

    return {
      checked: true,
      reason: 'ok',
      updatableTotal: updatable.length,
      newlyNotified: freshItems.length,
      permission
    };
  } catch {
    return { checked: false, reason: 'error', updatableTotal: 0, newlyNotified: 0 };
  } finally {
    isChecking = false;
  }
}

export async function syncResignReminderSchedule(
  enabled: boolean,
  lastSignedAtIso?: string
): Promise<void> {
  const caps = getNativeCapabilities();
  if (!caps.isNative || !caps.localNotifications) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: RESIGN_NOTIFICATION_ID }]
    }).catch(() => {});
    if (!enabled) return;
    const baseMs = lastSignedAtIso ? Date.parse(lastSignedAtIso) : NaN;
    if (!Number.isFinite(baseMs) || baseMs <= 0) return;
    const targetMs = baseMs + RESIGN_REMINDER_MS;
    if (targetMs <= Date.now()) return;
    const perm = await LocalNotifications.checkPermissions().catch(() => null);
    if (perm?.display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: RESIGN_NOTIFICATION_ID,
          title: 'Polaris · 侧载续签提醒',
          body: '距离上次签名已满 6 天，记得打开 SideStore / AltStore 续签应用。',
          schedule: { at: new Date(targetMs) },
          extra: { route: '/favorites' }
        }
      ]
    });
  } catch {
    // Ignore local notification scheduling errors
  }
}

/** Silently record last signing time and reschedule 6-day reminder when enabled. */
export function recordSignerLaunchAndScheduleResignReminder(): void {
  const nowIso = new Date().toISOString();
  const nextPrefs = savePrefs({ lastSignedAt: nowIso });
  if (nextPrefs.resignReminderEnabled) {
    void syncResignReminderSchedule(true, nowIso);
  }
}

export function initLocalNotifications(): void {
  if (listenerRegistered || !isNativeApp()) return;
  const caps = getNativeCapabilities();
  if (!caps.localNotifications) return;
  listenerRegistered = true;

  void LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
    const route =
      (action.notification?.extra as { route?: unknown } | undefined)?.route ||
      '/favorites?filter=updatable';
    if (typeof route === 'string' && route.startsWith('/')) {
      window.location.href = toNativeRouteUrl(route);
    }
  }).catch(() => {});

  setTimeout(() => {
    void checkFavoriteUpdatesAndNotify('startup');
  }, 1500);

  if (caps.app) {
    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void checkFavoriteUpdatesAndNotify('daily-resume');
      }
    }).catch(() => {});
  }
}
