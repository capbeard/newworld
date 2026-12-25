import { App } from '@capacitor/app';
import { isSafeSourceUrl } from '@/lib/url';
import { normalizeRoutePathname, toNativeRouteUrl } from './internalLinks';
import { getNativeCapabilities, isNativeApp } from './platform';

export const SHARE_IMPORT_EVENT = 'polaris:share-import';

export interface ShareImportPayload {
  kind?: 'source' | 'github-repo';
  url?: string;
  repoFullName?: string;
  error?: string;
}

const RESERVED_GH_OWNERS = new Set([
  'search',
  'topics',
  'explore',
  'settings',
  'notifications',
  'orgs',
  'marketplace',
  'sponsors',
  'features',
  'about',
  'pricing',
  'login',
  'join',
  'collections',
  'trending'
]);

/** Extract `owner/repo` from a GitHub repository URL (ignoring raw/blob JSON source URLs). */
export function extractGitHubRepoFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') return null;
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!owner || !repo || RESERVED_GH_OWNERS.has(owner.toLowerCase())) return null;
    // Ignore direct raw/blob/releases JSON source files
    const third = parts[2]?.toLowerCase();
    if (
      parts.length >= 3 &&
      (third === 'raw' || third === 'blob' || third === 'releases') &&
      /\.json$/i.test(parsed.pathname)
    ) {
      return null;
    }
    if (/\.json$/i.test(repo)) return null;
    return `${owner}/${repo}`;
  } catch {
    return null;
  }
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
    const hostLower = parsed.hostname.toLowerCase();
    const isCustomSourceLink =
      (parsed.protocol === 'polaris:' || parsed.protocol === 'newworld:') &&
      hostLower === 'import-source';
    const isCustomRepoLink =
      (parsed.protocol === 'polaris:' || parsed.protocol === 'newworld:') &&
      hostLower === 'import-repo';
    const isQueryImport = parsed.searchParams.has('importSource');
    const isQueryRepo = parsed.searchParams.has('importRepo');
    if (!isCustomSourceLink && !isCustomRepoLink && !isQueryImport && !isQueryRepo) return null;

    if (isCustomRepoLink || isQueryRepo) {
      const repoParam = (
        isCustomRepoLink
          ? parsed.searchParams.get('url') || parsed.searchParams.get('repo')
          : parsed.searchParams.get('importRepo')
      )?.trim();
      if (!repoParam) return { kind: 'github-repo', error: '分享链接中未包含有效的 GitHub 仓库地址。' };
      const fullName = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoParam)
        ? repoParam
        : extractGitHubRepoFromUrl(repoParam);
      if (!fullName) {
        return { kind: 'github-repo', error: '未能识别 GitHub 仓库地址。' };
      }
      return { kind: 'github-repo', repoFullName: fullName, url: `https://github.com/${fullName}` };
    }

    const target = (
      isCustomSourceLink
        ? parsed.searchParams.get('url')
        : parsed.searchParams.get('importSource')
    )?.trim();

    if (!target) {
      return { kind: 'source', error: '分享链接中未包含有效的软件源地址。' };
    }
    if (!isSafeSourceUrl(target)) {
      return { kind: 'source', error: '仅支持导入 https:// 或 http:// 开头的软件源链接。' };
    }
    if (isTelegramHost(target)) {
      return { kind: 'source', error: '不支持导入 Telegram 频道链接，请分享 JSON 软件源地址。' };
    }
    const ghRepo = extractGitHubRepoFromUrl(target);
    if (ghRepo) {
      return { kind: 'github-repo', repoFullName: ghRepo, url: `https://github.com/${ghRepo}` };
    }
    return { kind: 'source', url: target };
  } catch {
    return null;
  }
}

const HANDLED_LAUNCH_URL_KEY = 'polaris:handled-launch-url:v1';
type ShareWindow = Window & { __polarisPendingShare?: ShareImportPayload };

export function consumePendingShareImport(): ShareImportPayload | null {
  if (typeof window === 'undefined') return null;
  const win = window as ShareWindow;
  const payload = win.__polarisPendingShare || null;
  if (payload) {
    delete win.__polarisPendingShare;
  }
  return payload;
}

function routeShareImport(payload: ShareImportPayload): void {
  const onAppsPage = normalizeRoutePathname(window.location.pathname) === '/';
  if (onAppsPage) {
    (window as ShareWindow).__polarisPendingShare = payload;
    window.dispatchEvent(new CustomEvent<ShareImportPayload>(SHARE_IMPORT_EVENT, { detail: payload }));
    return;
  }
  const params = new URLSearchParams();
  if (payload.kind === 'github-repo' && payload.repoFullName) {
    params.set('tab', 'trending');
    params.set('importRepo', payload.repoFullName);
  } else {
    params.set('tab', 'sources');
    if (payload.url) params.set('importSource', payload.url);
    if (payload.error) params.set('importError', payload.error);
  }
  window.location.href = toNativeRouteUrl(`/?${params.toString()}`);
}

export function initShareImportListener(): void {
  if (listenerRegistered || !isNativeApp()) return;
  const caps = getNativeCapabilities();
  if (!caps.app) return;
  listenerRegistered = true;

  void App.getLaunchUrl()
    .then((res) => {
      const rawUrl = res?.url?.trim();
      if (!rawUrl) return;
      try {
        if (window.sessionStorage.getItem(HANDLED_LAUNCH_URL_KEY) === rawUrl) return;
        window.sessionStorage.setItem(HANDLED_LAUNCH_URL_KEY, rawUrl);
      } catch {
        // Ignore sessionStorage errors
      }
      const payload = extractImportSourceUrl(rawUrl);
      if (payload) routeShareImport(payload);
    })
    .catch(() => {});

  void App.addListener('appUrlOpen', ({ url }) => {
    const payload = extractImportSourceUrl(url);
    if (payload) routeShareImport(payload);
  }).catch(() => {});
}
