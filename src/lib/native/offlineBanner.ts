import { App } from '@capacitor/app';
import { normalizeRoutePathname } from './internalLinks';
import {
  NETWORK_STATE_EVENT,
  formatCacheTimestamp,
  getOfflineBannerState,
  reportNetworkOnline,
  reportOfflineCacheHit,
  type OfflineBannerState
} from './offlineCache';
import { getNativeCapabilities, isNativeApp } from './platform';

let initialized = false;
let wasOffline = false;
let recoverTimer: ReturnType<typeof setTimeout> | null = null;

function resolveActiveTabId(): 'discover' | 'apps' | 'selfhost' | 'favorites' | 'settings' {
  const p = normalizeRoutePathname(window.location.pathname || '/');
  if (p.startsWith('/apps')) return 'apps';
  if (p.startsWith('/selfhost')) return 'selfhost';
  if (p.startsWith('/favorites')) return 'favorites';
  if (p.startsWith('/settings')) return 'settings';
  return 'discover';
}

function triggerCurrentTabRefresh(): void {
  const tab = resolveActiveTabId();
  window.dispatchEvent(new CustomEvent('nw:tab-refresh', { detail: { tab } }));
}

function renderBanner(state: OfflineBannerState, recoveredMsg?: string): void {
  const banner = document.getElementById('nw-offline-banner');
  const textEl = document.getElementById('nw-offline-banner-text');
  const btnEl = document.getElementById('nw-offline-banner-refresh');
  if (!banner || !textEl) return;

  if (recoveredMsg) {
    textEl.textContent = recoveredMsg;
    banner.classList.remove('hidden');
    banner.classList.add('flex');
    if (btnEl) btnEl.classList.add('hidden');
    return;
  }

  const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (!browserOffline && !state.isUsingCache) {
    banner.classList.add('hidden');
    banner.classList.remove('flex');
    return;
  }

  const ts = formatCacheTimestamp(state.cachedAt);
  let msg = '当前离线 · 展示最近缓存数据';
  if (state.reason === 'bundled-snapshot') {
    msg = ts
      ? `网络不可用 · 展示内置快照（数据时间 ${ts}）`
      : '网络不可用 · 展示内置快照数据';
  } else if (state.reason === 'network-error' && !browserOffline) {
    msg = ts
      ? `网络异常 · 展示缓存数据（缓存于 ${ts}）`
      : '网络异常 · 展示最近缓存数据';
  } else if (ts) {
    msg = `当前离线 · 展示缓存数据（缓存于 ${ts}）`;
  }

  textEl.textContent = msg;
  banner.classList.remove('hidden');
  banner.classList.add('flex');
  if (btnEl) btnEl.classList.remove('hidden');
}

export function initOfflineBanner(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  wasOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  const btnEl = document.getElementById('nw-offline-banner-refresh');
  if (btnEl) {
    btnEl.addEventListener('click', () => {
      triggerCurrentTabRefresh();
    });
  }

  const handleStateUpdate = (e: Event) => {
    if (recoverTimer) {
      clearTimeout(recoverTimer);
      recoverTimer = null;
    }
    const detail = (e as CustomEvent<OfflineBannerState>).detail || getOfflineBannerState();
    if (detail.isUsingCache) wasOffline = true;
    renderBanner(detail);
  };

  const handleOffline = () => {
    wasOffline = true;
    reportOfflineCacheHit(getOfflineBannerState().cachedAt, 'offline');
    renderBanner(getOfflineBannerState());
  };

  const handleOnline = () => {
    if (recoverTimer) clearTimeout(recoverTimer);
    if (wasOffline) {
      wasOffline = false;
      reportNetworkOnline();
      renderBanner(getOfflineBannerState(), '网络已恢复，正在自动刷新...');
      triggerCurrentTabRefresh();
      recoverTimer = setTimeout(() => {
        recoverTimer = null;
        renderBanner(getOfflineBannerState());
      }, 2200);
    } else {
      reportNetworkOnline();
      renderBanner(getOfflineBannerState());
    }
  };

  window.addEventListener(NETWORK_STATE_EVENT, handleStateUpdate);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);

  if (isNativeApp() && getNativeCapabilities().app) {
    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive && (wasOffline || getOfflineBannerState().isUsingCache)) {
        if (navigator.onLine !== false) {
          handleOnline();
        }
      }
    }).catch(() => {});
  }

  if (wasOffline) {
    renderBanner(getOfflineBannerState());
  }
}
