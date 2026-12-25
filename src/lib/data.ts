import type {
  AppEntry,
  AppsResponse,
  Channel,
  DockerProject,
  DockerProjectsResponse,
  EnhancementEntry,
  EnhancementGroup,
  EnhancementKind,
  EnhancementsResponse,
  SelfhostRoadmapResponse,
  SiteConfig,
  UseCaseId
} from '@/types/contract';
import { classifyAppCategory } from './classify';
import {
  isNativeApp,
  nativeFetchJson,
  readCachedJson,
  reportNetworkOnline,
  reportOfflineCacheHit,
  saveCachedJson
} from './native';
import { sanitizeHttpsUrl } from './url';
import { APP_VERSION } from './version';

const DEFAULT_SITE_CONFIG: SiteConfig = {
  version: 3,
  brandLeft: 'Polaris',
  brandRight: '',
  slogan: '开源应用与侧载雷达',
  curatorName: 'capbeard',
  appVersion: APP_VERSION,
  repoUrl: 'https://github.com/capbeard/polaris',
  telegramChannelUrl: '',
  telegramFeedbackUrl: '',
  telegramGroupUrl: 'https://t.me/newworld_app',
  telegramNote: '',
  telegramBotUsername: '',
  telegramBotNote: '',
  mirrors: [
    { id: 'ghfast', name: 'GHFast 镜像', prefix: 'https://ghfast.top/' },
    { id: 'ghproxy', name: 'GHProxy 镜像', prefix: 'https://gh-proxy.com/' },
    { id: 'bgithub', name: 'GitHub 镜像站', prefix: 'https://ghproxy.net/' }
  ],
  onboardingRecs: {
    iosCert: [],
    selfhostServer: []
  },
  curatedServices: [],
  presetSources: [
    {
      id: 'preset-capbeard-lcsign',
      name: 'capbeard 开源软件源（lcsign.json）',
      url: 'https://raw.githubusercontent.com/capbeard/ipa-source/main/lcsign.json',
      platform: 'ios',
      summary: '公开 GitHub 仓库维护的常用开源 iOS 应用直链源'
    },
    {
      id: 'preset-altgallery',
      name: 'AltGallery 开源合集',
      url: 'https://raw.githubusercontent.com/bebound/AltGallery/master/all-apps.json',
      platform: 'ios',
      summary: '社区公开维护的 AltSource 开源应用聚合源'
    },
    {
      id: 'preset-sidestore-community',
      name: 'SideStore 社区公开源',
      url: 'https://community-apps.sidestore.io/sidecommunity.json',
      platform: 'ios',
      summary: 'SideStore 官方维护的社区开源应用聚合源'
    },
    {
      id: 'preset-altstore-official',
      name: 'AltStore 官方公开源',
      url: 'https://apps.altstore.io',
      platform: 'ios',
      summary: 'AltStore 官方发布的标杆应用源（Delta / Clip 等）'
    }
  ],
  aboutText:
    'Polaris — 开源应用与侧载雷达（Open-source app & sideload radar.）。专注于高星开源应用直链浏览、多签名工具转签、自定义软件源与零后端实时追更。',
  termsSummary:
    '本站仅提供公开开源项目索引、资讯摘要与外链跳转，不托管安装包或影视资源本体。',
  privacySummary:
    '本站为纯静态前端架构，你的收藏、软件源与偏好仅保存在当前浏览器的 localStorage 中。',
  analytics: { cfBeaconToken: '' }
};

/** Base URL for runtime JSON datasets. */
export function getDataBaseUrl(): string {
  const raw = import.meta.env.PUBLIC_DATA_BASE_URL || '/data';
  return raw.replace(/\/+$/, '');
}

