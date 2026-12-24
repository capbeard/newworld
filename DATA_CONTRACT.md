# Polaris — 数据契约 v4（schemaVersion: 1）

本文档是前端与内容管线的唯一耦合面，严格对齐 `docs/DECISIONS.md` 与 `docs/IPA-MVP.md`。字段变更必须先更新本契约并同步版本号。

---

## 零、数据契约版本化与兼容性规则（schemaVersion: 1）

自 IPA MVP 第 3 段起，所有运行时 JSON 数据文件统一携带以下顶层信封字段：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schemaVersion` | `number` | 是 | 整数契约版本号，初始值为 `1` |
| `generatedAt` | `string` | 是 | ISO 8601 UTC 生成时间（如 `2026-12-23T10:00:00.000Z`） |
| `minAppVersion` | `string` | 否 | 建议的最低客户端版本（可选，如 `"0.1.0"`）；缺省表示不限制 |

兼容与废弃策略：
- **增量兼容**：仅新增可选字段时保持 `schemaVersion` 不变，旧版 PWA 与 IPA 必须忽略未知字段，正常渲染。
- **破坏性变更**：删除字段或修改字段语义时必须递增 `schemaVersion`，且至少保留上一版本数据文件 1 个发布周期，避免旧版客户端中断。
- **缺省回退**：客户端读取到缺少 `schemaVersion` 的历史 JSON 时，按 `schemaVersion = 1` 容错解析。
- **非阻塞提示**：当 `schemaVersion > 1`（当前客户端支持上限 `SUPPORTED_SCHEMA_VERSION = 1`）或 `minAppVersion` 高于当前客户端版本时，前端触发 `polaris:schema-incompatible` 事件并在顶部展示可关闭的非阻塞横幅 `#polaris-schema-banner`，严禁白屏或阻塞浏览。
- **遗留字段保留**：原有 `version`、`updatedAt` 字段全部保留不变，确保已部署旧版 PWA 无回归。

### 完整 JSON 文件清单（共 31 个，均已标记 `schemaVersion: 1`）

| 路径 | 数量 | 说明 |
|---|---|---|
| `public/data/config/site.json` | 1 | 开源解耦配置与品牌/镜像/统计令牌 |
| `public/data/apps/{ios,android,docker}.json` | 3 | 应用与私服完整目录 |
| `public/data/apps/{ios,android,docker}-index.json` | 3 | 精简索引分片（首屏快速加载） |
| `public/data/apps/{ios,android,docker}-notes.json` | 3 | 懒加载更新说明分片 |
| `public/data/apps/enhancements.json` | 1 | 历史功能增强数据（UI 已移除入口） |
| `public/data/feed/latest.json` | 1 | 发现页默认信息流 |
| `public/data/feed/sources.json` | 1 | 发现页完整来源目录 |
| `public/data/feed/extra/*.json` | 11 | 按源懒加载扩展分片（`rss-ifanr`、`rss-oschina`、`rss-solidot`、`src-36kr`、`src-ithome`、`src-juejin`、`src-v2ex-hot`、`tg-jianjiao`、`tg-widget`、`tg-xsbb`、`tg-zaihua`） |
| `public/data/feed/archive/*.json` | 6 | 按月归档（`2025-12`、`2026-02`、`2026-09`、`2026-10`、`2026-11`、`2026-12`） |
| `public/data/selfhost/roadmap.json` | 1 | 私服入门路线数据 |

---

## 一、目录结构与加载方式

### 1. 运行时拉取数据（JSON）
基准路径由环境变量 `PUBLIC_DATA_BASE_URL` 控制（本地默认 `/data`，对应 `public/data/`）：

```text
<PUBLIC_DATA_BASE_URL>/
  config/
    site.json                # 开源解耦配置（品牌、站长展示名、版本、镜像列表、标准入口）
  feed/
    latest.json              # 发现页默认 4 个软件/工具源（跨源去重、时间混排，已移除吾爱破解）
    sources.json             # 发现页完整来源目录清单（4 默认 + 11 可选扩展）
    extra/
      <sourceId>.json        # 按源分片的可选中文科技源数据（开启后按需懒加载）
    archive/
      YYYY-MM.json           # 按月归档
  apps/
    ios.json                 # iOS 应用索引（含 author / repoUrl / releaseNotes）
    android.json             # 安卓应用索引（含 author / repoUrl / releaseNotes，只收高星热门）
    docker.json              # 私服容器索引（含 author / releaseNotes / releasePublishedAt / dockerHubUrl，按拉取排序）
```

### 2. 构建期静态内容（Markdown）
由 Astro Content Collections 在构建时编译为静态 HTML，附挂在对应容器或引导步骤中，不在发现页或私服页单独平铺：

