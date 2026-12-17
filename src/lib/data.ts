import type {
  AppCategory,
  AppsIosResponse,
  Channel,
  DockerProject,
  DockerProjectsResponse,
  FeedArchiveResponse,
  FeedCategory,
  FeedItem,
  FeedLatestResponse,
  FeedSource,
  ProjectCategory
} from '@/types/contract';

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
  const base = `${getDataBaseUrl()}/${cleanPath}`;
  const url = opts?.bypassCache ? `${base}?t=${Date.now()}` : base;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: opts?.bypassCache ? 'no-store' : 'default'
    });
    if (!res.ok) {
      throw new Error(`数据请求失败（HTTP ${res.status}）`);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('请求超时，请检查网络后重试');
    }
    throw err instanceof Error ? err : new Error('数据加载失败');
  } finally {
    clearTimeout(timer);
  }
}

function assertCompatibleList(
  data: unknown,
  label: string
): asserts data is { version: number; updatedAt: string; items: unknown[]; archives?: unknown } {
  if (!data || typeof data !== 'object') {
    throw new Error(`${label} 数据格式无效`);
  }
  const obj = data as { version?: unknown; items?: unknown };
  if ((obj.version !== 1 && obj.version !== 2) || !Array.isArray(obj.items)) {
    throw new Error(`${label} 数据格式不符合契约 v1/v2`);
  }
}

const VALID_FEED_CATEGORIES = new Set<FeedCategory>([
  'media',
  'selfhost',
  'proxy',
  'sideload',
  'game',
  'ai'
]);

function normalizeFeedItem(raw: Record<string, unknown>): FeedItem {
  const rawCategory = typeof raw.category === 'string' ? raw.category : 'selfhost';
  const category: FeedCategory = VALID_FEED_CATEGORIES.has(rawCategory as FeedCategory)
    ? (rawCategory as FeedCategory)
    : 'selfhost';

  let sources: FeedSource[] = [];
  if (Array.isArray(raw.sources) && raw.sources.length > 0) {
    sources = raw.sources
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => ({
        id: typeof s.id === 'string' ? s.id : undefined,
        name: typeof s.name === 'string' && s.name ? s.name : '外部来源',
        url: typeof s.url === 'string' ? s.url : ''
      }))
      .filter((s) => Boolean(s.url));
  } else if (typeof raw.sourceName === 'string' || typeof raw.sourceUrl === 'string') {
    sources = [
      {
        name: typeof raw.sourceName === 'string' && raw.sourceName ? raw.sourceName : '外部来源',
        url: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : ''
      }
    ].filter((s) => Boolean(s.url));
  }

  const guideSlug =
    typeof raw.guideSlug === 'string' && raw.guideSlug
      ? raw.guideSlug
      : typeof raw.guideId === 'string' && raw.guideId
        ? raw.guideId
        : undefined;

  return {
    id: String(raw.id ?? ''),
    category,
    title: String(raw.title ?? ''),
    summary: String(raw.summary ?? ''),
    detail: typeof raw.detail === 'string' ? raw.detail : undefined,
    sources,
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : new Date().toISOString(),
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === 'string')
      : undefined,
    guideSlug,
    appId: typeof raw.appId === 'string' && raw.appId ? raw.appId : undefined
  };
}

export async function fetchFeedLatest(bypassCache = false): Promise<FeedLatestResponse> {
  const raw = await fetchJsonWithTimeout<unknown>('feed/latest.json', { bypassCache });
  assertCompatibleList(raw, '信息流');
  const items = raw.items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map(normalizeFeedItem);

  return {
    version: raw.version,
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
    version: raw.version,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    month: safeMonth,
    items: raw.items
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeFeedItem)
  };
}

