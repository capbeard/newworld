import { Browser } from '@capacitor/browser';
import { getNativeCapabilities, isNativeApp } from './platform';

let installed = false;

function parseExternalHttpUrl(rawHref: string): string | null {
  if (!rawHref) return null;
  try {
    const parsed = new URL(rawHref, window.location.href);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.origin === window.location.origin) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  const safe = parseExternalHttpUrl(url);
  if (!safe) return;

  const caps = getNativeCapabilities();
  if (caps.isNative && caps.browser) {
    try {
      await Browser.open({ url: safe, presentationStyle: 'popover' });
      return;
    } catch {
      // Fallback to default window open if Browser plugin fails
    }
  }
  window.open(safe, '_blank', 'noopener,noreferrer');
}

/**
 * 原生壳外链拦截：所有外部 http/https 链接（原帖、仓库、Docker Hub、外链下载等）
 * 统一交由系统浏览器打开，不困在 WebView；不拦截同源路由及 loadcontroller:// 等自定义协议。
 */
export function installExternalLinkInterceptor(): void {
  if (installed || !isNativeApp() || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener(
    'click',
    (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#')) return;

      const externalUrl = parseExternalHttpUrl(rawHref);
      if (!externalUrl) return;

      event.preventDefault();
      event.stopPropagation();
      void openExternalUrl(externalUrl);
    },
    true
  );
}