```text
src/content/guides/<slug>.md
```

---

## 二、统一标识规范（Canonical ID）

跨分类去重、发现页动态关联、星标收藏、下载记录与版本对比统一使用带命名空间前缀的 `canonicalId`：

| 类型 | 格式 | 示例 |
|---|---|---|
| iOS 应用 | `ios:<bundleId>`（无则 `ios:gh:<owner>/<repo>`） | `ios:com.local.STV` |
| 安卓应用 | `android:<packageName>`（无则 `android:gh:<owner>/<repo>`） | `android:org.fdroid.fdroid` |
| 功能增强 | `enh:<owner>/<repo>:<slug>` | `enh:demo/rules:adblock-lite` |
| 私服容器 | `docker:<slug>` | `docker:emby` |

适配层向后兼容：管线侧历史无前缀 ID（如 `com.local.STV`、`emby`）在读取时自动归一化为对应命名空间 ID。

---

## 三、`SiteConfig`（`config/site.json`）

实现开源代码与个人运营品牌/渠道解耦：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `version` | `number` | 是 | `3` |
| `brandLeft` / `brandRight` | `string` | 是 | 如 `"新"` / `"世界"` |
| `slogan` | `string` | 是 | 口号 |
| `curatorName` | `string` | 是 | 精选区展示名（如 `"capbeard"`） |
| `appVersion` | `string` | 是 | 前端展示版本号 |
| `repoUrl` | `string` | 是 | 开源仓库地址（`https:`） |
| `telegramChannelUrl` | `string` | 否 | 官方频道链接 |
| `telegramFeedbackUrl` | `string` | 否 | TG 反馈入口 |
| `telegramGroupUrl` | `string` | 否 | 加入 Telegram 群组链接（我的页快捷入口） |
| `telegramNote` | `string` | 否 | 频道/群组未配置时的展示说明（如 `"待站长确认"`） |
| `telegramBotUsername` | `string` | 否 | 订阅提醒 Bot 用户名（不含 `@`；禁止写任何 Token） |
| `telegramBotNote` | `string` | 否 | Bot 未接入时的提示文案 |
| `mirrors` | `MirrorSource[]` | 是 | 内置 GitHub 下载加速镜像前缀模板 |
| `onboardingRecs` | `{ iosCert, selfhostServer }` | 否 | 引导第 2 步推荐位配置（`badge` / `priceHint` / `riskNote` / `guideSlug`） |
| `curatedServices` | `CuratedServiceItem[]` | 否 | 精选/功能增强页底部配置化服务推荐位（`placement` / `priceHint` / `riskNote`） |
| `presetSources` | `PresetSourceItem[]` | 否 | 软件源推荐公开预设清单（只收公开 GitHub 源，严禁私有内网 IP） |
| `aboutText` | `string` | 是 | 关于页简介 |
| `termsSummary` | `string` | 是 | 用户协议摘要 |
| `privacySummary` | `string` | 是 | 隐私说明摘要 |

---

## 四、`FeedItem`（发现信息流）

分类枚举严格收敛为 3 类：
- `news`：科技新闻（来源为 TG 在花科技圈 / 小声逼逼，预留 RSS / HN / PH / 官方日志 `sourceType`）
- `app`：应用动态（可带 `platform: "ios" | "android"`，跟随平台开关）
- `docker`：Docker 动态

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | `string` | 是 | 稳定唯一 ID |
| `category` | `"news" \| "app" \| "docker"` | 是 | 信息流三分类 |
| `platform` | `"ios" \| "android"` | 否 | 当 `category === "app"` 时填写 |
| `title` | `string` | 是 | 大白话标题 |
| `summary` | `string` | 是 | 2~3 句大白话摘要 |
| `detail` | `string` | 否 | 补充要点（向后兼容） |
| `keyPoints` | `string[]` | 否 | AI 改写的核心要点列表（点开详情展示） |
| `background` | `string` | 否 | 1~2 句背景说明（点开详情展示，不搬运原帖全文） |
| `sources` | `FeedSource[]` | 是 | 至少 1 项，`sources[0]` 为主来源（仅当 `url` 真实可达时展示外链跳转，否则只展示来源标注） |
| `channelAvatar` | `string` | 否 | 频道/来源头像直链（`https:`） |
| `sourceType` | `"telegram" \| "rss" \| "hn" \| "ph" \| "release" \| "dockerhub"` | 否 | 预留后续来源池类型 |
| `publishedAt` | `string` | 是 | ISO 8601 UTC |
| `imageUrl` | `string` | 否 | 稳定配图直链 |
| `targetId` | `string` | 否 | 关联应用或容器的 `canonicalId`（用于发现页直接星标与「我的收藏动态」优先置顶） |
| `guideSlug` | `string` | 否 | 关联教程 slug（仅作参考关联，教程不作为独立动态条目混入） |
| `appId` | `string` | 否 | 历史兼容字段，等同于应用 `targetId` |