/** Fetch JSON with AbortController timeout and optional cache busting. */
export async function fetchJsonWithTimeout<T>(
  relativePath: string,
  opts?: { timeoutMs?: number; bypassCache?: boolean }
): Promise<T> {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const cleanPath = relativePath.replace(/^\/+/, '');
  if (isNativeApp()) {
    return nativeFetchJson<T>(cleanPath, opts);
  }
  const base = `${getDataBaseUrl()}/${cleanPath}`;
  const url = opts?.bypassCache ? `${base}?t=${Date.now()}` : base;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('当前处于离线状态');
    }
    const res = await fetch(url, {
      signal: controller.signal,
      cache: opts?.bypassCache ? 'no-store' : 'default'
    });
    if (!res.ok) {
      throw new Error(`数据请求失败（HTTP ${res.status}）`);
    }
    const parsed = (await res.json()) as T;
    void saveCachedJson(cleanPath, parsed);
    reportNetworkOnline();
    return parsed;
  } catch (err) {
    const reason =
      typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'offline'
        : 'network-error';
    const cached = await readCachedJson<T>(cleanPath);
    if (cached) {
      reportOfflineCacheHit(cached.fetchedAt || cached.dataUpdatedAt, reason);
      return cached.data;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('请求超时，请检查网络后重试');
    }
    throw err instanceof Error ? err : new Error('数据加载失败');
  } finally {
    clearTimeout(timer);
  }
}

export const SUPPORTED_SCHEMA_VERSION = 1;
export const SCHEMA_INCOMPATIBLE_EVENT = 'polaris:schema-incompatible';

function isSemverGreater(a: string, b: string): boolean {
  const parse = (v: string) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split(/[+-]/)[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    if ((pa[i] || 0) > (pb[i] || 0)) return true;
    if ((pa[i] || 0) < (pb[i] || 0)) return false;
  }
  return false;
}

/**
 * 容错契约校验：
 * - 缺 schemaVersion（历史文件）视为兼容 1，未知字段自动忽略；
 * - 若 schemaVersion > SUPPORTED_SCHEMA_VERSION 或 minAppVersion > 当前客户端版本，
 *   派发非阻塞更新提示事件（polaris:schema-incompatible），绝不白屏崩溃。
 */
export function checkContractCompatibility(data: unknown, label: string): void {
  if (!data || typeof data !== 'object' || typeof window === 'undefined') return;
  const obj = data as { schemaVersion?: unknown; minAppVersion?: unknown };
  const remoteSchema =
    typeof obj.schemaVersion === 'number' && Number.isFinite(obj.schemaVersion)
      ? obj.schemaVersion
      : SUPPORTED_SCHEMA_VERSION;
  const minAppVersion = typeof obj.minAppVersion === 'string' ? obj.minAppVersion.trim() : '';
  const currentAppVersion =
    document.body?.getAttribute('data-app-version') || DEFAULT_SITE_CONFIG.appVersion;

  if (remoteSchema > SUPPORTED_SCHEMA_VERSION) {
    window.dispatchEvent(
      new CustomEvent(SCHEMA_INCOMPATIBLE_EVENT, {
        detail: {
          label,
          reason: `数据契约已升级至 v${remoteSchema}，建议更新 Polaris 客户端以完整支持。`
        }
      })
    );
    return;
  }

  if (minAppVersion && isSemverGreater(minAppVersion, currentAppVersion)) {
    window.dispatchEvent(
      new CustomEvent(SCHEMA_INCOMPATIBLE_EVENT, {
        detail: {
          label,
          reason: `当前数据建议搭配 Polaris v${minAppVersion} 或更高版本使用。`
        }
      })
    );
  }
}

function assertCompatibleList(
  data: unknown,
  label: string
): asserts data is {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version?: number;
  updatedAt: string;
  items: unknown[];
  archives?: unknown;
} {
  if (!data || typeof data !== 'object') {
    throw new Error(`${label} 数据格式无效`);
  }
  checkContractCompatibility(data, label);
  const obj = data as { version?: unknown; items?: unknown };
  if (!Array.isArray(obj.items)) {
    throw new Error(`${label} 数据格式不符合契约`);
  }
  if (
    obj.version !== undefined &&
    obj.version !== 1 &&
    obj.version !== 2 &&
    obj.version !== 3
  ) {
    // 非阻塞容错：保留 items 数组继续渲染，同时派发更新提示
    checkContractCompatibility(
      { schemaVersion: SUPPORTED_SCHEMA_VERSION + 1 },
      label
    );
  }
}