function inferChannelAction(kind: Channel['kind'], url: string, rawAction: unknown): Channel['action'] {
  if (rawAction === 'ipa' || rawAction === 'repo' || rawAction === 'page') {
    return rawAction;
  }
  if (kind === 'post') return 'page';
  if (kind === 'altsource') return 'repo';
  if (/\.ipa($|\?)/i.test(url)) return 'ipa';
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

export async function fetchIosApps(bypassCache = false): Promise<AppsIosResponse> {
  const raw = await fetchJsonWithTimeout<unknown>('apps/ios.json', { bypassCache });
  assertCompatibleList(raw, '侧载应用');

  const items = raw.items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const channels = Array.isArray(item.channels)
        ? item.channels
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map(normalizeChannel)
        : [];
      const guideSlug =
        typeof item.guideSlug === 'string' && item.guideSlug
          ? item.guideSlug
          : typeof item.guideId === 'string' && item.guideId
            ? item.guideId
            : undefined;
      const category: AppCategory =
        item.category === 'media' ||
        item.category === 'tool' ||
        item.category === 'proxy' ||
        item.category === 'game' ||
        item.category === 'other'
          ? item.category
          : 'other';

      return {
        canonicalId: String(item.canonicalId ?? ''),
        name: String(item.name ?? ''),
        bundleId: typeof item.bundleId === 'string' ? item.bundleId : undefined,
        iconUrl: typeof item.iconUrl === 'string' ? item.iconUrl : undefined,
        summary: String(item.summary ?? ''),
        category,
        featured: Boolean(item.featured),
        minIosVersion: typeof item.minIosVersion === 'string' ? item.minIosVersion : undefined,
        requiresComputer:
          typeof item.requiresComputer === 'boolean' ? item.requiresComputer : undefined,
        guideSlug,
        channels
      };
    })
    .sort((a, b) => Number(b.featured) - Number(a.featured));

  return {
    version: raw.version,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    items
  };
}

const VALID_PROJECT_CATEGORIES = new Set<ProjectCategory>([
  'media',
  'selfhost',
  'proxy',
  'sideload',
  'game'
]);

function buildDefaultDockerAiPrompt(name: string, summary: string, repoUrl?: string): string {
  const repoHint = repoUrl ? `（参考项目主页：${repoUrl}）` : '';
  return `请帮我用 Docker Compose 部署 ${name}${repoHint}，它的用途是：${summary}。开始前先向我确认 NAS/系统环境、配置目录和需要映射的数据路径；生成配置时优先使用官方镜像并遵循最小权限（媒体或只读目录加 :ro，管理后台不直接裸奔公网）；部署完成后给我一条验证服务可用性的命令和常见避坑自检。`;
}

function normalizeDockerProject(raw: Record<string, unknown>): DockerProject {
  const rawCat =
    typeof raw.category === 'string'
      ? raw.category
      : typeof raw.scene === 'string'
        ? raw.scene
        : 'selfhost';
  const category: ProjectCategory = VALID_PROJECT_CATEGORIES.has(rawCat as ProjectCategory)
    ? (rawCat as ProjectCategory)
    : 'selfhost';
  const rawDiff = raw.difficulty;
  const difficulty: 1 | 2 | 3 = rawDiff === 1 || rawDiff === 2 || rawDiff === 3 ? rawDiff : 2;
  const name = String(raw.name ?? '');
  const summary = String(raw.summary ?? '');
  const repoUrl = typeof raw.repoUrl === 'string' && raw.repoUrl ? raw.repoUrl : undefined;
  const aiPrompt =
    typeof raw.aiPrompt === 'string' && raw.aiPrompt.trim()
      ? raw.aiPrompt
      : buildDefaultDockerAiPrompt(name, summary, repoUrl);

  const guideSlug =
    typeof raw.guideSlug === 'string' && raw.guideSlug
      ? raw.guideSlug
      : typeof raw.guideId === 'string' && raw.guideId
        ? raw.guideId
        : undefined;

  return {
    id: String(raw.id ?? ''),
    name,
    summary,
    category,
    difficulty,
    hardware: typeof raw.hardware === 'string' && raw.hardware ? raw.hardware : undefined,
    repoUrl,
    compose: typeof raw.compose === 'string' && raw.compose ? raw.compose : undefined,
    aiPrompt,
    pitfalls: Array.isArray(raw.pitfalls)
      ? raw.pitfalls.filter((p): p is string => typeof p === 'string')
      : undefined,
    guideSlug,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined
  };
}

export async function fetchDockerProjects(bypassCache = false): Promise<DockerProjectsResponse> {
  let raw: unknown;
  try {
    raw = await fetchJsonWithTimeout<unknown>('apps/docker.json', { bypassCache });
  } catch {
    raw = await fetchJsonWithTimeout<unknown>('projects/docker.json', { bypassCache });
  }
  assertCompatibleList(raw, 'Docker 项目');

  return {
    version: raw.version,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    items: raw.items
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeDockerProject)
  };
}
