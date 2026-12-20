import type { MirrorSource, SiteConfig, UserPrefs } from '@/types/contract';
import { isSafeHttpsUrl } from './url';

export interface MirrorProbeResult {
  id: string;
  name: string;
  prefix: string;
  ok: boolean;
  latencyMs: number | null;
  error?: string;
}

export interface MirrorBenchmarkReport {
  testedAt: number;
  results: MirrorProbeResult[];
  fastestId: string | null;
}

const MIRROR_PROBE_TARGET =
  'https://raw.githubusercontent.com/capbeard/newworld/main/public/data/config/site.json';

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

/**
 * Benchmark built-in GitHub mirrors concurrently in the browser.
 * Excludes failed/timeout/hijacked endpoints and picks the lowest-latency mirror.
 */
export async function benchmarkMirrors(
  mirrors: MirrorSource[],
  timeoutMs = 4500
): Promise<MirrorBenchmarkReport> {
  const validMirrors = mirrors.filter((m) => isSafeHttpsUrl(m.prefix));
  const results = await Promise.all(
    validMirrors.map(async (mirror): Promise<MirrorProbeResult> => {
      const prefix = mirror.prefix.endsWith('/') ? mirror.prefix : `${mirror.prefix}/`;
      const probeUrl = `${prefix}${MIRROR_PROBE_TARGET}?t=${Date.now()}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        const res = await fetch(probeUrl, {
          signal: controller.signal,
          cache: 'no-store'
        });
        const latencyMs = Math.max(
          1,
          Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
        );
        if (!res.ok) {
          return {
            id: mirror.id,
            name: mirror.name,
            prefix,
            ok: false,
            latencyMs: null,
            error: `HTTP ${res.status}`
          };
        }
        const text = await res.text();
        if (!text.includes('"appVersion"')) {
          return {
            id: mirror.id,
            name: mirror.name,
            prefix,
            ok: false,
            latencyMs: null,
            error: '响应内容异常'
          };
        }
        return {
          id: mirror.id,
          name: mirror.name,
          prefix,
          ok: true,
          latencyMs
        };
      } catch (err) {
        return {
          id: mirror.id,
          name: mirror.name,
          prefix,
          ok: false,
          latencyMs: null,
          error: err instanceof DOMException && err.name === 'AbortError' ? '超时' : '不可达'
        };
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const sortedWorking = results
    .filter((r) => r.ok && typeof r.latencyMs === 'number')
    .sort((a, b) => (a.latencyMs ?? 99999) - (b.latencyMs ?? 99999));

  return {
    testedAt: Date.now(),
    results,
    fastestId: sortedWorking[0]?.id ?? null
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
