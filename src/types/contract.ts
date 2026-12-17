export type FeedCategory = 'media' | 'selfhost' | 'proxy' | 'sideload' | 'game' | 'ai';
export type ProjectCategory = 'media' | 'selfhost' | 'proxy' | 'sideload' | 'game';
export type AppCategory = 'media' | 'tool' | 'proxy' | 'game' | 'other';

export interface FeedSource {
  id?: string;
  name: string;
  url: string;
}

export interface FeedItem {
  id: string;
  category: FeedCategory;
  title: string;
  summary: string;
  detail?: string;
  sources: FeedSource[];
  publishedAt: string;
  imageUrl?: string;
  tags?: string[];
  guideSlug?: string;
  appId?: string;
}

export interface FeedLatestResponse {
  version: number;
  updatedAt: string;
  archives: string[];
  items: FeedItem[];
}

export interface FeedArchiveResponse {
  version: number;
  updatedAt: string;
  month: string;
  items: FeedItem[];
}

export interface Channel {
  kind: 'official' | 'altsource' | 'post';
  action: 'ipa' | 'repo' | 'page';
  label: string;
  url: string;
  releaseUrl?: string;
  version?: string;
  releasedAt?: string;
  sizeBytes?: number;
  sha256?: string;
  lastCheckedAt: string;
  status: 'ok' | 'broken' | 'unknown';
}

export interface AppEntry {
  canonicalId: string;
  name: string;
  bundleId?: string;
  iconUrl?: string;
  summary: string;
  category: AppCategory;
  featured: boolean;
  minIosVersion?: string;
  requiresComputer?: boolean;
  guideSlug?: string;
  channels: Channel[];
}

export interface AppsIosResponse {
  version: number;
  updatedAt: string;
  items: AppEntry[];
}

export interface DockerProject {
  id: string;
  name: string;
  summary: string;
  category: ProjectCategory;
  difficulty: 1 | 2 | 3;
  hardware?: string;
  repoUrl?: string;
  compose?: string;
  aiPrompt: string;
  pitfalls?: string[];
  guideSlug?: string;
  updatedAt?: string;
}

export interface DockerProjectsResponse {
  version: number;
  updatedAt: string;
  items: DockerProject[];
}

export type FavoriteType = 'feed' | 'app' | 'guide' | 'docker';

export interface FavoriteSnapshot {
  title: string;
  summary: string;
  category: string;
  url?: string;
  archiveMonth?: string;
}

export interface FavoriteRecord {
  type: FavoriteType;
  id: string;
  savedAt: string;
  snapshot: FavoriteSnapshot;
}

export interface CustomSource {
  id: string;
  name: string;
  url: string;
  addedAt: string;
}

export type ThemeMode = 'dark' | 'light' | 'system';

export interface UserPrefs {
  theme: ThemeMode;
  followedCategories: FeedCategory[];
  botRemindersEnabled: boolean;
}

export interface ExportPayloadV2 {
  version: 2;
  exportedAt: string;
  favorites: FavoriteRecord[];
  followedCategories: FeedCategory[];
  customSources: CustomSource[];
}

export const DEFAULT_FOLLOWED_CATEGORIES: FeedCategory[] = [
  'media',
  'selfhost',
  'proxy',
  'sideload',
  'game'
];

export const FEED_CATEGORY_META: Record<
  FeedCategory,
  { label: string; bg: string; fg: string; border: string; defaultEnabled: boolean }
> = {
  media: {
    label: '影视',
    bg: 'rgba(168, 85, 247, 0.16)',
    fg: '#c084fc',
    border: 'rgba(168, 85, 247, 0.34)',
    defaultEnabled: true
  },
  sideload: {
    label: '侧载',
    bg: 'rgba(249, 115, 22, 0.16)',
    fg: '#fb923c',
    border: 'rgba(249, 115, 22, 0.34)',
    defaultEnabled: true
  },
  proxy: {
    label: '代理',
    bg: 'rgba(6, 182, 212, 0.16)',
    fg: '#22d3ee',
    border: 'rgba(6, 182, 212, 0.34)',
    defaultEnabled: true
  },
  selfhost: {
    label: '自建',
    bg: 'rgba(59, 130, 246, 0.16)',
    fg: '#60a5fa',
    border: 'rgba(59, 130, 246, 0.34)',
    defaultEnabled: true
  },
  game: {
    label: '游戏',
    bg: 'rgba(34, 197, 94, 0.16)',
    fg: '#4ade80',
    border: 'rgba(34, 197, 94, 0.34)',
    defaultEnabled: true
  },
  ai: {
    label: 'AI',
    bg: 'rgba(99, 102, 241, 0.16)',
    fg: '#818cf8',
    border: 'rgba(99, 102, 241, 0.34)',
    defaultEnabled: false
  }
};

export const APP_CATEGORY_META: Record<
  AppCategory,
  { label: string; bg: string; fg: string; border: string }
> = {
  media: {
    label: '影音',
    bg: 'rgba(168, 85, 247, 0.16)',
    fg: '#c084fc',
    border: 'rgba(168, 85, 247, 0.34)'
  },
  tool: {
    label: '工具',
    bg: 'rgba(59, 130, 246, 0.16)',
    fg: '#60a5fa',
    border: 'rgba(59, 130, 246, 0.34)'
  },
  proxy: {
    label: '网络工具',
    bg: 'rgba(6, 182, 212, 0.16)',
    fg: '#22d3ee',
    border: 'rgba(6, 182, 212, 0.34)'
  },
  game: {
    label: '游戏',
    bg: 'rgba(34, 197, 94, 0.16)',
    fg: '#4ade80',
    border: 'rgba(34, 197, 94, 0.34)'
  },
  other: {
    label: '其他',
    bg: 'rgba(100, 116, 139, 0.16)',
    fg: '#94a3b8',
    border: 'rgba(100, 116, 139, 0.34)'
  }
};

export const DIFFICULTY_LABELS: Record<1 | 2 | 3, string> = {
  1: '入门',
  2: '进阶',
  3: '硬核'
};

export interface GuideSummary {
  slug: string;
  title: string;
  summary: string;
  category: ProjectCategory;
  difficulty: 1 | 2 | 3;
  minutes: number;
  updatedAt: string;
  cover: string;
  aiPrompt?: string;
  tags?: string[];
  featured?: boolean;
}
