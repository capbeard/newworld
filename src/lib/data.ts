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
  FeedArchiveResponse,
  FeedCategory,
  FeedExtraSourceResponse,
  FeedItem,
  FeedLatestResponse,
  FeedSource,
  FeedSourceCatalogItem,
  FeedSourcesResponse,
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
import { sanitizeAvatarSrc, sanitizeHttpsUrl } from './url';
import { APP_VERSION } from './version';

const DEFAULT_SITE_CONFIG: SiteConfig = {
  version: 3,
  brandLeft: 'Polaris',
  brandRight: '',
  slogan: '跟着北极星，找好应用',
  curatorName: 'capbeard',
  appVersion: APP_VERSION,
  repoUrl: 'https://github.com/capbeard/newworld',
  telegramChannelUrl: '',
  telegramFeedbackUrl: '',
  telegramGroupUrl: '',
  telegramNote: '待站长确认',
  telegramBotUsername: '',
  telegramBotNote: '',
  mirrors: [
    { id: 'ghfast', name: 'GHFast 镜像', prefix: 'https://ghfast.top/' },
    { id: 'ghproxy', name: 'GHProxy 镜像', prefix: 'https://gh-proxy.com/' },
    { id: 'bgithub', name: 'GitHub 镜像站', prefix: 'https://ghproxy.net/' }
  ],
  onboardingRecs: {
    iosCert: [
      {
        id: 'cert-personal',
        title: '个人签名证书（稳定省心）',
        badge: '站长推荐 · 渠道待站长确认',
        priceHint: '市场参考约 ¥30–80/年',
        riskNote: '风险提示：低价超售易掉签，切勿轻信永久不掉签宣传，购买前核实售后质保期。',
        summary: '无需电脑 7 天续签，支持推送与多开常见需求，适合长期主力使用。',
        guideSlug: 'ios-signing-methods'
      },
      {
        id: 'cert-freesign',
        title: '免费自签（SideStore / AltStore）',
        badge: '开源免费',
        priceHint: '¥0',
        riskNote: '风险提示：免费 Apple ID 每 7 天需续签一次，且同时最多激活 3 个侧载应用。',
        summary: '用自己的 Apple ID 搭配电脑引导一次即可脱离数据线续签，适合轻量尝鲜。',
        guideSlug: 'ios-sideload-first-steps'
      }
    ],
    selfhostServer: [
      {
        id: 'srv-idle',
        title: '闲置电脑 / 笔记本改飞牛 NAS',
        badge: '站长推荐',
        priceHint: '¥0 硬件成本（仅电费）',
        riskNote: '风险提示：老旧设备建议拆电池直接通电，重要数据做好硬盘备份。',
        summary: '利用吃灰旧主机装飞牛 fnOS，硬件性能充裕且一次投入长期免费跑容器。',
        guideSlug: 'idle-device-server'
      },
      {
        id: 'srv-nas',
        title: '入门成品 NAS 设备',
        badge: '省心之选',
        priceHint: '参考约 ¥1000–2500（不含硬盘）',
        riskNote: '风险提示：需额外预留硬盘预算，开放外网访问前务必做好隧道或反代隔离。',
        summary: '静音低功耗、开箱自带系统与多盘位保障，适合全家长期照片与影音存储。',
        guideSlug: 'fnos-emby-home-theater'
      },
      {
        id: 'srv-vps',
        title: '云服务器 VPS',
        badge: '站长推荐 · 渠道待站长确认',
        priceHint: '参考约 ¥30–80/月',
        riskNote: '风险提示：留意月流量上限与续费涨价，切勿将管理后台端口直接裸奔公网。',
        summary: '拥有公网固定 IP，适合跑代理转发、Webhook 与随时可销毁实验的小服务。',
        guideSlug: 'vps-beginner'
      }
    ]
  },
  curatedServices: [
    {
      id: 'svc-proxy-ios',
      placement: 'enhancements',
      category: 'proxy',
      name: '网络代理节点与配置参考',
      badge: '站长推荐 · 渠道待站长确认',
      priceHint: '市场参考约 ¥15–35/月',
      riskNote: '风险提示：按月按需选择，切勿一次购买多年超低价套餐，避免跑路或节点不稳定。',
      summary: '配合 Surge / Loon / Quantumult X / mihomo 使用，支持分流国内外流量与稳定访问 GitHub。',
      guideSlug: 'vps-beginner',
      url: ''
    },
    {
      id: 'svc-ai-relay',
      placement: 'selfhost',
      category: 'ai',
      name: 'AI API 中转站接入参考',
      badge: '站长推荐 · 渠道待站长确认',
      priceHint: '按量计费（参考约 ¥10–50 起充）',
      riskNote: '风险提示：中转服务属于第三方转发，切勿传入个人隐私或敏感密钥，建议小额按需充值。',
      summary: '给 Open WebUI 或自建 AI 容器提供免折腾海外支付的 OpenAI 兼容接口。',
      guideSlug: 'ai-connect-server',
      url: ''
    }
  ],
  presetSources: [
    {
      id: 'preset-capbeard-lcsign',
      name: 'capbeard 开源软件源（lcsign.json）',
      url: 'https://raw.githubusercontent.com/capbeard/ipa-source/main/lcsign.json',
      platform: 'ios',
      summary: '公开 GitHub 仓库维护的常用开源 iOS 应用直链源（29 款）'
    },
    {
      id: 'preset-altgallery',
      name: 'AltGallery 开源合集',
      url: 'https://raw.githubusercontent.com/bebound/AltGallery/master/all-apps.json',
      platform: 'ios',
      summary: '社区公开维护的 AltSource 开源应用聚合源'
    }
  ],
  aboutText:
    'Polaris 专注于优质第三方开源应用的发现、收藏与版本追踪，同时在「设置 -> 进阶」中保留自建私服容器索引。',
  termsSummary:
    '本站仅提供公开开源项目索引、资讯摘要与外链跳转，不托管安装包或影视资源本体。',
  privacySummary:
    '本站为纯静态前端架构，你的收藏、软件源与偏好仅保存在当前浏览器的 localStorage 中。',
  analytics: { cfBeaconToken: '' }
};

