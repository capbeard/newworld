# AGENTS.md — Polaris 多 Agent 协作契约

本项目采用「总控大脑 + 双执行端（反重力 / Muse AI）」协作模式。所有进入本仓库的 AI 代理在动手前**必须**先阅读并遵守本契约。

## 1. 角色分工与不可逾越的边界

### 总控大脑（产品总监 & 首席架构审查，由仓库主人转发指令与回执）
- 负责产品边界拍板、视觉定调、跨端深度代码审计、高质量静态内容/文案资产及最终验收。
- 所有重大改动、产品定位调整或红线豁免，必须经总控大脑确认后执行。

### 反重力（Antigravity · 主程工程师）
- **职责范围**：`src/` 前端组件与交互、`scripts/` 数据管线与单测、`.github/workflows/` CI/CD、`ios/` 原生工程配置、`public/icons/` 与构建验证（`npm run build` / `npm test`）。
- **严禁越界**：
  - 严禁擅自修改已拍板的产品红线（如：保持 ATS 开启以支持局域网/Tailscale `http://` 源；保持 iOS 卡片主转签按钮为第一 CTA；保持零后端纯静态架构；滚动卡片严禁加 `backdrop-filter`）。
  - 严禁未经总控大脑要求，擅自做“洁癖式”千行组件大重构或引入重型生产依赖。

### Muse AI（仓库管家 · Release Ops）
- **职责范围**：GitHub Release 运维（打 annotated tag `ipa-v*`、`gh release edit`、监控 Actions / Workers Builds 绿灯、核对附件与 SHA-256）、`docs/` 账本同步（`STATE.md` / `DECISIONS.md` / `HANDOFF.md`）、`README.md` 门面与预览图维护、根目录旧文档归档。
- **严禁越界**：
  - **严禁直接修改 `src/`、`ios/`、`scripts/`、`.github/`、`package.json` 等核心代码与工程配置**。
  - 若在体验或巡检中发现代码/体验问题，仅在回执中「发现与建议」栏提报，交由总控大脑核验后再派发给反重力，不得越权直接改代码。

## 2. 防冲突铁律（必做）
1. **动手前先拉最新**：任何一方提交前，必须先执行 `git pull --rebase origin main`（或基于远端最新 `main` 操作），避免与另一方的提交冲突。
2. **单次单责**：反重力提交代码时不同时大改 `README.md` 排版；Muse AI 整理文档时不触碰代码与依赖文件。
3. **禁止误提交本地私密/临时文件**：严禁提交任何 `.sgmodule`、`.apk`、`.zip`、Token 或私有源地址。

## 3. 统一交付回执模板（强制）
每次任务完成后，**必须在回复末尾输出以下结构化回执**（供仓库主人直接原样复制转发给总控大脑验收）：

```text
[Polaris 交付回执]
- 执行角色：反重力 / Muse AI
- 分支与提交：main @ <commit_hash>（如有 Tag/Release 请附链接）
- 实际改动文件：
  - path/to/file1（简述改动）
  - path/to/file2（简述改动）
- 验证结果：npm run build / npm test / Workers Builds / Actions 状态
- 发现与建议（仅提报、未擅改）：无 / <具体事实与文件路径>
- 下一步建议：交由总控大脑验收 / 交由 Muse AI 打标 / 交由反重力开发
```
