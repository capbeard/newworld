# 新世界（New World）— 数据契约 v2

本文档是前端与内容管线的唯一耦合面。任何字段增删或枚举修改，必须先更新本契约并同步升级版本号，禁止前端或管线私自改动结构。

## 一、目录结构与加载方式

### 1. 运行时拉取数据（JSON）
基准路径由环境变量 `PUBLIC_DATA_BASE_URL` 控制（本地开发默认 `/data`，对应 `public/data/`；线上可指向独立 R2 公开桶或静态数据域名）：

```text
<PUBLIC_DATA_BASE_URL>/
  feed/
    latest.json              # 近 14 天滚动信息流
    archive/
      YYYY-MM.json           # 按月归档（同 FeedItem 结构）
  apps/
    ios.json                 # iOS 应用聚合索引
  projects/
    docker.json              # Docker 推荐项目列表
```

### 2. 构建期静态内容（Markdown）
由 Astro Content Collections 在构建时编译为静态 HTML，保障 SEO 与 Telegram 转发 OG 卡片：

```text
src/content/guides/
  <slug>.md                  # 教程文档（frontmatter + Markdown 正文）
```

### 3. 通用约定
- 所有时间字段一律使用 **ISO 8601 UTC**（如 `2026-12-17T10:00:00Z`），前端按用户时区本地化渲染。
- 所有外链 URL 必须以 `https://` 开头；不合法的 URL 在管线侧剔除，前端二次校验并拦截非 `https:` 协议。
- 通用顶层 JSON 包装格式：

```json
{
  "version": 2,
  "updatedAt": "2026-12-17T10:00:00Z",
  "items": []
}
```

- `feed/latest.json` 顶层额外包含 `"archives": ["2026-12", ...]`（按时间倒序排列），供前端按需加载历史月份归档，不依赖目录枚举。
- `feed/archive/YYYY-MM.json` 顶层额外包含 `"month": "YYYY-MM"`。

---

## 二、分类枚举与前端映射

### 1. 主内容分类（适用于 `FeedItem`、`GuideDoc`、`DockerProject`）

| 枚举值 | 中文名 | 建议色相语义 | 默认在「发现」展示 |
|---|---|---|---|
| `media` | 影视 | 紫色（`#a855f7`） | 是 |
| `selfhost` | 自建 | 蓝色（`#3b82f6`） | 是 |
| `proxy` | 代理 | 青色（`#06b6d4`） | 是 |
| `sideload` | 侧载 | 橙色（`#f97316`） | 是 |
| `game` | 游戏 | 绿色（`#22c55e`） | 是 |
| `ai` | AI | 靛蓝（`#6366f1`） | 否（仅 `FeedItem` 支持，用户在「我的」开启后显示） |

### 2. iOS 应用分类（适用于 `AppEntry`）

| 枚举值 | 中文名 | 建议色相语义 |
|---|---|---|
| `media` | 影音 | 紫色（`#a855f7`） |
| `tool` | 工具 | 蓝色（`#3b82f6`） |
| `proxy` | 网络工具 | 青色（`#06b6d4`） |
| `game` | 游戏 | 绿色（`#22c55e`） |
| `other` | 其他 | 灰蓝（`#64748b`） |

---

## 三、`FeedItem`（信息流条目）

位于 `feed/latest.json` 与 `feed/archive/YYYY-MM.json` 的 `items[]` 中：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | `string` | 是 | 稳定唯一 ID，管线生成，跨天保持不变 |
| `category` | `FeedCategory` | 是 | `media` / `selfhost` / `proxy` / `sideload` / `game` / `ai` |
| `title` | `string` | 是 | 标题，大白话 |
| `summary` | `string` | 是 | 一句话摘要，建议 60 字以内 |
| `detail` | `string` | 否 | 详情页补充要点（纯文本简述，严禁搬运侵权或长篇原文） |
| `sources` | `FeedSource[]` | 是 | 来源列表，至少 1 项；`sources[0]` 为主来源，支持同事件多来源聚合 |
| `publishedAt` | `string` | 是 | 发布时间（ISO 8601 UTC） |
| `imageUrl` | `string` | 否 | 稳定图床直链；若无稳定图床则省略（禁用会过期的 TG CDN 临时图链） |
| `tags` | `string[]` | 否 | 辅助标签（建议最多 3 个） |
| `guideSlug` | `string` | 否 | 关联教程文件名 slug，存在时详情页显示「怎么搭」入口 |
| `appId` | `string` | 否 | 关联 `AppEntry.canonicalId`，存在时详情页显示「去下载」入口 |

