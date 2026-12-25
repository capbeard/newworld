import type { MirrorSource, SiteConfig, UserPrefs } from '@/types/contract';
import { getPrefs, savePrefs } from './storage';
import { isSafeHttpsUrl } from './url';

const MIRROR_BENCH_SESSION_KEY = 'polaris:mirror-bench:v1';
const LEGACY_MIRROR_BENCH_SESSION_KEY = 'nw:mirror-bench:v1';
const MIRROR_BENCH_TTL_MS = 30 * 60 * 1000;
let runtimeFallbackDirect = false;
let lastFastestLatencyMs: number | null = null;
let benchInFlight: Promise<MirrorBenchmarkReport | null> | null = null;

function readCachedBench(): { testedAt?: number; fastestId?: string | null; fastestLatencyMs?: number | null } | null {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') return null;
  try {
    let raw = window.sessionStorage.getItem(MIRROR_BENCH_SESSION_KEY);
    if (!raw) {
      const legacy = window.sessionStorage.getItem(LEGACY_MIRROR_BENCH_SESSION_KEY);
      if (legacy) {
        window.sessionStorage.setItem(MIRROR_BENCH_SESSION_KEY, legacy);
        window.sessionStorage.removeItem(LEGACY_MIRROR_BENCH_SESSION_KEY);
        raw = legacy;
      }
    }
    if (!raw) return null;
    return JSON.parse(raw) as { testedAt?: number; fastestId?: string | null; fastestLatencyMs?: number | null };
  } catch {
    return null;
  }
}

export function getCachedMirrorBenchmark(): {
  fresh: boolean;
  fastestId: string | null;
  latencyMs: number | null;
} {
  const cached = readCachedBench();
  if (cached && typeof cached.testedAt === 'number' && Date.now() - cached.testedAt < MIRROR_BENCH_TTL_MS) {
    runtimeFallbackDirect = cached.fastestId === null;
    lastFastestLatencyMs = typeof cached.fastestLatencyMs === 'number' ? cached.fastestLatencyMs : null;
    return {
      fresh: true,
      fastestId: cached.fastestId ?? null,
      latencyMs: lastFastestLatencyMs
    };
  }
  return { fresh: false, fastestId: null, latencyMs: null };
}

export function isMirrorRuntimeFallbackDirect(): boolean {
  return runtimeFallbackDirect;
}

export function getMirrorRuntimeLabel(
  prefs: UserPrefs,
  config: SiteConfig | null,
  isTesting = false
): string {
  if (!prefs.mirror.enabled) return '已关闭 · 官方直连';
  if (isTesting) return '自动择优 · 测速中…';
  if (runtimeFallbackDirect) return '全部镜像暂不可用 · 已自动回退直连';
  const resolved = resolveMirrorConfig(prefs, config);
  if (resolved.enabled && resolved.prefix) {
    const latency =
      typeof lastFastestLatencyMs === 'number'
        ? lastFastestLatencyMs
        : getCachedMirrorBenchmark().latencyMs;
    return latency !== null
      ? `自动择优 · ${resolved.label} · ${latency}ms`
      : `自动择优 · ${resolved.label}`;
  }
  return '自动择优 · 官方直连';
}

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
  'https://raw.githubusercontent.com/capbeard/polaris/main/public/data/config/site.json';

const GITHUB_DOWNLOAD_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com'
]);

/**
 * Return true ONLY for GitHub binary release asset direct downloads.
 * Strictly excludes HTML pages such as `/releases/tag/...`, `/releases`, or repo homepages.
 */
export function isGitHubDownloadUrl(rawUrl?: string): boolean {
  if (!rawUrl || !isSafeHttpsUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (GITHUB_DOWNLOAD_HOSTS.has(host)) return true;
    if (host === 'github.com') {
      return /^\/[^/]+\/[^/]+\/releases\/download\/.+/i.test(parsed.pathname);
    }
    return false;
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

/**
 * 会话级自动测速（30 分钟节流）：
 * - 若有可用镜像则静默切换至最快源（保持用户开关开启）；
 * - 若全部镜像均不可达，则设置运行时回退标记，由 applyMirrorUrl 透明回退官方直连，不关掉用户开关。
 */
export async function ensureAutoMirrorSpeedtest(
  config: SiteConfig | null,
  force = false
): Promise<MirrorBenchmarkReport | null> {
  const mirrors = config?.mirrors || [];
  if (mirrors.length === 0) return null;
  const curr = getPrefs();
  if (!curr.mirror.enabled) return null;
  if (curr.mirror.customPrefix.trim()) return null;

  if (!force) {
    const cached = getCachedMirrorBenchmark();
    if (cached.fresh) return null;
  }

  if (benchInFlight) return benchInFlight;
  benchInFlight = benchmarkMirrors(mirrors, 4000)
    .then((report) => {
      const fastestEntry = report.fastestId
        ? report.results.find((r) => r.id === report.fastestId)
        : null;
      const fastestLatencyMs =
        fastestEntry && typeof fastestEntry.latencyMs === 'number'
          ? fastestEntry.latencyMs
          : null;
      lastFastestLatencyMs = fastestLatencyMs;
      if (report.fastestId) {
        runtimeFallbackDirect = false;
        const latest = getPrefs();
        if (
          latest.mirror.enabled &&
          !latest.mirror.customPrefix.trim() &&
          latest.mirror.activeMirrorId !== report.fastestId
        ) {
          savePrefs({
            mirror: {
              ...latest.mirror,
              mode: 'auto',
              activeMirrorId: report.fastestId
            }
          });
        }
      } else {
        runtimeFallbackDirect = true;
      }
      if (typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
        try {
          window.sessionStorage.setItem(
            MIRROR_BENCH_SESSION_KEY,
            JSON.stringify({
              testedAt: report.testedAt,
              fastestId: report.fastestId,
              fastestLatencyMs
            })
          );
        } catch {
          // ignore
        }
      }
      return report;
    })
    .finally(() => {
      benchInFlight = null;
    });

  return benchInFlight;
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

  if (eligible && resolved.enabled && resolved.prefix && !runtimeFallbackDirect) {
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

const PRERELEASE_MARKER_RE =
  /(?:^|[-_.\s+])(?:nightly|alpha|beta|rc|canary|dev|pre|snapshot)(?:[-_.\s]?\d*)?(?:$|[-_.\s+])|\d+(?:alpha|beta|rc)\d*/i;

/** Detect pre-release tags/versions such as nightly, alpha, beta, rc, canary, dev, pre, snapshot. */
export function isPrereleaseVersion(version?: string): boolean {
  if (!version || typeof version !== 'string') return false;
  return PRERELEASE_MARKER_RE.test(version.trim());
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

  const dPre = isPrereleaseVersion(d);
  const lPre = isPrereleaseVersion(l);
  // Do not prompt stable users to update to a pre-release build
  if (!dPre && lPre) return 'current';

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
  return dPre && !lPre ? 'update' : 'current';
}

/**
 * Return true when latestVersion is strictly newer than downloadedVersion
 * and not suppressed by ignoredVersion (ignoredVersion >= latestVersion).
 */
export function isVersionUpdatePending(
  downloadedVersion?: string,
  latestVersion?: string,
  ignoredVersion?: string
): boolean {
  if (!downloadedVersion?.trim() || !latestVersion?.trim()) return false;
  if (compareVersions(downloadedVersion, latestVersion) !== 'update') return false;
  if (ignoredVersion?.trim() && compareVersions(ignoredVersion, latestVersion) !== 'update') {
    return false;
  }
  return true;
}
