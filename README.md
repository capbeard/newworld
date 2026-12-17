# 新世界（New World）

口号：推开门，就是新世界。

本项目已接手并完成 **v3 产品与工程基线重构**，解决了早期构想中的所有 Schema 缺口、技术栈错位与合规隔离隐患。

## 仓库文档说明

| 文件 / 目录 | 作用 |
|---|---|
| [PLAN.md](PLAN.md) | 产品与工程方案 v3（定位、四页范围、混合数据架构、合规隔离、4 阶段 AI 协作路线图） |
| [DATA_CONTRACT.md](DATA_CONTRACT.md) | 数据契约 v2（`FeedItem`、`AppEntry`/`Channel`、`DockerProject`、`GuideDoc` 及收藏导出格式） |
| [GEMINI.md](GEMINI.md) | 项目开发与安全规范（Astro + React + TS、390px 移动端校验、六条合规红线） |
| `public/data/` | 运行时拉取的示例 JSON（`feed/latest.json`、`apps/ios.json`、`projects/docker.json`） |
| `src/content/guides/` | 构建期静态化的 Markdown 教程示例（保障 SEO 与 Telegram 转发 OG 预览卡） |
| `newworld-handoff.zip` | 初始交接包备份（只读保留） |

## 当前环境状态

- 已检测到：Windows、Node `v26.14.0`、npm `11.21.3`
- 待安装项：当前 PATH 未检测到 `git`（Stage 1~2 本地开发不影响；Stage 3 推送 GitHub 与部署 Cloudflare Workers 前安装即可）

## 如何继续推进

本项目按以下 4 个阶段由 AI 主导推进，你只需在每个阶段节点确认或补充素材：

1. **Stage 1（下一步）**：搭起 Astro + React + TS + Tailwind + PWA 骨架，完成「发现」信息流与「我的」收藏导入导出，并截图验收 390px 移动端深/浅色体验。
2. **Stage 2**：完成「iOS 工具」（精选层 / 全量折叠 / 用户自填源）与「搭建」（SSG 教程 + OG 绝对路径 + Docker 推荐卡），由你补充 2~3 篇真实飞牛/Emby 教程。
3. **Stage 3**：接入内容管线真实 JSON、配置独立 GitHub 与 Cloudflare 账号并部署上线，真机验证 iOS 主屏幕 PWA 与 Telegram 转发预览卡片。
4. **Stage 4**：发小范围社群测试，根据真实留存再决定是否增加 Telegram Bot 更新通知。
