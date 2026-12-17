# 新世界 — 数据契约 v1

前端与内容管线只通过本契约耦合。字段变更必须先改本文档并升版本号。

## 文件布局

```text
data/
  feed/latest.json        近 14 天信息流（滚动更新）
  feed/archive/2026-12.json  按月归档（同 FeedItem 结构）
  apps/ios.json           iOS 应用聚合索引
  guides/*.md             教程（frontmatter + Markdown 正文）
```

所有 JSON 顶层结构：`{ "version": 1, "updatedAt": "ISO8601", "items": [...] }`
时间一律 ISO 8601 UTC（如 `2026-12-17T10:00:00Z`），前端负责本地化显示。

## FeedItem（信息流条目）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| id | string | 是 | 稳定唯一 ID，管线生成，前端只读 |
| category | enum | 是 | `media` 影视 / `selfhost` 自建 / `proxy` 代理 / `sideload` 侧载 / `game` 游戏 / `ai` AI（可选订阅） |
| title | string | 是 | 标题，大白话 |
| summary | string | 是 | 一句话摘要，60 字内 |
| sourceName | string | 是 | 来源名（如频道名、GitHub 仓库） |
| sourceUrl | string | 是 | 原帖/原文链接，只做跳转 |
| publishedAt | string | 是 | 发布时间 ISO 8601 |
| imageUrl | string | 否 | 配图直链，无图不填 |
| tags | string[] | 否 | 自由标签 |
| guideId | string | 否 | 关联教程 slug，详情页显示「怎么搭」入口 |
| appId | string | 否 | 关联 AppEntry.canonicalId，详情页显示下载入口 |

去重与聚合在管线侧完成，前端拿到即展示，不做二次合并。

## AppEntry（iOS 应用）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| canonicalId | string | 是 | 跨渠道统一 ID（管线维护映射表，改包/多开各自独立） |
| name | string | 是 | 应用名 |
| bundleId | string | 否 | 已知时填写 |
| iconUrl | string | 否 | 图标直链 |
| summary | string | 是 | 一句话用途，大白话 |
| category | enum | 是 | `media` / `tool` / `game` / `proxy` / `other` |
| featured | boolean | 是 | 是否进小白精选层（人工审核后置 true） |
| guideId | string | 否 | 签名/使用引导教程 slug，精选层必填 |
| channels | Channel[] | 是 | 下载渠道，至少 1 个 |

### Channel（下载渠道）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| kind | enum | 是 | `official` 官方直链 / `altsource` AltSource 源 / `post` 社区帖跳转 |
| label | string | 是 | 渠道名（如 GitHub Releases、频道名） |
| url | string | 是 | 直链或帖子链接 |
| version | string | 否 | 该渠道版本号（归一化后） |
| sizeBytes | number | 否 | 安装包大小 |
| sha256 | string | 否 | 哈希（仅证明完整性，不代表安全） |
| lastCheckedAt | string | 是 | 最近可访问检查时间 |

规则：
- 默认推荐渠道：`official` 优先，其次 `altsource`，`post` 只作跳转不提供一键转入
- 前端只展示客观标注（kind、lastCheckedAt），不生成「安全/可信」徽章
- 内置索引只允许 `official` 与合规 `altsource`；第三方社区源走用户自填订阅，不进本文件

## GuideDoc（教程，Markdown frontmatter）

```yaml
---
slug: fnos-emby-home-theater
title: 飞牛 + Emby 家庭影院全流程
summary: 一句话说明能得到什么
category: selfhost        # media/selfhost/proxy/sideload/game
difficulty: 2             # 1 入门 2 进阶 3 硬核
minutes: 60               # 预计耗时
updatedAt: 2026-12-17
cover: /images/guides/fnos-emby.jpg
---
正文 Markdown，步骤编号，命令与 compose 用代码块并支持一键复制。
```

教程页必须输出完整 OG 标签（title/description/cover），保证 Telegram 转发预览卡片。

## 收藏导出格式（前端本地）

```json
{ "version": 1, "exportedAt": "ISO8601",
  "favorites": [{ "type": "feed|app|guide", "id": "...", "savedAt": "ISO8601" }],
  "followedCategories": ["media", "sideload"] }
```

导入时校验 version，未知字段忽略，缺失字段用默认值，不报错崩溃。

## DockerEntry（搭建页项目卡，data/apps/docker.json）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| id | string | 是 | 稳定 ID |
| name | string | 是 | 项目名 |
| summary | string | 是 | 一句话用途 |
| scene | enum | 是 | media/proxy/download/ai/other |
| difficulty | number | 是 | 1 入门 2 进阶 3 硬核 |
| repoUrl | string | 否 | 官方仓库/官网，只做跳转 |
| stars | number | 否 | GitHub 星标，管线自动更新 |
| lastReleaseAt | string | 否 | 最近发布，管线自动更新 |
