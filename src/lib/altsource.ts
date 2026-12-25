import { CapacitorHttp } from '@capacitor/core';
import type { AppEntry, Channel, CustomSourceKind } from '@/types/contract';
import { classifyAppCategory } from './classify';
import { isNativeApp } from './native';
import {
  isGitHubAvatarUrl,
  isPolarisSelfApp,
  isSafeSourceUrl,
  sanitizeHttpsUrl,
  sanitizeSourceUrl
} from './url';

export interface DetectedSourceInfo {
  kind: CustomSourceKind;
  name: string;
  normalizedUrl: string;
  previewUrl?: string;
}

function cleanSourceNotes(raw: unknown, maxLen = 1200): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\uFE0F\u200D]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return undefined;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen).trim()}...` : cleaned;
}

function deriveRepoFromUrl(raw?: string): string | undefined {
  if (typeof raw !== 'string' || !raw) return undefined;
  const match = raw.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/|$)/i);
  if (!match) return undefined;
  return `https://github.com/${match[1].replace(/\.git$/i, '')}`;
}

/** Identify whether a custom source URL is a JSON repository (rejects Telegram channels). */
export function detectCustomSourceKind(rawUrl: string): DetectedSourceInfo | null {
  const trimmed = rawUrl.trim();
  if (!isSafeSourceUrl(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 't.me' || host === 'telegram.me' || host === 'telegram.dog') {
      return null;
    }

    if (/index-v[12]\.json$/i.test(parsed.pathname) || /\/fdroid\/repo/i.test(parsed.pathname)) {
      return {
        kind: 'fdroid',
        name: `${parsed.hostname} (F-Droid)`,
        normalizedUrl: trimmed
      };
    }

    return {
      kind: 'altsource',
      name: parsed.hostname,
      normalizedUrl: trimmed
    };
  } catch {
    return null;
  }
}

function normalizeTintColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(cleaned)) return undefined;
  return `#${cleaned.toLowerCase()}`;
}

export interface ParsedSourceResult {
  ok: true;
  sourceName: string;
  sourceIconUrl?: string;
  tintColor?: string;
  apps: AppEntry[];
}

export interface ParsedSourceError {
  ok: false;
  errorType: 'cors' | 'format' | 'empty';
  message: string;
}