export async function fetchSiteConfig(): Promise<SiteConfig> {
  try {
    const raw = await fetchJsonWithTimeout<Partial<SiteConfig>>('config/site.json');
    if (!raw || typeof raw !== 'object') return DEFAULT_SITE_CONFIG;
    checkContractCompatibility(raw, '站点配置');
    return {
      ...DEFAULT_SITE_CONFIG,
      ...raw,
      mirrors:
        Array.isArray(raw.mirrors) && raw.mirrors.length > 0
          ? raw.mirrors
          : DEFAULT_SITE_CONFIG.mirrors
    };
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

function normalizeCanonicalId(rawId: unknown, kind: 'ios' | 'android' | 'docker'): string {
  const s = String(rawId ?? '').trim();
  if (!s) return '';
  if (s.includes(':')) return s;
  return `${kind}:${s}`;
}

function inferChannelAction(
  kind: Channel['kind'],
  url: string,
  rawAction: unknown
): Channel['action'] {
  if (rawAction === 'ipa' || rawAction === 'apk' || rawAction === 'repo' || rawAction === 'page') {
    return rawAction;
  }
  if (kind === 'post') return 'page';
  if (kind === 'altsource') return 'repo';
  if (/\.ipa($|\?)/i.test(url)) return 'ipa';
  if (/\.apk($|\?)/i.test(url)) return 'apk';
  return 'page';
}

function normalizeChannel(raw: Record<string, unknown>): Channel {
  const kind: Channel['kind'] =
    raw.kind === 'official' || raw.kind === 'altsource' || raw.kind === 'post'
      ? raw.kind
      : 'official';
  const url = typeof raw.url === 'string' ? raw.url : '';
  const status: Channel['status'] =
    raw.status === 'ok' || raw.status === 'broken' || raw.status === 'unknown' ? raw.status : 'ok';

  return {
    kind,
    action: inferChannelAction(kind, url, raw.action),
    label: typeof raw.label === 'string' && raw.label ? raw.label : '发布渠道',
    url,
    releaseUrl: typeof raw.releaseUrl === 'string' ? raw.releaseUrl : undefined,
    version: typeof raw.version === 'string' ? raw.version : undefined,
    releasedAt: typeof raw.releasedAt === 'string' ? raw.releasedAt : undefined,
    sizeBytes: typeof raw.sizeBytes === 'number' ? raw.sizeBytes : undefined,
    sha256: typeof raw.sha256 === 'string' ? raw.sha256 : undefined,
    lastCheckedAt:
      typeof raw.lastCheckedAt === 'string' ? raw.lastCheckedAt : new Date().toISOString(),
    status
  };
}

export function deriveGitHubRepoUrl(rawUrl?: string): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl) return undefined;
  const ghMatch = rawUrl.match(
    /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$)/i
  );
  if (!ghMatch) return undefined;
  return `https://github.com/${ghMatch[1]}/${ghMatch[2].replace(/\.git$/i, '')}`;
}

export function deriveGitHubOwner(rawUrl?: string): string | undefined {
  const repoUrl = deriveGitHubRepoUrl(rawUrl);
  if (!repoUrl) return undefined;
  const match = repoUrl.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\//i);
  return match?.[1];
}

type NotesScope = 'ios' | 'android' | 'docker';
const releaseNotesCache: Partial<Record<NotesScope, Record<string, string>>> = {};
const releaseNotesInflight: Partial<Record<NotesScope, Promise<Record<string, string>>>> = {};

function clearReleaseNotesCache(scope: NotesScope): void {
  delete releaseNotesCache[scope];
  delete releaseNotesInflight[scope];
}

export type ReleaseNotesFetchResult =
  | { status: 'success'; text: string }
  | { status: 'empty' }
  | { status: 'error'; message: string };

const NOTES_FETCH_TIMEOUT_MS = 5000;

export async function fetchReleaseNotesWithStatus(
  scope: NotesScope,
  canonicalId: string
): Promise<ReleaseNotesFetchResult> {
  if (!canonicalId) return { status: 'empty' };
  const lookupNote = (dict: Record<string, string>): string | undefined =>
    dict[canonicalId] || dict[canonicalId.replace(/^(ios|android|docker):/, '')];

  const cached = releaseNotesCache[scope];
  if (cached) {
    const hit = lookupNote(cached);
    return hit ? { status: 'success', text: hit } : { status: 'empty' };
  }

  let pending = releaseNotesInflight[scope];
  if (!pending) {
    pending = fetchJsonWithTimeout<{ notes?: Record<string, unknown> }>(
      `apps/${scope}-notes.json`,
      { timeoutMs: NOTES_FETCH_TIMEOUT_MS }
    )
      .then((res) => {
        const dict: Record<string, string> = {};
        if (res?.notes && typeof res.notes === 'object') {
          for (const [k, v] of Object.entries(res.notes)) {
            if (typeof v === 'string' && v.trim()) dict[k] = v.trim();
          }
        }
        releaseNotesCache[scope] = dict;
        return dict;
      })
      .finally(() => {
        delete releaseNotesInflight[scope];
      });
    releaseNotesInflight[scope] = pending;
  }

  try {
    const resolved = await pending;
    const hit = lookupNote(resolved);
    return hit ? { status: 'success', text: hit } : { status: 'empty' };
  } catch (err) {
    const msg =
      err instanceof Error && /超时/.test(err.message)
        ? '更新说明加载超时，请重试'
        : '更新说明加载失败';
    return { status: 'error', message: msg };
  }
}

