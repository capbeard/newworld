export type Platform = 'ios' | 'android' | 'windows' | 'macos';
export type FeedCategory = 'news' | 'app' | 'docker';
export type AppCategory = 'media' | 'tool' | 'proxy' | 'game' | 'other';
export type UseCaseId = 'media' | 'proxy' | 'ai' | 'storage' | 'smarthome' | 'ops';
export type EnhancementKind = 'checkin' | 'adblock' | 'network';

export interface MirrorSource {
  id: string;
  name: string;
  prefix: string;
}

export interface OnboardingRecItem {
  id: string;
  title: string;
  badge: string;
  priceHint: string;
  riskNote: string;
  summary: string;
  guideSlug?: string;
  url?: string;
}

export interface CuratedServiceItem {
  id: string;
  placement: 'apps' | 'enhancements' | 'selfhost';
  category: 'proxy' | 'ai' | 'cert' | 'server';
  name: string;
  badge: string;
  priceHint: string;
  riskNote: string;
  summary: string;
  guideSlug?: string;
  url?: string;
}

export interface PresetSourceItem {
  id: string;
  name: string;
  url: string;
  platform: 'ios' | 'android';
  summary: string;
}

export interface SiteConfig {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  brandLeft: string;
  brandRight: string;
  slogan: string;
  curatorName: string;
  appVersion: string;
  repoUrl: string;
  telegramChannelUrl?: string;
  telegramFeedbackUrl?: string;
  telegramGroupUrl?: string;
  telegramNote?: string;
  telegramBotUsername?: string;
  telegramBotNote?: string;
  mirrors: MirrorSource[];
  onboardingRecs?: {
    iosCert: OnboardingRecItem[];
    selfhostServer: OnboardingRecItem[];
  };
  curatedServices?: CuratedServiceItem[];
  presetSources?: PresetSourceItem[];
  cfBeaconToken?: string;
  analytics?: {
    cfBeaconToken?: string;
  };
  aboutText: string;
  termsSummary: string;
  privacySummary: string;
}

export interface FeedSource {
  id?: string;
  name: string;
  url?: string;
}

export interface FeedItem {
  id: string;
  category: FeedCategory;
  platform?: Platform;
  title: string;
  updateSummary?: string;
  summary: string;
  detail?: string;
  keyPoints?: string[];
  background?: string;
  sources: FeedSource[];
  sourceId?: string;
  rank?: number;
  views?: number;
  sourceAvatar?: string;
  channelAvatar?: string;
  sourceType?: 'telegram' | 'rss' | 'hn' | 'ph' | 'release' | 'dockerhub' | 'hotrank';
  heatLabel?: string;
  stars?: number;
  pulls?: number;
  popularityScore?: number;
  publishedAt: string;
  imageUrl?: string;
  tags?: string[];
  targetId?: string;
  guideSlug?: string;
  appId?: string;
}

export interface FeedLatestResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  archives: string[];
  items: FeedItem[];
}

export interface FeedArchiveResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  month: string;
  items: FeedItem[];
}

export interface FeedSourceCatalogItem {
  id: string;
  name: string;
  shortName: string;
  avatarUrl: string;
  group: 'default' | 'optional';
  kind: 'rss' | 'hotrank' | 'telegram';
  summary: string;
  order: number;
  itemCount: number;
  updatedAt: string;
  dataUrl?: string;
}

export interface FeedSourcesResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  items: FeedSourceCatalogItem[];
}

export interface FeedExtraSourceResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  sourceId: string;
  items: FeedItem[];
}

export interface Channel {
  kind: 'official' | 'altsource' | 'post';
  action: 'ipa' | 'apk' | 'repo' | 'page';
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
  platform: Platform;
  name: string;
  author?: string;
  repoUrl?: string;
  bundleId?: string;
  iconUrl?: string;
  summary: string;
  releaseNotes?: string;
  hasReleaseNotes?: boolean;
  category: AppCategory;
  featured: boolean;
  isOfficial?: boolean;
  stars?: number;
  versionDate?: string;
  updatedAt?: string;
  latestVersion?: string;
  minOsVersion?: string;
  requiresComputer?: boolean;
  guideSlug?: string;
  channels: Channel[];
}

export interface AppsResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  items: AppEntry[];
}

export type EnhancementGroup = 'script-repo' | 'net-aggregate';