function cleanPlainText(input: unknown): string {
  if (typeof input !== 'string') return '';
  let text = input;
  for (let pass = 0; pass < 2; pass += 1) {
    text = text
      .replace(/&#(\d+);/g, (_, dec: string) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : ' ';
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : ' ';
      })
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&(?:nbsp|thinsp|ensp|emsp);/gi, ' ');
  }
  return text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|section|article)>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/<[a-zA-Z!/][^>]*$/g, '')
    .replace(/&#[xX]?[0-9a-fA-F]*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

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
export const SCHEMA_INCOMPATIBLE_EVENT = 'nw:schema-incompatible';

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
 *   派发非阻塞更新提示事件（nw:schema-incompatible），绝不白屏崩溃。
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

function mapLegacyFeedCategory(rawCat: unknown): FeedCategory {
  if (rawCat === 'news' || rawCat === 'app' || rawCat === 'docker') return rawCat;
  if (rawCat === 'sideload') return 'app';
  if (rawCat === 'selfhost' || rawCat === 'proxy') return 'docker';
  return 'news';
}

function normalizeCanonicalId(rawId: unknown, kind: 'ios' | 'android' | 'docker'): string {
  const s = String(rawId ?? '').trim();
  if (!s) return '';
  if (s.includes(':')) return s;
  return `${kind}:${s}`;
}

function normalizeFeedItem(raw: Record<string, unknown>): FeedItem {
  let category = mapLegacyFeedCategory(raw.category);

  let sources: FeedSource[] = [];
  if (Array.isArray(raw.sources) && raw.sources.length > 0) {
    sources = raw.sources
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => ({
        id: typeof s.id === 'string' ? s.id : undefined,
        name: typeof s.name === 'string' && s.name ? s.name : '外部来源',
        url: typeof s.url === 'string' && s.url.trim() ? s.url.trim() : undefined
      }))
      .filter((s) => Boolean(s.name));
  } else if (typeof raw.sourceName === 'string' || typeof raw.sourceUrl === 'string') {
    sources = [
      {
        name: typeof raw.sourceName === 'string' && raw.sourceName ? raw.sourceName : '外部来源',
        url:
          typeof raw.sourceUrl === 'string' && raw.sourceUrl.trim()
            ? raw.sourceUrl.trim()
            : undefined
      }
    ].filter((s) => Boolean(s.name));
  }

  const rawAppId = typeof raw.appId === 'string' && raw.appId ? raw.appId : undefined;
  const rawTargetId = typeof raw.targetId === 'string' && raw.targetId ? raw.targetId : undefined;
  const targetId =
    rawTargetId ||
    (rawAppId ? normalizeCanonicalId(rawAppId, 'ios') : undefined);

  const sourceType =
    raw.sourceType === 'telegram' ||
    raw.sourceType === 'rss' ||
    raw.sourceType === 'hn' ||
    raw.sourceType === 'ph' ||
    raw.sourceType === 'release' ||
    raw.sourceType === 'dockerhub' ||
    raw.sourceType === 'hotrank'
      ? raw.sourceType
      : undefined;

  if (
    sourceType === 'telegram' ||
    sourceType === 'rss' ||
    sourceType === 'hn' ||
    sourceType === 'ph' ||
    sourceType === 'hotrank'
  ) {
    category = 'news';
  } else if (targetId?.startsWith('docker:') || sourceType === 'dockerhub') {
    category = 'docker';
  } else if (targetId?.startsWith('ios:') || targetId?.startsWith('android:')) {
    category = 'app';
  }

  const platform =
    category === 'app'
      ? raw.platform === 'android' || targetId?.startsWith('android:')
        ? 'android'
        : 'ios'
      : undefined;

  const resolvedAvatar = sanitizeAvatarSrc(
    typeof raw.sourceAvatar === 'string' && raw.sourceAvatar
      ? raw.sourceAvatar
      : typeof raw.channelAvatar === 'string'
        ? raw.channelAvatar
        : undefined
  );

  return {
    id: String(raw.id ?? ''),
    category,
    platform,
    title: cleanPlainText(raw.title),
    updateSummary:
      typeof raw.updateSummary === 'string' && cleanPlainText(raw.updateSummary)
        ? cleanPlainText(raw.updateSummary)
        : undefined,
    summary: cleanPlainText(raw.summary),
    detail: typeof raw.detail === 'string' ? cleanPlainText(raw.detail) : undefined,
    keyPoints: Array.isArray(raw.keyPoints)
      ? raw.keyPoints
          .filter((k): k is string => typeof k === 'string')
          .map((k) => cleanPlainText(k))
          .filter(Boolean)
      : undefined,
    background: typeof raw.background === 'string' ? cleanPlainText(raw.background) : undefined,
    sources,
    sourceId:
      typeof raw.sourceId === 'string' && raw.sourceId.trim()
        ? raw.sourceId.trim()
        : sources[0]?.id,
    rank: typeof raw.rank === 'number' && raw.rank > 0 ? raw.rank : undefined,
    views: typeof raw.views === 'number' && raw.views > 0 ? raw.views : undefined,
    sourceAvatar: resolvedAvatar,
    channelAvatar: resolvedAvatar,
    sourceType,
    heatLabel:
      typeof raw.heatLabel === 'string' && cleanPlainText(raw.heatLabel)
        ? cleanPlainText(raw.heatLabel)
        : undefined,
    stars: typeof raw.stars === 'number' ? raw.stars : undefined,
    pulls: typeof raw.pulls === 'number' ? raw.pulls : undefined,
    popularityScore: typeof raw.popularityScore === 'number' ? raw.popularityScore : undefined,
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : new Date().toISOString(),
    imageUrl: sanitizeHttpsUrl(typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined),
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === 'string')
      : undefined,
    targetId,
    guideSlug:
      typeof raw.guideSlug === 'string' && raw.guideSlug
        ? raw.guideSlug
        : typeof raw.guideId === 'string' && raw.guideId
          ? raw.guideId
          : undefined,
    appId: rawAppId ? normalizeCanonicalId(rawAppId, 'ios') : undefined
  };
}