export async function fetchReleaseNotesForItem(
  scope: NotesScope,
  canonicalId: string
): Promise<string | undefined> {
  const res = await fetchReleaseNotesWithStatus(scope, canonicalId);
  return res.status === 'success' ? res.text : undefined;
}

async function fetchPlatformApps(
  platform: 'ios' | 'android',
  bypassCache = false
): Promise<AppsResponse> {
  if (bypassCache) clearReleaseNotesCache(platform);
  const indexPath = platform === 'android' ? 'apps/android-index.json' : 'apps/ios-index.json';
  const fallbackPath = platform === 'android' ? 'apps/android.json' : 'apps/ios.json';
  const label = platform === 'android' ? '安卓应用' : 'iOS 应用';
  let raw: unknown;
  try {
    raw = await fetchJsonWithTimeout<unknown>(indexPath, { bypassCache });
  } catch {
    raw = await fetchJsonWithTimeout<unknown>(fallbackPath, { bypassCache });
  }
  assertCompatibleList(raw, label);

  const items: AppEntry[] = raw.items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const name = String(item.name ?? '');
      const summary = String(item.summary ?? '');
      const channels = Array.isArray(item.channels)
        ? item.channels
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map(normalizeChannel)
        : [];
      const primary = channels[0];
      // Do not auto-mark LCSign as official until station master confirms
      const isLcsign = /lcsign/i.test(name);
      const isOfficial =
        typeof item.isOfficial === 'boolean'
          ? item.isOfficial
          : !isLcsign && primary?.kind === 'official';

      const repoUrl =
        (typeof item.repoUrl === 'string' ? sanitizeHttpsUrl(item.repoUrl) : undefined) ||
        channels
          .map((c) => deriveGitHubRepoUrl(c.releaseUrl || c.url))
          .find((u): u is string => Boolean(u));
      const author =
        (typeof item.author === 'string' && item.author.trim()) ||
        deriveGitHubOwner(repoUrl) ||
        undefined;
      const releaseNotes =
        typeof item.releaseNotes === 'string' && item.releaseNotes.trim()
          ? item.releaseNotes.trim()
          : typeof item.versionDescription === 'string' && item.versionDescription.trim()
            ? item.versionDescription.trim()
            : undefined;

      return {
        canonicalId: normalizeCanonicalId(item.canonicalId, platform),
        platform,
        name,
        author,
        repoUrl,
        bundleId: typeof item.bundleId === 'string' ? item.bundleId : undefined,
        iconUrl: sanitizeHttpsUrl(typeof item.iconUrl === 'string' ? item.iconUrl : undefined),
        summary,
        releaseNotes,
        hasReleaseNotes:
          typeof item.hasReleaseNotes === 'boolean'
            ? item.hasReleaseNotes
            : Boolean(releaseNotes),
        category: classifyAppCategory(name, summary, item.category),
        featured: Boolean(item.featured),
        isOfficial,
        stars: typeof item.stars === 'number' ? item.stars : undefined,
        heatScore:
          typeof item.heatScore === 'number' && Number.isFinite(item.heatScore)
            ? item.heatScore
            : undefined,
        versionDate:
          (typeof item.versionDate === 'string' && item.versionDate) ||
          (typeof primary?.releasedAt === 'string' && primary.releasedAt) ||
          (typeof item.updatedAt === 'string' && item.updatedAt) ||
          undefined,
        updatedAt:
          (typeof item.updatedAt === 'string' && item.updatedAt) ||
          (typeof item.versionDate === 'string' && item.versionDate) ||
          primary?.releasedAt ||
          primary?.lastCheckedAt,
        latestVersion:
          (typeof item.latestVersion === 'string' && item.latestVersion) || primary?.version,
        minOsVersion:
          typeof item.minOsVersion === 'string'
            ? item.minOsVersion
            : typeof item.minIosVersion === 'string'
              ? item.minIosVersion
              : undefined,
        requiresComputer:
          typeof item.requiresComputer === 'boolean' ? item.requiresComputer : undefined,
        guideSlug:
          typeof item.guideSlug === 'string' && item.guideSlug
            ? item.guideSlug
            : typeof item.guideId === 'string' && item.guideId
              ? item.guideId
              : undefined,
        channels
      };
    });

  return {
    version: typeof raw.version === 'number' ? raw.version : 3,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    items
  };
}