export interface EnhancementEntry {
  canonicalId: string;
  name: string;
  author?: string;
  kind: EnhancementKind;
  group?: EnhancementGroup;
  summary: string;
  tools: Array<'Surge' | 'Loon' | 'Quantumult X'>;
  moduleUrl: string;
  repoUrl: string;
  updatedAt: string;
}

export interface EnhancementsResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  items: EnhancementEntry[];
}

export interface DockerProject {
  canonicalId: string;
  id: string;
  name: string;
  author?: string;
  summary: string;
  useCases: UseCaseId[];
  difficulty: 1 | 2 | 3;
  featured?: boolean;
  githubRepo?: string;
  repoUrl?: string;
  githubStars?: number;
  dockerImage?: string;
  dockerHubUrl?: string;
  dockerPulls?: number;
  imageSizeBytes?: number;
  isOfficialImage?: boolean;
  latestVersion?: string;
  releaseNotes?: string;
  hasReleaseNotes?: boolean;
  releasePublishedAt?: string;
  hardware?: string;
  compose?: string;
  aiPrompt: string;
  pitfalls?: string[];
  guideSlugs?: string[];
  updatedAt?: string;
}

export interface DockerProjectsResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  items: DockerProject[];
}

export type FavoriteType = 'feed' | 'app' | 'guide' | 'docker' | 'enhancement';

export interface FavoriteSnapshot {
  title: string;
  summary: string;
  category: string;
  url?: string;
  iconUrl?: string;
  version?: string;
  stars?: number;
  sizeBytes?: number;
  updatedAt?: string;
  author?: string;
  repoUrl?: string;
  isOfficial?: boolean;
  archiveMonth?: string;
  keyPoints?: string[];
  background?: string;
  sourceName?: string;
  publishedAt?: string;
  feedId?: string;
  targetId?: string;
}

export interface FavoriteRecord {
  canonicalId: string;
  type: FavoriteType;
  id: string;
  starred: boolean;
  savedAt: string;
  downloadedVersion?: string;
  downloadedAt?: string;
  snapshot: FavoriteSnapshot;
}

export type CustomSourceKind = 'altsource' | 'fdroid' | 'polaris' | 'newworld';