---

## 五、`AppEntry` 与 `Channel`（`apps/ios.json` / `apps/android.json`）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `canonicalId` | `string` | 是 | 统一标识 |
| `platform` | `"ios" \| "android" \| "windows" \| "macos"` | 是 | 所属平台 |
| `name` | `string` | 是 | 应用名 |
| `author` | `string` | 否 | 作者 / 仓库 owner（内置由 GitHub 推导；AltSource `developerName` / F-Droid `authorName`；无则留空） |
| `repoUrl` | `string` | 否 | 官方仓库 `https:` 地址（点图标跳转；无则不可点） |
| `bundleId` | `string` | 否 | iOS Bundle ID 或安卓 Package Name |
| `iconUrl` | `string` | 否 | 图标直链 |
| `summary` | `string` | 是 | 一句话大白话简介 |
| `releaseNotes` | `string` | 否 | 当前版本更新说明（GitHub Release `body` / AltSource `versionDescription` / F-Droid `whatsNew`） |
| `category` | `"media" \| "tool" \| "proxy" \| "game" \| "other"` | 是 | 分类（前端与管线配合关键词归类，避免全为 `other`） |
| `featured` | `boolean` | 是 | 是否进入 `{curatorName} 精选`（仅 iOS 人工亲测启用；安卓端必须为 `false`） |
| `isOfficial` | `boolean` | 否 | 是否显示「官方」客观徽章（仅当确认来自官方发布时置 `true`；不自行给 LCSign 标官方） |
| `stars` | `number` | 否 | GitHub 仓库星标数（用于高星热门排序） |
| `versionDate` | `string` | 否 | 上游真实发布日期（如从 `lcsign.json` 同步的 ISO 8601 UTC，展示相对时间与日期并支持按此排序） |
| `updatedAt` | `string` | 否 | 最近更新/发布时间（ISO 8601 UTC） |
| `latestVersion` | `string` | 否 | 当前最新版本号（供收藏版本对比） |
| `minOsVersion` | `string` | 否 | 最低系统版本 |
| `requiresComputer` | `boolean` | 否 | 是否首次需要电脑 |
| `guideSlug` | `string` | 否 | 关联安装/签名引导教程 |
| `channels` | `Channel[]` | 是 | 渠道列表（`official` / `altsource` / `post`） |

---

## 六、`EnhancementEntry`（`apps/enhancements.json`）

应用页「功能增强」标签数据源（代理工具模块：Surge / Loon / Quantumult X），**严禁收录破解/解锁会员脚本**：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `canonicalId` | `string` | 是 | `enh:<owner>/<repo>:<slug>` |
| `name` | `string` | 是 | 模块名称 |
| `kind` | `"checkin" \| "adblock" \| "network"` | 是 | `签到自动化` / `去广告规则` / `网络优化` |
| `group` | `"script-repo" \| "net-aggregate"` | 否 | `代理脚本仓库` / `网络聚合`（默认 `script-repo`） |
| `summary` | `string` | 是 | 一句话用途 |
| `tools` | `("Surge" \| "Loon" \| "Quantumult X")[]` | 是 | 适用代理工具 |
| `moduleUrl` | `string` | 是 | 模块/规则文件 `https:` 链接 |
| `repoUrl` | `string` | 是 | 明文开源仓库页（`https:`，供用户审查源码） |
| `updatedAt` | `string` | 是 | 最近更新时间 |

---

## 七、`DockerProject`（`apps/docker.json`）

私服页统一数据模型，支持 GitHub + Docker Hub 双榜合并、精选与 6 用途多分类：

- `UseCaseId` 6 类：
  - `media`（娱乐媒体）
  - `proxy`（网络与代理）
  - `ai`（AI 工具）
  - `storage`（存储与同步）
  - `smarthome`（智能家居）
  - `ops`（系统运维）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `canonicalId` | `string` | 是 | `docker:<slug>` |