export async function fetchFeedLatest(bypassCache = false): Promise<FeedLatestResponse> {
  const raw = await fetchJsonWithTimeout<unknown>('feed/latest.json', { bypassCache });
  assertCompatibleList(raw, '信息流');
  const items = raw.items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map(normalizeFeedItem);

  return {
    version: typeof raw.version === 'number' ? raw.version : 3,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    archives: Array.isArray(raw.archives)
      ? raw.archives.filter((m): m is string => typeof m === 'string')
      : [],
    items
  };
}

export async function fetchFeedArchive(month: string): Promise<FeedArchiveResponse> {
  const safeMonth = month.replace(/[^0-9-]/g, '');
  const raw = await fetchJsonWithTimeout<unknown>(`feed/archive/${safeMonth}.json`);
  assertCompatibleList(raw, `归档 ${safeMonth}`);
  return {
    version: typeof raw.version === 'number' ? raw.version : 3,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    month: safeMonth,
    items: raw.items
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeFeedItem)
  };
}

export async function fetchFeedSources(bypassCache = false): Promise<FeedSourcesResponse> {
  const raw = await fetchJsonWithTimeout<unknown>('feed/sources.json', { bypassCache });
  assertCompatibleList(raw, '信息流来源目录');
  const items: FeedSourceCatalogItem[] = raw.items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx): FeedSourceCatalogItem => ({
      id: String(item.id ?? ''),
      name: String(item.name ?? ''),
      shortName: String(item.shortName ?? item.name ?? ''),
      avatarUrl: sanitizeAvatarSrc(typeof item.avatarUrl === 'string' ? item.avatarUrl : undefined) || '',
      group: item.group === 'optional' ? 'optional' : 'default',
      kind:
        item.kind === 'telegram' || item.kind === 'hotrank' || item.kind === 'rss'
          ? item.kind
          : 'rss',
      summary: String(item.summary ?? ''),
      order: typeof item.order === 'number' ? item.order : idx + 1,
      itemCount: typeof item.itemCount === 'number' ? item.itemCount : 0,
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
      dataUrl: typeof item.dataUrl === 'string' && item.dataUrl ? item.dataUrl : undefined
    }))
    .filter((s) => Boolean(s.id && s.name))
    .sort((a, b) => a.order - b.order);

  return {
    version: typeof raw.version === 'number' ? raw.version : 3,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    items
  };
}