function parseAltStoreApps(
  raw: Record<string, unknown>,
  sourceLabel: string,
  defaultPlatform: 'ios' | 'android' = 'ios'
): AppEntry[] {
  const list = Array.isArray(raw.apps) ? raw.apps : [];
  const rootPlatformRaw = typeof raw.platform === 'string' ? raw.platform.trim().toLowerCase() : '';
  const nowIso = new Date().toISOString();
  const parsed: AppEntry[] = [];

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) continue;

    const versions = Array.isArray(obj.versions)
      ? obj.versions.filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
      : [];
    const latestVerObj = versions[0];

    const downloadUrl =
      sanitizeSourceUrl(typeof obj.downloadURL === 'string' ? obj.downloadURL : undefined) ||
      sanitizeSourceUrl(typeof obj.downloadUrl === 'string' ? obj.downloadUrl : undefined) ||
      sanitizeSourceUrl(typeof obj.ipaURL === 'string' ? obj.ipaURL : undefined) ||
      sanitizeSourceUrl(typeof obj.apkURL === 'string' ? obj.apkURL : undefined) ||
      sanitizeSourceUrl(typeof obj.apkUrl === 'string' ? obj.apkUrl : undefined) ||
      sanitizeSourceUrl(typeof obj.url === 'string' ? obj.url : undefined) ||
      sanitizeSourceUrl(
        latestVerObj && typeof latestVerObj.downloadURL === 'string'
          ? latestVerObj.downloadURL
          : latestVerObj && typeof latestVerObj.downloadUrl === 'string'
            ? latestVerObj.downloadUrl
            : latestVerObj && typeof latestVerObj.apkURL === 'string'
              ? latestVerObj.apkURL
              : latestVerObj && typeof latestVerObj.apkUrl === 'string'
                ? latestVerObj.apkUrl
                : latestVerObj && typeof latestVerObj.url === 'string'
                  ? latestVerObj.url
                  : undefined
      );

    if (!downloadUrl) continue;

    const itemPlatformRaw = typeof obj.platform === 'string' ? obj.platform.trim().toLowerCase() : '';
    const itemTypeRaw = typeof obj.type === 'string' ? obj.type.trim().toLowerCase() : '';
    const isApkUrl = /\.apk(?:$|\?|#)/i.test(downloadUrl);
    const isIpaUrl = /\.ipa(?:$|\?|#)/i.test(downloadUrl);

    const detectedPlatform: 'ios' | 'android' =
      itemPlatformRaw === 'android' || itemTypeRaw === 'apk' || isApkUrl
        ? 'android'
        : itemPlatformRaw === 'ios' || itemTypeRaw === 'ipa' || isIpaUrl
          ? 'ios'
          : rootPlatformRaw === 'android'
            ? 'android'
            : rootPlatformRaw === 'ios'
              ? 'ios'
              : defaultPlatform;

    const bundleId =
      typeof obj.bundleIdentifier === 'string' && obj.bundleIdentifier.trim()
        ? obj.bundleIdentifier.trim()
        : typeof obj.packageName === 'string' && obj.packageName.trim()
          ? obj.packageName.trim()
          : undefined;

    const summary =
      (typeof obj.subtitle === 'string' && obj.subtitle.trim()) ||
      (typeof obj.localizedDescription === 'string' && obj.localizedDescription.trim()) ||
      (typeof obj.description === 'string' && obj.description.trim()) ||
      (typeof obj.versionDescription === 'string' && obj.versionDescription.trim()) ||
      '来自社区软件源的应用';

    const rawVer =
      (typeof obj.version === 'string' || typeof obj.version === 'number')
        ? String(obj.version).trim()
        : latestVerObj && (typeof latestVerObj.version === 'string' || typeof latestVerObj.version === 'number')
          ? String(latestVerObj.version).trim()
          : '';
    const version = rawVer || undefined;

    const releasedAt =
      (typeof obj.versionDate === 'string' && obj.versionDate.trim()) ||
      (latestVerObj && typeof latestVerObj.date === 'string' ? latestVerObj.date.trim() : undefined);

    const parseSize = (v: unknown): number | undefined => {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
      if (typeof v === 'string' && v.trim()) {
        const n = Number(v.trim());
        if (Number.isFinite(n) && n > 0) return n;
      }
      return undefined;
    };
    const sizeBytes = parseSize(obj.size) ?? (latestVerObj ? parseSize(latestVerObj.size) : undefined);

    const author =
      typeof obj.developerName === 'string' && obj.developerName.trim()
        ? obj.developerName.trim()
        : undefined;

    const releaseNotes = cleanSourceNotes(
      latestVerObj?.localizedDescription ?? latestVerObj?.description ?? obj.versionDescription
    );

    const repoUrl =
      deriveRepoFromUrl(downloadUrl) ||
      (typeof obj.sourceURL === 'string' ? deriveRepoFromUrl(obj.sourceURL) : undefined) ||
      (typeof obj.repoUrl === 'string' ? sanitizeHttpsUrl(obj.repoUrl) : undefined);

    const channel: Channel = {
      kind: 'altsource',
      action: isIpaUrl
        ? 'ipa'
        : isApkUrl || (detectedPlatform === 'android' && itemTypeRaw === 'apk')
          ? 'apk'
          : 'page',
      label: sourceLabel,
      url: downloadUrl,
      version,
      releasedAt,
      sizeBytes,
      lastCheckedAt: nowIso,
      status: 'ok'
    };

    const nameSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);

    const rawIconUrl = sanitizeSourceUrl(
      typeof obj.iconURL === 'string'
        ? obj.iconURL
        : typeof obj.iconUrl === 'string'
          ? obj.iconUrl
          : typeof obj.icon === 'string'
            ? obj.icon
            : typeof obj.icon_url === 'string'
              ? obj.icon_url
              : latestVerObj && typeof latestVerObj.iconURL === 'string'
                ? latestVerObj.iconURL
                : latestVerObj && typeof latestVerObj.icon === 'string'
                  ? latestVerObj.icon
                  : undefined
    );
    const canonicalId = bundleId
      ? `${detectedPlatform}:${bundleId}`
      : `${detectedPlatform}:custom:${sourceLabel}:${nameSlug || i}-${i}`;
    const resolvedIconUrl =
      detectedPlatform === 'ios' &&
      isPolarisSelfApp({ bundleId, canonicalId, name, author }) &&
      isGitHubAvatarUrl(rawIconUrl)
        ? '/icons/icon-192.png?v=22'
        : rawIconUrl;

    parsed.push({
      canonicalId,
      platform: detectedPlatform,
      name,
      author,
      repoUrl,
      bundleId,
      iconUrl: resolvedIconUrl,
      summary: summary.slice(0, 120),
      releaseNotes,
      category: classifyAppCategory(name, summary, obj.category),
      featured: false,
      isOfficial: false,
      updatedAt: releasedAt,
      latestVersion: version,
      channels: [channel]
    });
  }

  return parsed;
}