| `id` | `string` | 是 | 原始 slug |
| `name` | `string` | 是 | 项目名称 |
| `author` | `string` | 否 | 仓库 owner（由 `githubRepo` 推导；无则留空） |
| `summary` | `string` | 是 | 一句话用途 |
| `useCases` | `UseCaseId[]` | 是 | 所属用途分类（至少 1 项，支持多选） |
| `difficulty` | `1 \| 2 \| 3` | 是 | 1 入门 / 2 进阶 / 3 硬核 |
| `featured` | `boolean` | 否 | 是否进入 `{curatorName} 精选` |
| `githubRepo` / `repoUrl` | `string` | 否 | GitHub 仓库地址 |
| `githubStars` | `number` | 否 | GitHub 星标数 |
| `dockerImage` | `string` | 否 | Docker Hub 镜像名（如 `emby/embyserver`） |
| `dockerHubUrl` | `string` | 否 | Docker Hub 仓库链接（由 `dockerHubRepo` / `dockerImage` 推导，展开详情展示） |
| `dockerPulls` | `number` | 否 | Docker Hub 总拉取量（整数；无数据时省略，前端显示 `—` 不冒充 `0`） |
| `isOfficialImage` | `boolean` | 否 | 是否 Docker 官方镜像（展示官方徽章） |
| `latestVersion` | `string` | 否 | 最新稳定版本标签（每轮管线强制刷新） |
| `releaseNotes` | `string` | 否 | 最新 Release 更新说明 |
| `releasePublishedAt` | `string` | 否 | 最新 Release 发布时间（ISO 8601 UTC，不用仓库 `pushedAt`） |
| `updatedAt` | `string` | 否 | 最近更新时间（优先等于 `releasePublishedAt`） |
| `hardware` | `string` | 否 | 硬件建议 |
| `compose` | `string` | 否 | 可一键复制的 Compose 片段 |
| `aiPrompt` | `string` | 是 | AI 一句话部署提示词 |
| `pitfalls` | `string[]` | 否 | 避坑清单 |
| `guideSlugs` | `string[]` | 否 | 挂接在该容器卡上的教程列表 |

---

## 八、前端本地存储与导入导出（`version: 4`，双读兼容 v1/v2/v3 及旧 `nw` 字段）

存储键：`polaris:favorites:v3`、`polaris:prefs:v3`、`polaris:custom-sources:v3`、`polaris:read-picks:v1`、`polaris:updatable-count:v1`、`polaris:local-notify-state:v1`、`polaris:daily-picks-collapsed:v1`（首次启动自动检测旧版 `nw:*` 键并校验无损迁移，校验通过后删除旧键）。

- `CustomSource`：`{ id, name, url, kind: "altsource" | "fdroid" | "polaris" | "newworld", platform: "ios" | "android", addedAt }`（导出时旧 `newworld` 统一归一化为 `polaris`）
- `FavoriteRecord`：`{ canonicalId, type: "app" | "feed" | "guide" | "enhancement", starred: boolean, savedAt, downloadedVersion?, downloadedAt?, snapshot: { title, summary, category, url?, iconUrl?, version?, stars?, sizeBytes?, updatedAt?, author?, repoUrl?, isOfficial?, keyPoints?, background?, sourceName?, publishedAt?, feedId?, targetId? } }`
- `UserPrefs`：`{ theme, defaultSigner, platform: "ios" | "android" | "windows" | "macos", mirror: { enabled, mode?: "auto" | "manual", activeMirrorId, customPrefix }, enabledFeedSources?, feedSourcesVersion: 5, localUpdateNotifyEnabled?: boolean }`
- **今日种草 6 源清单**：默认开启 3（`rss-appinn` 小众软件、`rss-iplaysoft` 异次元、`src-sspai` 少数派），可选开启 3（`tg-widget` Widget、`tg-jianjiao` 秀儿科技、`rss-oschina` 开源中国）；已彻底裁撤 9 个旧源及全部 Docker/私服数据文件。
- `syncMeta`（仅预留，不导出任何密码或 Token）：`{ provider: "none" | "gist" | "webdav", lastSyncedAt: string | null }`

---

## 九、变更记录

- **2026-12-24（Polaris v0.3.0）**：移除全部 Docker / 私服容器数据文件与 `pipeline:docker`；发现源精简至 6 个并本地化全部图标；Bundle ID 改为 `app.polaris.ios` / `.ShareExtension`（`polaris://` 与 `newworld://` 双注册过渡）；本地存储迁移至 `polaris:*`；备份升级为 `version: 4` 并双读兼容旧版；`FavoriteSnapshot` 补齐 `iconUrl`/`version`/`stars`/`sizeBytes`/`updatedAt`/`author`/`repoUrl`/`isOfficial`。
- **2026-12-23（IPA MVP Stage 3）**：全部 31 个运行时 JSON 与数据管线（`scripts/pipeline/lib.mjs`、`sync-feed.mjs`）统一新增 `schemaVersion: 1`、`generatedAt` 及可选 `minAppVersion`；客户端增加非阻塞契约兼容校验（`SUPPORTED_SCHEMA_VERSION = 1`）。