export async function fetchExtraFeedSource(
  sourceId: string,
  bypassCache = false
): Promise<FeedExtraSourceResponse> {
  const safeId = sourceId.trim();
  if (!/^[a-z0-9-]+$/i.test(safeId)) {
    throw new Error('无效的来源标识');
  }
  const raw = await fetchJsonWithTimeout<unknown>(`feed/extra/${safeId}.json`, { bypassCache });
  assertCompatibleList(raw, `来源 ${safeId}`);
  return {
    version: typeof raw.version === 'number' ? raw.version : 3,
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    sourceId: safeId,
    items: raw.items
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeFeedItem)
  };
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

export async function fetchReleaseNotesForItem(
  scope: NotesScope,
  canonicalId: string
): Promise<string | undefined> {
  if (!canonicalId) return undefined;
  const lookupNote = (dict: Record<string, string>): string | undefined =>
    dict[canonicalId] || dict[canonicalId.replace(/^(ios|android|docker):/, '')];

  const cached = releaseNotesCache[scope];
  if (cached) return lookupNote(cached);

  let pending = releaseNotesInflight[scope];
  if (!pending) {
    pending = fetchJsonWithTimeout<{ notes?: Record<string, unknown> }>(`apps/${scope}-notes.json`)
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
      .catch(() => ({}))
      .finally(() => {
        delete releaseNotesInflight[scope];
      });
    releaseNotesInflight[scope] = pending;
  }
  const resolved = await pending;
  return lookupNote(resolved);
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
        featured: platform === 'ios' ? Boolean(item.featured) : false,
        isOfficial,
        stars: typeof item.stars === 'number' ? item.stars : undefined,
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
