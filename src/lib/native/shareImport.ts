import { App } from '@capacitor/app';
import { isSafeSourceUrl } from '@/lib/url';
import { normalizeRoutePathname, toNativeRouteUrl } from './internalLinks';
import { getNativeCapabilities, isNativeApp } from './platform';

export const SHARE_IMPORT_EVENT = 'polaris:share-import';

export interface ShareImportPayload {
  url?: string;
  error?: string;
}

let listenerRegistered = false;

function isTelegramHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 't.me' || host === 'telegram.me' || host === 'telegram.dog';
  } catch {
    return false;
  }
}

export function extractImportSourceUrl(rawUrl: string): ShareImportPayload | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const isCustomDeepLink =
      (parsed.protocol === 'polaris:' || parsed.protocol === 'newworld:') &&
      parsed.hostname.toLowerCase() === 'import-source';
    const isQueryImport = parsed.searchParams.has('importSource');
    if (!isCustomDeepLink && !isQueryImport) return null;

    const target = (
      isCustomDeepLink
        ? parsed.searchParams.get('url')
        : parsed.searchParams.get('importSource')
    )?.trim();

    if (!target) {
      return { error: '分享链接中未包含有效的软件源地址。' };
    }
    if (!isSafeSourceUrl(target)) {
      return { error: '仅支持导入 https:// 或 http:// 开头的软件源链接。' };
    }
    if (isTelegramHost(target)) {
      return { error: '不支持导入 Telegram 频道链接，请分享 JSON 软件源地址。' };
    }
    return { url: target };
  } catch {
    return null;
  }
}

function routeShareImport(payload: ShareImportPayload): void {
  const onAppsPage = normalizeRoutePathname(window.location.pathname) === '/';
  if (onAppsPage) {
    window.dispatchEvent(new CustomEvent<ShareImportPayload>(SHARE_IMPORT_EVENT, { detail: payload }));
    return;
  }
  const params = new URLSearchParams();
  params.set('tab', 'sources');
  if (payload.url) params.set('importSource', payload.url);
  if (payload.error) params.set('importError', payload.error);
  window.location.href = toNativeRouteUrl(`/?${params.toString()}`);
}

export function initShareImportListener(): void {
  if (listenerRegistered || !isNativeApp()) return;
  const caps = getNativeCapabilities();
  if (!caps.app) return;
  listenerRegistered = true;

  void App.getLaunchUrl()
    .then((res) => {
      if (!res?.url) return;
      const payload = extractImportSourceUrl(res.url);
      if (payload) routeShareImport(payload);
    })
    .catch(() => {});

  void App.addListener('appUrlOpen', ({ url }) => {
    const payload = extractImportSourceUrl(url);
    if (payload) routeShareImport(payload);
  }).catch(() => {});
}
