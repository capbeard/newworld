import { installExternalLinkInterceptor } from './externalLinks';
import { triggerHaptic, type HapticKind } from './haptics';
import { installInternalLinkInterceptor } from './internalLinks';
import { initLocalNotifications } from './notifications';
import { isNativeApp } from './platform';
import { initShareImportListener } from './shareImport';
import { syncNativeStatusBar } from './statusBar';

let booted = false;

/**
 * 原生壳统一初始化入口（幂等）。
 * 在浏览器 / PWA 环境下直接返回，保持零额外开销。
 */
export function initNativeShell(): void {
  if (booted || !isNativeApp()) return;
  booted = true;

  document.documentElement.setAttribute('data-polaris-shell', 'native');
  syncNativeStatusBar();
  installExternalLinkInterceptor();
  installInternalLinkInterceptor();
  initLocalNotifications();
  initShareImportListener();

  window.addEventListener('polaris:haptic', (ev) => {
    const kind = (ev as CustomEvent<HapticKind>).detail;
    if (kind === 'light' || kind === 'medium' || kind === 'selection' || kind === 'success') {
      triggerHaptic(kind);
    }
  });
}