export function fetchIosApps(bypassCache = false): Promise<AppsResponse> {
  return fetchPlatformApps('ios', bypassCache);
}

export function fetchAndroidApps(bypassCache = false): Promise<AppsResponse> {
  return fetchPlatformApps('android', bypassCache);
}

export function sortAppsByHeat(apps: AppEntry[]): AppEntry[] {
  return [...apps].sort((a, b) => {
    const aHeat = typeof a.heatScore === 'number' && a.heatScore > 0 ? a.heatScore : 0;
    const bHeat = typeof b.heatScore === 'number' && b.heatScore > 0 ? b.heatScore : 0;
    if (aHeat > 0 || bHeat > 0) {
      if (bHeat !== aHeat) return bHeat - aHeat;
    }
    const starDiff = (b.stars ?? 0) - (a.stars ?? 0);
    if (starDiff !== 0) return starDiff;
    const tA = a.versionDate || a.updatedAt || '';
    const tB = b.versionDate || b.updatedAt || '';
    return tB.localeCompare(tA);
  });
}

/** Dynamic ranking comparator reserving stars/updatedAt fields for Stage C live pipeline. */
export function sortAppsByTrending(apps: AppEntry[]): AppEntry[] {
  return [...apps].sort((a, b) => {
    const starDiff = (b.stars ?? 0) - (a.stars ?? 0);
    if (starDiff !== 0) return starDiff;
    const tA = a.versionDate || a.updatedAt || '';
    const tB = b.versionDate || b.updatedAt || '';
    return tB.localeCompare(tA);
  });
}

export function sortAppsByUpdatedAt(apps: AppEntry[]): AppEntry[] {
  return [...apps].sort((a, b) => {
    const tA = a.versionDate || a.updatedAt || '';
    const tB = b.versionDate || b.updatedAt || '';
    return tB.localeCompare(tA);
  });
}

/** Sort containers strictly by Docker Hub pulls descending; projects without pulls sink to bottom. */
export function sortDockerByPulls(projects: DockerProject[]): DockerProject[] {
  return [...projects].sort((a, b) => {
    const aHas = typeof a.dockerPulls === 'number' && a.dockerPulls > 0;
    const bHas = typeof b.dockerPulls === 'number' && b.dockerPulls > 0;
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (aHas && bHas) {
      const diff = (b.dockerPulls as number) - (a.dockerPulls as number);
      if (diff !== 0) return diff;
    }
    const starDiff = (b.githubStars ?? 0) - (a.githubStars ?? 0);
    if (starDiff !== 0) return starDiff;
    return a.name.localeCompare(b.name);
  });
}

