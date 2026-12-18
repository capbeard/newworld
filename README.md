# 新世界（New World）

口号：推开门，就是新世界。  
定位：先发现好东西，再照着一步步搭出来（发现 → 应用 → 私服 → 我的）。

## 技术架构

- **前端**：Astro 5 + React 19 + TypeScript（`strict: true`）+ Tailwind CSS v4 + `lucide-react` + PWA
- **部署**：Cloudflare Workers (Static Assets)，纯静态架构无服务端数据库、无服务端代理
- **开源解耦配置**：[public/data/config/site.json](public/data/config/site.json)（品牌文案、站长展示名、镜像列表、引导推荐位、配套服务参考、Telegram Bot 句柄与合规说明）
- **数据契约**：[DATA_CONTRACT.md](DATA_CONTRACT.md)（v3 规范 + `canonicalId` 统一命名空间）

## 本地开发与构建

```bash
npm install
npm run dev      # 本地预览
npm run build    # 类型检查 + 静态构建
```

## 开源内容管线（Stage C）

零第三方依赖的 Node ESM 管线位于 `scripts/pipeline/`：

| 命令 | 说明 |
|---|---|
| `npm run pipeline:docker` | 同步 GitHub 星标 / Release 与 Docker Hub 拉取量至 `apps/docker.json` 与 `projects/docker.json` |
| `npm run pipeline:android` | 同步安卓高星开源项目与最新 `.apk` 直链至 `apps/android.json`（强制 `featured: false`） |
| `npm run pipeline:feed` | 抓取已启用且去广告过滤的频道摘要，自动去重并按月归档 |
| `npm run pipeline:notify` | 读取环境变量对比版本变化并触发 Telegram Bot 推送（无 Token 自动跳过） |
| `npm run pipeline:sync` | 串行执行以上全部管线任务 |

### 自部署与定时同步说明

1. 修改 `public/data/config/site.json` 即可替换为你的站点品牌与展示名，无需改源码。
2. 编辑 `scripts/pipeline/sources.config.json` 配置容器、安卓清单与确认后的 Telegram 频道句柄（默认 `enabled: false`）。
3. 在 GitHub 仓库配置 **Variables**: `ENABLE_PIPELINE=true`，按需配置 **Secrets**: `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`，即可启用 `.github/workflows/sync-data.yml` 定时自动更新。
