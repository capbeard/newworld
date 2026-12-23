import { AppLauncher } from '@capacitor/app-launcher';
import { getNativeCapabilities, isNativeApp } from './platform';

export interface OpenLcSignOptions {
  lcSignUrl: string;
  ipaUrl: string;
  onOpened?: () => void;
  onFallbackCopy: (ipaUrl: string, message: string) => void;
}

const FALLBACK_MSG = '未检测到 LCSign，已复制 .ipa 直链，请在签名工具中粘贴导入';

/**
 * 一键转 LCSign（loadcontroller://import?url=...&name=...）：
 * - 原生 iOS：优先使用 AppLauncher.canOpenUrl / openUrl 精准探测；
 * - Web / Safari：尝试拉起协议，1.1s 内页面未切出则自动回退复制 .ipa 直链。
 */
export async function openInLcSignWithFallback({
  lcSignUrl,
  ipaUrl,
  onOpened,
  onFallbackCopy
}: OpenLcSignOptions): Promise<void> {
  if (!lcSignUrl || !ipaUrl) return;

  const caps = getNativeCapabilities();
  if (isNativeApp() && caps.appLauncher) {
    try {
      const can = await AppLauncher.canOpenUrl({ url: 'loadcontroller://' });
      if (!can.value) {
        onFallbackCopy(ipaUrl, FALLBACK_MSG);
        return;
      }
      const opened = await AppLauncher.openUrl({ url: lcSignUrl });
      if (opened.completed) {
        onOpened?.();
        return;
      }
    } catch {
      // Fall through to copy fallback
    }
    onFallbackCopy(ipaUrl, FALLBACK_MSG);
    return;
  }

  // Web / iOS Safari fallback detection
  let leftPage = false;
  const markLeft = () => {
    leftPage = true;
    cleanup();
    onOpened?.();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') markLeft();
  };
  const cleanup = () => {
    window.removeEventListener('pagehide', markLeft);
    window.removeEventListener('blur', markLeft);
    document.removeEventListener('visibilitychange', onVisibility);
  };

  window.addEventListener('pagehide', markLeft, { once: true });
  window.addEventListener('blur', markLeft, { once: true });
  document.addEventListener('visibilitychange', onVisibility);

  try {
    window.location.href = lcSignUrl;
  } catch {
    cleanup();
    onFallbackCopy(ipaUrl, FALLBACK_MSG);
    return;
  }

  window.setTimeout(() => {
    cleanup();
    if (!leftPage && document.visibilityState !== 'hidden') {
      onFallbackCopy(ipaUrl, FALLBACK_MSG);
    }
  }, 1100);
}
