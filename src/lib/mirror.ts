import type { SiteConfig, UserPrefs } from '@/types/contract';
import { isSafeHttpsUrl } from './url';

const GITHUB_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'codeload.github.com',
  'gist.githubusercontent.com'
]);

/** Return true if URL points to a GitHub domain suitable for mirror prefixing. */
export function isGitHubDownloadUrl(rawUrl?: string): boolean {
  if (!rawUrl || !isSafeHttpsUrl(rawUrl)) return false;
  try {
    const { hostname } = new URL(rawUrl);
    return GITHUB_DOWNLOAD_HOSTS.has(hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function resolveMirrorConfig(
  prefs: UserPrefs,
  config: SiteConfig | null
): { enabled: boolean; label: string; prefix: string } {
  const custom = prefs.mirror.customPrefix.trim();
  if (custom && isSafeHttpsUrl(custom)) {
    const prefix = custom.endsWith('/') ? custom : `${custom}/`;
    return {
      enabled: prefs.mirror.enabled,
      label: '自定义镜像',
      prefix
    };
  }

  const mirrors = config?.mirrors || [];
  const matched =
    mirrors.find((m) => m.id === prefs.mirror.activeMirrorId) || mirrors[0];
  if (matched && isSafeHttpsUrl(matched.prefix)) {
    const prefix = matched.prefix.endsWith('/') ? matched.prefix : `${matched.prefix}/`;
    return {
      enabled: prefs.mirror.enabled,
      label: matched.name,
      prefix
    };
  }

  return {
    enabled: false,
    label: '官方直连',
    prefix: ''
  };
}

/** Rewrite GitHub download links when mirror mode is enabled; keep others untouched. */
export function applyMirrorUrl(
  rawUrl: string,
  prefs: UserPrefs,
  config: SiteConfig | null
): {
  url: string;
  originalUrl: string;
  mirrored: boolean;
  eligible: boolean;
  mirrorLabel: string;
} {
  const eligible = isGitHubDownloadUrl(rawUrl);
  const resolved = resolveMirrorConfig(prefs, config);

  if (eligible && resolved.enabled && resolved.prefix) {
    return {
      url: `${resolved.prefix}${rawUrl}`,
      originalUrl: rawUrl,
      mirrored: true,
      eligible: true,
      mirrorLabel: resolved.label
    };
  }

  return {
    url: rawUrl,
    originalUrl: rawUrl,
    mirrored: false,
    eligible,
    mirrorLabel: '官方直连'
  };
}

function parseSemverParts(version: string): number[] | null {
  const cleaned = version.trim().replace(/^v/i, '').split(/[+-]/)[0];
  if (!cleaned || !/^\d+(\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((n) => Number.parseInt(n, 10));
}

/** Compare downloaded version against latest version for update badges. */
export function compareVersions(
  downloaded?: string,
  latest?: string
): 'update' | 'current' | 'unknown' {
  const d = downloaded?.trim();
  const l = latest?.trim();
  if (!d || !l) return 'unknown';
  if (d.replace(/^v/i, '') === l.replace(/^v/i, '')) return 'current';

  const dParts = parseSemverParts(d);
  const lParts = parseSemverParts(l);
  if (!dParts || !lParts) {
    return d !== l ? 'update' : 'current';
  }

  const len = Math.max(dParts.length, lParts.length);
  for (let i = 0; i < len; i++) {
    const dv = dParts[i] ?? 0;
    const lv = lParts[i] ?? 0;
    if (lv > dv) return 'update';
    if (lv < dv) return 'current';
  }
  return d.replace(/^v/i, '') !== l.replace(/^v/i, '') ? 'update' : 'current';
}