### `FeedSource` 结构

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | `string` | 否 | 稳定来源标识，预留给后续细粒度订阅 |
| `name` | `string` | 是 | 来源展示名（如 GitHub 仓库名、频道名） |
| `url` | `string` | 是 | 原文/原帖跳转链接（`https:`） |

去重、广告过滤与同一事件合并均在内容管线侧完成，前端拿到即渲染。

---

## 四、`AppEntry` 与 `Channel`（iOS 应用）

位于 `apps/ios.json` 的 `items[]` 中：

### `AppEntry` 结构

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `canonicalId` | `string` | 是 | 跨渠道统一 ID（管线维护映射表；多开或独立分支单独编号） |
| `name` | `string` | 是 | 应用名称 |
| `bundleId` | `string` | 否 | iOS Bundle ID，已知时填写 |
| `iconUrl` | `string` | 否 | 应用图标直链（`https:`） |
| `summary` | `string` | 是 | 一句话用途说明，大白话 |
| `category` | `AppCategory` | 是 | `media` / `tool` / `proxy` / `game` / `other` |
| `featured` | `boolean` | 是 | 是否进入「小白精选层」（人工确认官方源与引导后置 `true`） |
| `minIosVersion` | `string` | 否 | 最低系统版本要求（如 `"15.0"`） |
| `requiresComputer` | `boolean` | 否 | 是否需要电脑辅助安装/激活 |
| `guideSlug` | `string` | 条件必填 | 关联签名或使用引导教程 slug；`featured === true` 时必填 |
| `channels` | `Channel[]` | 是 | 渠道列表，至少 1 项；**必须由管线完成排序**，`channels[0]` 即默认推荐 |

### `Channel` 结构

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `kind` | `"official" \| "altsource" \| "post"` | 是 | `official` 官方发布；`altsource` 合规源；`post` 社区帖跳转 |
| `action` | `"ipa" \| "repo" \| "page"` | 是 | `ipa`：`.ipa` 直链，可转入签名；`repo`：标准 AltSource JSON 地址，可复制/导入；`page`：网页或 TG 帖子，仅外部跳转 |
| `label` | `string` | 是 | 渠道展示名（如 `GitHub Releases`、`官方 AltSource`、`TG 发布频道`） |
| `url` | `string` | 是 | 实际跳转或下载地址（必须 `https:`） |
| `releaseUrl` | `string` | 否 | 更新日志或仓库 Release 网页链接（当 `url` 为 `.ipa` 直链时推荐填写） |
| `version` | `string` | 否 | 归一化后的版本号（如 `0.6.2`） |
| `releasedAt` | `string` | 否 | 该版本实际发布时间（ISO 8601 UTC） |
| `sizeBytes` | `number` | 否 | 文件体积（字节） |
| `sha256` | `string` | 否 | 校验哈希（仅证明文件完整性，不代表安全性） |
| `lastCheckedAt` | `string` | 是 | 最近一次可用性检查时间（ISO 8601 UTC） |
| `status` | `"ok" \| "broken" \| "unknown"` | 是 | 链接检测状态；管线默认剔除 `broken`，若保留须排到末尾并由前端禁用一键转入 |

### `AppEntry` 硬性合规规则
1. 内置 `apps/ios.json` 中的 `altsource` 仅限**开发者官方维护源或纯开源软件源**，严禁收录含破解、脱壳、去广告注入的第三方源。
2. `kind === "post"` 时，`action` 必须为 `"page"`，前端只提供原帖跳转，不提供一键转入签名。
3. 前端只能展示客观事实标签（如「官方发布」「AltSource 源」「社区帖」「最近检查：2 小时前」），**禁止**生成「安全」「无毒」「官方认证」等担保性文案。

---

## 五、`DockerProject`（Docker 项目推荐卡）

