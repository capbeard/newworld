import { isNativeApp } from './platform';

let installed = false;

/**
 * 归一化路径名，兼容 Web（/apps、/apps/）与原生静态文件（/apps/index.html、/index.html）。
 */
export function normalizeRoutePathname(pathname: string): string {
  const cleaned = String(pathname || '/')
    .replace(/\/index\.html$/i, '')
    .replace(/\/+$/, '');
  return cleaned || '/';
}

/**
 * 将同源无扩展名非根路径改写为 `<path>/index.html`，保留 query 与 hash。
 * 使用 protocol + host 判定同源，兼容 iOS Capacitor 的 capacitor://localhost。
 */
export function rewritePathForNativeStatic(rawHref: string, baseHref?: string): string | null {
  if (!rawHref || rawHref.startsWith('#')) return null;
  if (typeof window === 'undefined' && !baseHref) return null;

  try {
    const base = new URL(baseHref || window.location.href);
    const parsed = new URL(rawHref, base);
    if (parsed.protocol !== base.protocol || parsed.host !== base.host) {
      return null;
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') {
      return null;
    }
    const lastSeg = cleanPath.split('/').pop() || '';
    if (lastSeg.includes('.')) {
      return null;
    }
    return `${cleanPath}/index.html${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

/**
 * 统一路由改写入口：仅原生壳改写为 /index.html，Web/PWA 原样返回。
 */
export function toNativeRouteUrl(rawHref: string): string {
  if (!isNativeApp()) return rawHref;
  return rewritePathForNativeStatic(rawHref) ?? rawHref;
}

/**
 * 原生壳内部链接拦截（仅 isNativeApp，冒泡阶段）：
 * - 保留 AppLayout 激活态底栏点击平滑回顶与 polaris:tab-refresh 逻辑；
 * - 将同源无扩展名非根链接改跳 <path>/index.html，保留 query 与 hash。
 */
export function installInternalLinkInterceptor(): void {
  if (installed || !isNativeApp() || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener(
    'click',
    (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.getAttribute('data-active') === 'true') return;
      if (anchor.hasAttribute('download')) return;
      if (anchor.target && anchor.target !== '_self') return;

      const rawHref = anchor.getAttribute('href') || '';
      const rewritten = rewritePathForNativeStatic(rawHref);
      if (!rewritten) return;

      event.preventDefault();
      window.location.href = rewritten;
    },
    false
  );
}