function parseNewWorldApps(
  raw: Record<string, unknown>,
  sourceLabel: string,
  defaultPlatform: 'ios' | 'android'
): AppEntry[] {
  const list = Array.isArray(raw.items) ? raw.items : [];
  const nowIso = new Date().toISOString();
  const parsed: AppEntry[] = [];

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) continue;
    const rawChannels = Array.isArray(obj.channels) ? obj.channels : [];
    const channels: Channel[] = [];
    for (const rc of rawChannels) {
      if (!rc || typeof rc !== 'object') continue;
      const c = rc as Record<string, unknown>;
      const url = sanitizeSourceUrl(typeof c.url === 'string' ? c.url : undefined);
      if (!url) continue;
      channels.push({
        kind: 'altsource',
        action: /\.ipa(?:$|\?|#)/i.test(url) ? 'ipa' : /\.apk(?:$|\?|#)/i.test(url) ? 'apk' : 'page',
        label: typeof c.label === 'string' && c.label ? c.label : sourceLabel,
        url,
        version:
          typeof c.version === 'string' || typeof c.version === 'number'
            ? String(c.version).trim()
            : undefined,
        releasedAt: typeof c.releasedAt === 'string' ? c.releasedAt : undefined,
        sizeBytes: typeof c.sizeBytes === 'number' ? c.sizeBytes : undefined,
        lastCheckedAt: typeof c.lastCheckedAt === 'string' ? c.lastCheckedAt : nowIso,
        status: 'ok'
      });
    }

    if (channels.length === 0) continue;

    const itemPlatformRaw = typeof obj.platform === 'string' ? obj.platform.trim().toLowerCase() : '';
    const itemTypeRaw = typeof obj.type === 'string' ? obj.type.trim().toLowerCase() : '';
    const platform: 'ios' | 'android' =
      itemPlatformRaw === 'android' ||
      itemTypeRaw === 'apk' ||
      channels[0]?.action === 'apk' ||
      /\.apk(?:$|\?|#)/i.test(channels[0]?.url || '')
        ? 'android'
        : itemPlatformRaw === 'ios' ||
            itemTypeRaw === 'ipa' ||
            channels[0]?.action === 'ipa' ||
            /\.ipa(?:$|\?|#)/i.test(channels[0]?.url || '')
          ? 'ios'
          : defaultPlatform;

    const summary =
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : '来自自定义订阅源的应用';

    const rawIconUrl = sanitizeSourceUrl(
      typeof obj.iconUrl === 'string'
        ? obj.iconUrl
        : typeof obj.iconURL === 'string'
          ? obj.iconURL
          : typeof obj.icon === 'string'
            ? obj.icon
            : typeof obj.icon_url === 'string'
              ? obj.icon_url
              : undefined
    );
    const canonicalId =
      typeof obj.canonicalId === 'string' && obj.canonicalId
        ? obj.canonicalId
        : `${platform}:custom:${sourceLabel}:${i}`;
    const author = typeof obj.author === 'string' && obj.author.trim() ? obj.author.trim() : undefined;
    const bundleId = typeof obj.bundleId === 'string' ? obj.bundleId : undefined;
    const resolvedIconUrl =
      isPolarisSelfApp({ bundleId, canonicalId, name, author }) && isGitHubAvatarUrl(rawIconUrl)
        ? '/icons/icon-192.png?v=22'
        : rawIconUrl;

    parsed.push({
      canonicalId,
      platform,
      name,
      author,
      repoUrl:
        (typeof obj.repoUrl === 'string' ? sanitizeHttpsUrl(obj.repoUrl) : undefined) ||
        deriveRepoFromUrl(channels[0]?.url),
      bundleId,
      iconUrl: resolvedIconUrl,
      summary,
      releaseNotes: cleanSourceNotes(obj.releaseNotes ?? obj.versionDescription),
      category: classifyAppCategory(name, summary, obj.category),
      featured: false,
      isOfficial: false,
      updatedAt: channels[0]?.releasedAt,
      latestVersion: channels[0]?.version,
      channels
    });
  }

  return parsed;
}

function resolveFDroidRepoBase(raw: Record<string, unknown>, sourceUrl: string): string {
  const repoObj = raw.repo && typeof raw.repo === 'object' ? (raw.repo as Record<string, unknown>) : null;
  const addr = repoObj && typeof repoObj.address === 'string' ? sanitizeSourceUrl(repoObj.address) : undefined;
  if (addr) return addr.replace(/\/+$/, '');
  return sourceUrl.replace(/\/[^/]*\.json(\?.*)?$/i, '').replace(/\/+$/, '');
}

function pickLocalizedText(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (!val || typeof val !== 'object') return '';
  const map = val as Record<string, unknown>;
  for (const k of ['zh-CN', 'zh_CN', 'zh', 'en-US', 'en']) {
    if (typeof map[k] === 'string' && (map[k] as string).trim()) {
      return (map[k] as string).trim();
    }
  }
  const first = Object.values(map).find((v) => typeof v === 'string' && v.trim());
  return typeof first === 'string' ? first.trim() : '';
}

function parseFDroidApps(
  raw: Record<string, unknown>,
  sourceLabel: string,
  sourceUrl: string
): AppEntry[] {
  const packagesRaw =
    raw.packages && typeof raw.packages === 'object' && !Array.isArray(raw.packages)
      ? (raw.packages as Record<string, unknown>)
      : null;
  if (!packagesRaw) return [];

  const repoBase = resolveFDroidRepoBase(raw, sourceUrl);
  const nowIso = new Date().toISOString();
  const parsed: AppEntry[] = [];

  // index-v1.json puts metadata inside raw.apps array
  const v1MetaMap = new Map<string, Record<string, unknown>>();
  if (Array.isArray(raw.apps)) {
    for (const item of raw.apps) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.packageName === 'string' && obj.packageName) {
        v1MetaMap.set(obj.packageName, obj);
      }
    }
  }

  for (const [pkgName, entryVal] of Object.entries(packagesRaw)) {
    if (parsed.length >= 60) break;
    if (!entryVal || typeof entryVal !== 'object') continue;

    let name = '';
    let author: string | undefined;
    let repoUrl: string | undefined;
    let releaseNotes: string | undefined;
    let summary = '';
    let apkFileName = '';
    let version = '';
    let addedMs: number | undefined;
    let sizeBytes: number | undefined;
    let rawCategory: unknown;

    if (Array.isArray(entryVal)) {
      // index-v1.json format
      const latestApk = entryVal.find(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && typeof (x as Record<string, unknown>).apkName === 'string')
      );
      if (!latestApk) continue;
      const meta = v1MetaMap.get(pkgName);
      name =
        (meta && pickLocalizedText(meta.name)) ||
        (meta && typeof meta.name === 'string' ? meta.name : '') ||
        pkgName;
      author =
        meta && typeof meta.authorName === 'string' && meta.authorName.trim()
          ? meta.authorName.trim()
          : undefined;
      repoUrl =
        meta && typeof meta.sourceCode === 'string'
          ? sanitizeHttpsUrl(meta.sourceCode)
          : undefined;
      releaseNotes = cleanSourceNotes(meta ? pickLocalizedText(meta.whatsNew) : undefined);
      summary =
        (meta && (pickLocalizedText(meta.summary) || pickLocalizedText(meta.description))) ||
        '来自 F-Droid 兼容软件源';
      apkFileName = String(latestApk.apkName || '');
      version = typeof latestApk.versionName === 'string' ? latestApk.versionName : '';
      addedMs = typeof latestApk.added === 'number' ? latestApk.added : undefined;
      sizeBytes = typeof latestApk.size === 'number' ? latestApk.size : undefined;
      rawCategory = meta?.categories;
    } else {
      // index-v2.json format
      const pkgObj = entryVal as Record<string, unknown>;
      const metadata =
        pkgObj.metadata && typeof pkgObj.metadata === 'object'
          ? (pkgObj.metadata as Record<string, unknown>)
          : null;
      const versions =
        pkgObj.versions && typeof pkgObj.versions === 'object'
          ? Object.values(pkgObj.versions as Record<string, unknown>).filter(
              (v): v is Record<string, unknown> => Boolean(v && typeof v === 'object')
            )
          : [];
      const firstVer = versions[0];
      const fileObj =
        firstVer?.file && typeof firstVer.file === 'object'
          ? (firstVer.file as Record<string, unknown>)
          : null;
      const manifest =
        firstVer?.manifest && typeof firstVer.manifest === 'object'
          ? (firstVer.manifest as Record<string, unknown>)
          : null;
      if (!fileObj || typeof fileObj.name !== 'string') continue;

      name = (metadata && pickLocalizedText(metadata.name)) || pkgName;
      author =
        metadata && typeof metadata.authorName === 'string' && metadata.authorName.trim()
          ? metadata.authorName.trim()
          : undefined;
      repoUrl =
        metadata && typeof metadata.sourceCode === 'string'
          ? sanitizeHttpsUrl(metadata.sourceCode)
          : undefined;
      releaseNotes = cleanSourceNotes(firstVer ? pickLocalizedText(firstVer.whatsNew) : undefined);
      summary =
        (metadata && (pickLocalizedText(metadata.summary) || pickLocalizedText(metadata.description))) ||
        '来自 F-Droid 兼容软件源';
      apkFileName = fileObj.name.replace(/^\/+/, '');
      version = typeof manifest?.versionName === 'string' ? manifest.versionName : '';
      addedMs = typeof firstVer?.added === 'number' ? firstVer.added : undefined;
      sizeBytes = typeof fileObj.size === 'number' ? fileObj.size : undefined;
      rawCategory = metadata?.categories;
    }

    const downloadUrl = sanitizeSourceUrl(`${repoBase}/${apkFileName.replace(/^\/+/, '')}`);
    if (!downloadUrl) continue;
    const releasedAt = addedMs ? new Date(addedMs).toISOString() : undefined;

    parsed.push({
      canonicalId: `android:${pkgName}`,
      platform: 'android',
      name,
      author,
      repoUrl: repoUrl || deriveRepoFromUrl(downloadUrl),
      bundleId: pkgName,
      summary: summary.slice(0, 90),
      releaseNotes,
      category: classifyAppCategory(name, `${summary} ${String(rawCategory || '')}`),
      featured: false,
      isOfficial: false,
      updatedAt: releasedAt,
      latestVersion: version || undefined,
      channels: [
        {
          kind: 'altsource',
          action: 'apk',
          label: sourceLabel,
          url: downloadUrl,
          version: version || undefined,
          releasedAt,
          sizeBytes,
          lastCheckedAt: nowIso,
          status: 'ok'
        }
      ]
    });
  }

  return parsed;
}