位于 `projects/docker.json` 的 `items[]` 中：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | `string` | 是 | 稳定唯一 ID（如 `emby`、`lucky`） |
| `name` | `string` | 是 | 项目名称 |
| `summary` | `string` | 是 | 一句话用途，大白话 |
| `category` | `ProjectCategory` | 是 | `media` / `selfhost` / `proxy` / `sideload` / `game` |
| `difficulty` | `1 \| 2 \| 3` | 是 | `1` 入门、`2` 进阶、`3` 硬核 |
| `hardware` | `string` | 是 | 硬件与环境门槛（如 `x86/ARM64，内存 >= 1GB`） |
| `repoUrl` | `string` | 是 | 官方项目或文档主页（`https:`） |
| `compose` | `string` | 是 | 可一键复制的最小可用 `docker-compose.yml` 片段 |
| `aiPrompt` | `string` | 是 | 一句话部署 AI 提示词（含环境询问、官方镜像、避坑约束与验证要求） |
| `pitfalls` | `string[]` | 是 | 避坑清单（至少 1 条） |
| `guideSlug` | `string` | 否 | 关联完整实战教程 slug |
| `updatedAt` | `string` | 是 | 最近核验更新时间（ISO 8601 UTC） |

---

## 六、`GuideDoc`（教程，Markdown Frontmatter）

位于 `src/content/guides/<slug>.md`（`slug` 取不含后缀的文件名）：

```yaml
---
title: 飞牛 + Emby 家庭影院全流程
summary: 用飞牛 NAS 和 Emby 搭一套随时随地看片的家庭影院，并安全分享给朋友。
category: selfhost        # media | selfhost | proxy | sideload | game
difficulty: 2             # 1 入门 | 2 进阶 | 3 硬核
minutes: 45               # 预计耗时（分钟）
updatedAt: 2026-12-17     # YYYY-MM-DD
cover: /images/guides/fnos-emby.jpg   # 站内相对路径（可暂用统一占位图）
aiPrompt: "请帮我按飞牛 NAS + Emby 家庭影院流程部署..." # 可选，供一键复制给 AI 助手
tags: ["飞牛", "Emby", "Docker"]       # 可选
featured: true                         # 可选，是否置顶推荐
---
正文使用标准 Markdown，步骤清晰编号，命令与 compose 使用围栏代码块（支持一键复制）。
```

**OG 标签要求**：每个教程页的 `<head>` 必须输出完整 `og:title`、`og:description`、`og:image`、`og:url` 及 `twitter:card="summary_large_image"`；其中 `og:image` 必须使用 Astro `site` 配置拼出**完整绝对 URL**，确保 Telegram 转发能正确渲染封面预览卡片。

---

## 七、前端本地存储与导入导出格式（`version: 2`）

localStorage 键名统一带版本前缀：`nw:favorites:v2`、`nw:prefs:v2`、`nw:custom-sources:v2`。

导出 JSON 格式：

```json
{
  "version": 2,
  "exportedAt": "2026-12-17T10:00:00Z",
  "favorites": [
    {
      "type": "feed",
      "id": "feed-emby-fnos-guide",
      "savedAt": "2026-12-17T10:00:00Z",
      "snapshot": {
        "title": "飞牛 + Emby 家庭影院全流程整理",
        "summary": "包含 Docker 部署、115 直连思路与外网安全访问清单。",
        "category": "selfhost",
        "url": "https://example.com/guide",
        "archiveMonth": "2026-12"
      }
    }
  ],
  "followedCategories": ["media", "selfhost", "proxy", "sideload", "game"],
  "customSources": [
    {
      "id": "src-1734429600",
      "name": "我的社区订阅源",
      "url": "https://example.com/source.json",
      "addedAt": "2026-12-17T10:00:00Z"
    }
  ]
}
```

导入容错规则：
1. 校验 `version`（同时向后兼容读取 `version: 1` 文件并自动补全缺失字段）。
2. 忽略未知字段；缺失字段填充默认值。
3. 所有导入的 `url` 必须校验 `https:` 协议；非法 URL 条目自动过滤并向用户提示，绝不崩溃或覆写错误数据。