export function deriveDockerHubUrl(dockerImage?: string): string | undefined {
  if (typeof dockerImage !== 'string') return undefined;
  let img = dockerImage.trim().split(':')[0].trim();
  if (!img) return undefined;
  if (/^lscr\.io\//i.test(img)) {
    img = img.replace(/^lscr\.io\//i, '');
  } else if (/^(?:ghcr\.io|quay\.io|gcr\.io|registry\.|mcr\.microsoft\.com)/i.test(img)) {
    return undefined;
  }
  const parts = img.split('/').filter(Boolean);
  if (parts.length === 1 && /^[a-z0-9_.-]+$/i.test(parts[0])) {
    return `https://hub.docker.com/_/${parts[0]}`;
  }
  if (parts.length === 2 && parts[0] === 'library' && /^[a-z0-9_.-]+$/i.test(parts[1])) {
    return `https://hub.docker.com/_/${parts[1]}`;
  }
  if (parts.length === 2 && /^[a-z0-9_.-]+$/i.test(parts[0]) && /^[a-z0-9_.-]+$/i.test(parts[1])) {
    return `https://hub.docker.com/r/${parts[0]}/${parts[1]}`;
  }
  return undefined;
}

export async function fetchEnhancements(bypassCache = false): Promise<EnhancementsResponse> {
  const raw = await fetchJsonWithTimeout<unknown>('apps/enhancements.json', { bypassCache });
  assertCompatibleList(raw, '功能增强');

  const items: EnhancementEntry[] = raw.items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const repoUrl = String(item.repoUrl ?? '');
      const ghOwnerMatch = repoUrl.match(/^https:\/\/github\.com\/([^/]+)\//i);
      const author =
        typeof item.author === 'string' && item.author.trim()
          ? item.author.trim()
          : ghOwnerMatch?.[1];
      return {
        canonicalId: String(item.canonicalId ?? ''),
        name: String(item.name ?? ''),
        author,
        kind: (item.kind === 'checkin' || item.kind === 'adblock' || item.kind === 'network'
          ? item.kind
          : 'network') as EnhancementKind,
        group: (item.group === 'net-aggregate' || item.group === 'script-repo'
          ? item.group
          : 'script-repo') as EnhancementGroup,
        summary: String(item.summary ?? ''),
        tools: Array.isArray(item.tools)
          ? (item.tools.filter(
              (t): t is 'Surge' | 'Loon' | 'Quantumult X' =>
                t === 'Surge' || t === 'Loon' || t === 'Quantumult X'
            ) as EnhancementEntry['tools'])
          : (['Surge', 'Loon', 'Quantumult X'] as EnhancementEntry['tools']),
        moduleUrl: String(item.moduleUrl ?? ''),
        repoUrl,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString()
      };
    })
    .filter((e) => Boolean(e.canonicalId && e.name) && e.group !== 'net-aggregate');

  return {
    version: typeof raw.version === 'number' ? raw.version : 3,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    items
  };
}

const VALID_USE_CASES = new Set<UseCaseId>([
  'media',
  'proxy',
  'ai',
  'storage',
  'smarthome',
  'ops'
]);

function mapLegacySceneToUseCase(raw: unknown): UseCaseId {
  if (typeof raw === 'string' && VALID_USE_CASES.has(raw as UseCaseId)) {
    return raw as UseCaseId;
  }
  if (raw === 'selfhost') return 'ops';
  return 'ops';
}

function buildDefaultDockerAiPrompt(name: string, summary: string, repoUrl?: string): string {
  const repoHint = repoUrl ? `（参考主页：${repoUrl}）` : '';
  return `请帮我用 Docker Compose 部署 ${name}${repoHint}，用途：${summary}。开始前先向我确认服务器系统、配置目录和挂载路径；优先用官方镜像、媒体目录只读挂载，并提醒管理后台不要直接裸奔公网。`;
}

