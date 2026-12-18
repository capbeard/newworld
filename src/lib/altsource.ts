import type { AppEntry, Channel, CustomSourceKind } from '@/types/contract';
import { classifyAppCategory } from './classify';
import { isSafeHttpsUrl, sanitizeHttpsUrl } from './url';

export interface DetectedSourceInfo {
  kind: CustomSourceKind;
  name: string;
  normalizedUrl: string;
  previewUrl?: string;
}

/** Identify whether a custom source URL is a Telegram channel or JSON repository. */
export function detectCustomSourceKind(rawUrl: string): DetectedSourceInfo | null {
  const trimmed = rawUrl.trim();
  if (!isSafeHttpsUrl(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 't.me' || host === 'telegram.me' || host === 'telegram.dog') {
      const segments = parsed.pathname.split('/').filter(Boolean);
      const handle = segments[0] === 's' ? segments[1] : segments[0];
      const cleanHandle = (handle || 'telegram').replace(/[^a-zA-Z0-9_]/g, '');
      return {
        kind: 'telegram',
        name: cleanHandle ? `@${cleanHandle}` : 'Telegram 频道',
        normalizedUrl: trimmed,
        previewUrl: cleanHandle ? `https://t.me/s/${cleanHandle}` : trimmed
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

export interface ParsedSourceResult {
  ok: true;
  sourceName: string;
  apps: AppEntry[];
}

export interface ParsedSourceError {
  ok: false;
  errorType: 'cors' | 'format' | 'empty';
  message: string;
}

function parseAltStoreApps(raw: Record<string, unknown>, sourceLabel: string): AppEntry[] {
  const list = Array.isArray(raw.apps) ? raw.apps : [];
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
      sanitizeHttpsUrl(typeof obj.downloadURL === 'string' ? obj.downloadURL : undefined) ||
      sanitizeHttpsUrl(
        latestVerObj && typeof latestVerObj.downloadURL === 'string'
          ? latestVerObj.downloadURL
          : undefined
      );

    if (!downloadUrl) continue;

    const bundleId =
      typeof obj.bundleIdentifier === 'string' && obj.bundleIdentifier.trim()
        ? obj.bundleIdentifier.trim()
        : undefined;

    const summary =
      (typeof obj.subtitle === 'string' && obj.subtitle.trim()) ||
      (typeof obj.localizedDescription === 'string' && obj.localizedDescription.trim()) ||
      (typeof obj.description === 'string' && obj.description.trim()) ||
      '来自社区软件源的应用';

    const version =
      (typeof obj.version === 'string' && obj.version.trim()) ||
      (latestVerObj && typeof latestVerObj.version === 'string' ? latestVerObj.version.trim() : undefined);

    const releasedAt =
      (typeof obj.versionDate === 'string' && obj.versionDate.trim()) ||
      (latestVerObj && typeof latestVerObj.date === 'string' ? latestVerObj.date.trim() : undefined);

    const sizeBytes =
      typeof obj.size === 'number'
        ? obj.size
        : latestVerObj && typeof latestVerObj.size === 'number'
          ? latestVerObj.size
          : undefined;

    const channel: Channel = {
      kind: 'altsource',
      action: /\.ipa($|\?)/i.test(downloadUrl) ? 'ipa' : 'page',
      label: sourceLabel,
      url: downloadUrl,
      version,
      releasedAt,
      sizeBytes,
      lastCheckedAt: nowIso,
      status: 'ok'
    };

    parsed.push({
      canonicalId: bundleId ? `ios:${bundleId}` : `ios:custom:${sourceLabel}:${i}`,
      platform: 'ios',
      name,
      bundleId,
      iconUrl: sanitizeHttpsUrl(typeof obj.iconURL === 'string' ? obj.iconURL : undefined),
      summary: summary.slice(0, 90),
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

function parseNewWorldApps(raw: Record<string, unknown>, sourceLabel: string): AppEntry[] {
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
      const url = sanitizeHttpsUrl(typeof c.url === 'string' ? c.url : undefined);
      if (!url) continue;
      channels.push({
        kind: 'altsource',
        action: /\.ipa($|\?)/i.test(url) ? 'ipa' : /\.apk($|\?)/i.test(url) ? 'apk' : 'page',
        label: typeof c.label === 'string' && c.label ? c.label : sourceLabel,
        url,
        version: typeof c.version === 'string' ? c.version : undefined,
        releasedAt: typeof c.releasedAt === 'string' ? c.releasedAt : undefined,
        sizeBytes: typeof c.sizeBytes === 'number' ? c.sizeBytes : undefined,
        lastCheckedAt: typeof c.lastCheckedAt === 'string' ? c.lastCheckedAt : nowIso,
        status: 'ok'
      });
    }

    if (channels.length === 0) continue;

    const summary =
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : '来自自定义订阅源的应用';

    parsed.push({
      canonicalId:
        typeof obj.canonicalId === 'string' && obj.canonicalId
          ? obj.canonicalId
          : `ios:custom:${sourceLabel}:${i}`,
      platform: 'ios',
      name,
      bundleId: typeof obj.bundleId === 'string' ? obj.bundleId : undefined,
      iconUrl: sanitizeHttpsUrl(typeof obj.iconUrl === 'string' ? obj.iconUrl : undefined),
      summary,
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

/** Directly fetch and parse a custom JSON repository in the browser without any server proxy. */
export async function fetchAndParseAltSource(
  url: string
): Promise<ParsedSourceResult | ParsedSourceError> {
  if (!isSafeHttpsUrl(url)) {
    return {
      ok: false,
      errorType: 'format',
      message: '仅支持 https:// 开头的源地址。'
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      return {
        ok: false,
        errorType: 'cors',
        message: `该源返回状态 ${res.status}，暂无法网页预览，请一键复制源地址到常用工具中添加。`
      };
    }
    const json = (await res.json()) as Record<string, unknown>;
    if (!json || typeof json !== 'object') {
      return {
        ok: false,
        errorType: 'format',
        message: '该源返回内容不是有效的 JSON 结构，请一键复制源地址到常用工具中添加。'
      };
    }

    const fallbackHost = new URL(url).hostname;
    const sourceName =
      typeof json.name === 'string' && json.name.trim() ? json.name.trim() : fallbackHost;

    let apps: AppEntry[] = [];
    if (Array.isArray(json.apps)) {
      apps = parseAltStoreApps(json, sourceName);
    } else if (Array.isArray(json.items)) {
      apps = parseNewWorldApps(json, sourceName);
    } else {
      return {
        ok: false,
        errorType: 'format',
        message: '未识别到 AltSource（apps）或标准（items）应用字段，请复制地址到签名工具中添加。'
      };
    }

    if (apps.length === 0) {
      return {
        ok: false,
        errorType: 'empty',
        message: '该源已连接成功，但其中暂无包含有效 https:// 下载链接的应用条目。'
      };
    }

    return { ok: true, sourceName, apps };
  } catch {
    return {
      ok: false,
      errorType: 'cors',
      message: '该源不支持网页跨域预览（CORS），已为你保留一键复制源地址，可直接粘贴到常用工具中。'
    };
  } finally {
    clearTimeout(timer);
  }
}