export interface CustomSource {
  id: string;
  name: string;
  url: string;
  kind: CustomSourceKind;
  platform: Platform;
  addedAt: string;
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type OnboardingStatus = 'pending' | 'done' | 'skipped';
export type AppIconTheme = 'pro' | 'piggy';
export type IosSignerId = 'lcsign' | 'feather' | 'sidestore' | 'altstore' | 'trollstore';

export interface UserPrefs {
  theme: ThemeMode;
  appIcon?: AppIconTheme;
  defaultSigner?: IosSignerId;
  platform: Platform;
  onboarding: {
    appsIos: OnboardingStatus;
    appsAndroid: OnboardingStatus;
    selfhost: OnboardingStatus;
  };
  mirror: {
    enabled: boolean;
    mode?: 'auto' | 'manual';
    activeMirrorId: string;
    customPrefix: string;
  };
  telegramOverride?: {
    channelUrl: string;
    feedbackUrl: string;
  };
  enabledFeedSources?: string[];
  feedSourcesVersion?: number;
  /** 历史兼容字段（Polaris 已移除 Bot 假绑定入口） */
  botRemindersEnabled?: boolean;
  /** 原生壳本地更新通知开关（仅具备 LocalNotifications 能力时展示） */
  localUpdateNotifyEnabled?: boolean;
}

export interface ExportPayloadV3 {
  version: 3;
  exportedAt: string;
  prefs: UserPrefs;
  syncMeta: {
    provider: 'none' | 'gist' | 'webdav';
    lastSyncedAt: string | null;
  };
  favorites: FavoriteRecord[];
  customSources: CustomSource[];
}

export interface ExportPayloadV4 {
  app: 'polaris';
  version: 4;
  exportedAt: string;
  prefs: UserPrefs;
  syncMeta: {
    provider: 'none' | 'gist' | 'webdav';
    lastSyncedAt: string | null;
  };
  favorites: FavoriteRecord[];
  customSources: CustomSource[];
}

export interface GuideSummary {
  slug: string;
  title: string;
  summary: string;
  category: 'media' | 'selfhost' | 'proxy' | 'sideload' | 'game';
  difficulty: 1 | 2 | 3;
  minutes: number;
  updatedAt: string;
  cover: string;
  aiPrompt?: string;
  tags?: string[];
  featured?: boolean;
}

export const FEED_CATEGORY_META: Record<
  FeedCategory,
  { label: string; bg: string; fg: string; border: string }
> = {
  news: {
    label: '科技新闻',
    bg: 'rgba(59, 130, 246, 0.16)',
    fg: '#60a5fa',
    border: 'rgba(59, 130, 246, 0.34)'
  },
  app: {
    label: '应用动态',
    bg: 'rgba(249, 115, 22, 0.16)',
    fg: '#fb923c',
    border: 'rgba(249, 115, 22, 0.34)'
  },
  docker: {
    label: 'Docker 动态',
    bg: 'rgba(6, 182, 212, 0.16)',
    fg: '#22d3ee',
    border: 'rgba(6, 182, 212, 0.34)'
  }
};

export const APP_CATEGORY_META: Record<
  AppCategory,
  { label: string; bg: string; fg: string; border: string }
> = {
  media: {
    label: '影音阅读',
    bg: 'rgba(168, 85, 247, 0.16)',
    fg: '#c084fc',
    border: 'rgba(168, 85, 247, 0.34)'
  },
  tool: {
    label: '效率工具',
    bg: 'rgba(59, 130, 246, 0.16)',
    fg: '#60a5fa',
    border: 'rgba(59, 130, 246, 0.34)'
  },
  proxy: {
    label: '网络代理',
    bg: 'rgba(6, 182, 212, 0.16)',
    fg: '#22d3ee',
    border: 'rgba(6, 182, 212, 0.34)'
  },
  game: {
    label: '游戏娱乐',
    bg: 'rgba(34, 197, 94, 0.16)',
    fg: '#4ade80',
    border: 'rgba(34, 197, 94, 0.34)'
  },
  other: {
    label: '实用软件',
    bg: 'rgba(100, 116, 139, 0.16)',
    fg: '#94a3b8',
    border: 'rgba(100, 116, 139, 0.34)'
  }
};

export const USE_CASE_META: Record<
  UseCaseId,
  { label: string; bg: string; fg: string; border: string }
> = {
  media: {
    label: '娱乐媒体',
    bg: 'rgba(168, 85, 247, 0.16)',
    fg: '#c084fc',
    border: 'rgba(168, 85, 247, 0.34)'
  },
  proxy: {
    label: '网络与代理',
    bg: 'rgba(6, 182, 212, 0.16)',
    fg: '#22d3ee',
    border: 'rgba(6, 182, 212, 0.34)'
  },
  ai: {
    label: 'AI 工具',
    bg: 'rgba(99, 102, 241, 0.16)',
    fg: '#818cf8',
    border: 'rgba(99, 102, 241, 0.34)'
  },
  storage: {
    label: '存储与同步',
    bg: 'rgba(59, 130, 246, 0.16)',
    fg: '#60a5fa',
    border: 'rgba(59, 130, 246, 0.34)'
  },
  smarthome: {
    label: '智能家居',
    bg: 'rgba(34, 197, 94, 0.16)',
    fg: '#4ade80',
    border: 'rgba(34, 197, 94, 0.34)'
  },
  ops: {
    label: '系统运维',
    bg: 'rgba(249, 115, 22, 0.16)',
    fg: '#fb923c',
    border: 'rgba(249, 115, 22, 0.34)'
  }
};

export const ENHANCEMENT_KIND_LABELS: Record<EnhancementKind, string> = {
  checkin: '签到自动化',
  adblock: '去广告规则',
  network: '网络优化'
};

export const ENHANCEMENT_GROUP_LABELS: Record<EnhancementGroup, string> = {
  'script-repo': '脚本仓库',
  'net-aggregate': '网络聚合脚本'
};

export const DIFFICULTY_LABELS: Record<1 | 2 | 3, string> = {
  1: '入门',
  2: '进阶',
  3: '硬核'
};

export interface RoadmapExternalDoc {
  title: string;
  summary: string;
  sourceName: string;
  publishedDate: string;
  url: string;
}

export interface RoadmapStep {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  summary: string;
  checklist: string[];
  flagshipGuides?: Array<{
    slug: string;
    title: string;
    originLabel: string;
    updatedAt: string;
  }>;
  aggregatedDocs?: RoadmapExternalDoc[];
  aiPrompt?: string;
  ctaLabel?: string;
  ctaAction?: 'dual' | 'onboarding';
}

export interface SelfhostRoadmapResponse {
  schemaVersion?: number;
  generatedAt?: string;
  minAppVersion?: string;
  version: number;
  updatedAt: string;
  title: string;
  subtitle: string;
  steps: RoadmapStep[];
}