function withCacheBuster(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set('_t', String(Date.now()));
    return parsed.toString();
  } catch {
    return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`;
  }
}

/**
 * Pure parser for custom source payloads (AltSource, Polaris `items`, or F-Droid JSON).
 * Safe against invalid JSON strings and malformed structures.
 */
export function parseCustomSourcePayload(
  rawInput: string | Record<string, unknown>,
  url: string,
  platform: 'ios' | 'android' = 'ios'
): ParsedSourceResult | ParsedSourceError {
  let json: Record<string, unknown> | null = null;
  if (typeof rawInput === 'string') {
    try {
      const parsed = JSON.parse(rawInput) as unknown;
      json = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return {
        ok: false,
        errorType: 'format',
        message: '该源返回内容不是有效的 JSON 格式（可能被拦截或指向网页），请复制源地址核对。'
      };
    }
  } else if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    json = rawInput;
  }

  if (!json) {
    return {
      ok: false,
      errorType: 'format',
      message: '该源返回内容不是有效的 JSON 结构，请一键复制源地址到常用工具中添加。'
    };
  }

  let fallbackHost = 'custom-source';
  try {
    fallbackHost = new URL(url).hostname;
  } catch {
    // keep fallbackHost
  }
  const repoObj = json.repo && typeof json.repo === 'object' ? (json.repo as Record<string, unknown>) : null;
  const sourceName =
    (typeof json.name === 'string' && json.name.trim()) ||
    (repoObj && pickLocalizedText(repoObj.name)) ||
    fallbackHost;
  const rawSourceIcon =
    (typeof json.iconURL === 'string' && json.iconURL) ||
    (typeof json.iconUrl === 'string' && json.iconUrl) ||
    (typeof json.icon === 'string' && json.icon) ||
    (typeof json.icon_url === 'string' && json.icon_url) ||
    (repoObj && typeof repoObj.icon === 'string' && repoObj.icon) ||
    undefined;
  const sourceIconUrl = sanitizeSourceUrl(rawSourceIcon);
  const tintColor = normalizeTintColor(json.tintColor);

  let apps: AppEntry[] = [];
  if (json.packages && typeof json.packages === 'object' && !Array.isArray(json.packages)) {
    apps = parseFDroidApps(json, sourceName, url);
  } else if (Array.isArray(json.apps)) {
    apps = parseAltStoreApps(json, sourceName, platform);
  } else if (Array.isArray(json.items)) {
    apps = parseNewWorldApps(json, sourceName, platform);
  } else {
    return {
      ok: false,
      errorType: 'format',
      message: '未识别到 AltSource、F-Droid 或 Polaris 标准 JSON 字段，请复制地址到客户端中添加。'
    };
  }

  if (apps.length === 0) {
    return {
      ok: false,
      errorType: 'empty',
      message: '该源已连接成功，但其中暂无包含有效下载链接的应用条目。'
    };
  }

  return {
    ok: true,
    sourceName,
    ...(sourceIconUrl ? { sourceIconUrl } : {}),
    ...(tintColor ? { tintColor } : {}),
    apps
  };
}

/** Directly fetch and parse a custom JSON repository in the browser without any server proxy. */
export async function fetchAndParseAltSource(
  url: string,
  platform: 'ios' | 'android' = 'ios',
  opts?: { bypassCache?: boolean }
): Promise<ParsedSourceResult | ParsedSourceError> {
  if (!isSafeSourceUrl(url)) {
    return {
      ok: false,
      errorType: 'format',
      message: '仅支持 https:// 或 http:// 开头的源地址。'
    };
  }

  const bypassCache = Boolean(opts?.bypassCache);
  const requestUrl = bypassCache ? withCacheBuster(url) : url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    let status = 0;
    let json: Record<string, unknown> | null = null;

    if (isNativeApp()) {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (bypassCache) {
        headers['Cache-Control'] = 'no-cache, no-store';
        headers.Pragma = 'no-cache';
      }
      const nativeRes = await CapacitorHttp.get({
        url: requestUrl,
        connectTimeout: 6000,
        readTimeout: 6000,
        headers
      });
      status = nativeRes.status;
      if (status >= 200 && status < 300) {
        const rawData =
          typeof nativeRes.data === 'string' ? JSON.parse(nativeRes.data) : nativeRes.data;
        json = rawData && typeof rawData === 'object' ? (rawData as Record<string, unknown>) : null;
      }
    } else {
      const res = await fetch(requestUrl, {
        signal: controller.signal,
        ...(bypassCache ? { cache: 'no-store' as const } : {})
      });
      status = res.status;
      if (res.ok) {
        const rawData = await res.json();
        json = rawData && typeof rawData === 'object' ? (rawData as Record<string, unknown>) : null;
      }
    }

    if (status < 200 || status >= 300) {
      return {
        ok: false,
        errorType: 'cors',
        message: `该源返回状态 ${status}，暂无法预览，请一键复制源地址到常用工具中添加。`
      };
    }
    if (!json || typeof json !== 'object') {
      return {
        ok: false,
        errorType: 'format',
        message: '该源返回内容不是有效的 JSON 结构，请一键复制源地址到常用工具中添加。'
      };
    }

    return parseCustomSourcePayload(json, url, platform);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        errorType: 'cors',
        message: '请求该软件源超时（6 秒），可稍后重试或复制源地址到常用工具中添加。'
      };
    }
    if (err instanceof SyntaxError) {
      return {
        ok: false,
        errorType: 'format',
        message: '该源返回内容不是有效的 JSON 格式（可能被拦截或指向网页），请复制源地址核对。'
      };
    }
    if (
      !isNativeApp() &&
      /^http:\/\//i.test(url) &&
      typeof window !== 'undefined' &&
      window.location?.protocol === 'https:'
    ) {
      return {
        ok: false,
        errorType: 'cors',
        message:
          'HTTPS 网页版受浏览器安全策略限制无法直连 HTTP 源。请使用 Polaris iOS 客户端（IPA）订阅，或为你的源开启 HTTPS（如 Tailscale Serve / Cloudflare Tunnel）并配置 CORS。'
      };
    }
    return {
      ok: false,
      errorType: 'cors',
      message: '无法在浏览器中直接读取该源（目标站点可能未开启 CORS 跨域或网络不可达）。Polaris 无服务端代理，已为你保留一键复制源地址，可直接粘贴到常用工具中。'
    };
  } finally {
    clearTimeout(timer);
  }
}