function normalizeDockerProject(raw: Record<string, unknown>): DockerProject {
  const id = String(raw.id ?? '');
  const canonicalId = normalizeCanonicalId(raw.canonicalId || id, 'docker');
  const name = String(raw.name ?? '');
  const summary = String(raw.summary ?? '');
  const repoUrl =
    typeof raw.githubRepo === 'string' && raw.githubRepo
      ? raw.githubRepo
      : typeof raw.repoUrl === 'string' && raw.repoUrl
        ? raw.repoUrl
        : undefined;

  let useCases: UseCaseId[] = [];
  if (Array.isArray(raw.useCases) && raw.useCases.length > 0) {
    useCases = raw.useCases
      .filter((u): u is string => typeof u === 'string')
      .map(mapLegacySceneToUseCase);
  } else {
    useCases = [mapLegacySceneToUseCase(raw.category ?? raw.scene)];
  }
  useCases = Array.from(new Set(useCases));

  const guideSlugs: string[] = [];
  if (Array.isArray(raw.guideSlugs)) {
    for (const s of raw.guideSlugs) {
      if (typeof s === 'string' && s) guideSlugs.push(s);
    }
  } else if (typeof raw.guideSlug === 'string' && raw.guideSlug) {
    guideSlugs.push(raw.guideSlug);
  } else if (typeof raw.guideId === 'string' && raw.guideId) {
    guideSlugs.push(raw.guideId);
  }

  const rawDiff = raw.difficulty;
  const difficulty: 1 | 2 | 3 = rawDiff === 1 || rawDiff === 2 || rawDiff === 3 ? rawDiff : 2;

  const author =
    (typeof raw.author === 'string' && raw.author.trim()) ||
    deriveGitHubOwner(repoUrl) ||
    undefined;
  const releaseNotes =
    typeof raw.releaseNotes === 'string' && raw.releaseNotes.trim()
      ? raw.releaseNotes.trim()
      : undefined;
  const releasePublishedAt =
    typeof raw.releasePublishedAt === 'string' && raw.releasePublishedAt.trim()
      ? raw.releasePublishedAt.trim()
      : undefined;

  return {
    canonicalId,
    id,
    name,
    author,
    summary,
    useCases,
    difficulty,
    featured: Boolean(raw.featured),
    githubRepo: repoUrl,
    repoUrl,
    githubStars: typeof raw.githubStars === 'number' ? raw.githubStars : undefined,
    dockerImage: typeof raw.dockerImage === 'string' ? raw.dockerImage : undefined,
    dockerHubUrl:
      (typeof raw.dockerHubUrl === 'string' ? sanitizeHttpsUrl(raw.dockerHubUrl) : undefined) ||
      deriveDockerHubUrl(typeof raw.dockerImage === 'string' ? raw.dockerImage : undefined),
    dockerPulls:
      typeof raw.dockerPulls === 'number' && raw.dockerPulls > 0 ? raw.dockerPulls : undefined,
    imageSizeBytes:
      typeof raw.imageSizeBytes === 'number' && raw.imageSizeBytes > 0
        ? raw.imageSizeBytes
        : undefined,
    isOfficialImage:
      typeof raw.isOfficialImage === 'boolean' ? raw.isOfficialImage : undefined,
    latestVersion: typeof raw.latestVersion === 'string' ? raw.latestVersion : undefined,
    releaseNotes,
    hasReleaseNotes:
      typeof raw.hasReleaseNotes === 'boolean'
        ? raw.hasReleaseNotes
        : Boolean(releaseNotes),
    releasePublishedAt,
    hardware: typeof raw.hardware === 'string' && raw.hardware ? raw.hardware : undefined,
    compose: typeof raw.compose === 'string' && raw.compose ? raw.compose : undefined,
    aiPrompt:
      typeof raw.aiPrompt === 'string' && raw.aiPrompt.trim()
        ? raw.aiPrompt
        : buildDefaultDockerAiPrompt(name, summary, repoUrl),
    pitfalls: Array.isArray(raw.pitfalls)
      ? raw.pitfalls.filter((p): p is string => typeof p === 'string')
      : undefined,
    guideSlugs: guideSlugs.length > 0 ? guideSlugs : undefined,
    updatedAt:
      releasePublishedAt ||
      (typeof raw.updatedAt === 'string' && raw.updatedAt) ||
      undefined
  };
}

export async function fetchDockerProjects(bypassCache = false): Promise<DockerProjectsResponse> {
  if (bypassCache) clearReleaseNotesCache('docker');
  let raw: unknown;
  try {
    raw = await fetchJsonWithTimeout<unknown>('apps/docker-index.json', { bypassCache });
  } catch {
    try {
      raw = await fetchJsonWithTimeout<unknown>('apps/docker.json', { bypassCache });
    } catch {
      raw = await fetchJsonWithTimeout<unknown>('projects/docker.json', { bypassCache });
    }
  }
  assertCompatibleList(raw, '私服容器');

  return {
    version: typeof raw.version === 'number' ? raw.version : 3,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    items: raw.items
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeDockerProject)
  };
}

export async function fetchSelfhostRoadmap(
  bypassCache = false
): Promise<SelfhostRoadmapResponse | null> {
  try {
    const raw = await fetchJsonWithTimeout<Partial<SelfhostRoadmapResponse>>(
      'selfhost/roadmap.json',
      { bypassCache }
    );
    if (!raw || !Array.isArray(raw.steps)) return null;
    return {
      version: typeof raw.version === 'number' ? raw.version : 1,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      title: typeof raw.title === 'string' ? raw.title : '私服入门路线',
      subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
      steps: raw.steps
    };
  } catch {
    return null;
  }
}
