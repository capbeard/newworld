# 新世界 IPA MVP 规格交接稿

日期：2026-12-23
状态：站长已拍板开干，技术路线选 Capacitor 9。本稿为实施唯一规格；与旧 HANDOFF 冲突处以本稿 + DECISIONS 最新条目为准。
执行：Antigravity 实施，Muse 验收，站长拍板。

## 0. 现状基线（开工前已核，勿重做）

- 线上 PWA v4.3.0，底栏五页：发现 → 应用 → 私服 → 收藏 → 设置；Astro + React，Cloudflare Workers 静态部署 https://newworld.finn199502.workers.dev
- 数据管线 GitHub Actions 定时抓取提交 `public/data/**`（ios/android/docker 的 index+notes 拆分、feed/latest.json 等），Cloudflare 自动部署；2026-12-22 已修复步间隔离，单源失败复用缓存、Telegram notify best-effort
- 已有能力直接复用：自定义源、收藏与 downloadedVersion 可更新对比、一键转 LCSign（`loadcontroller://import?url=&name=`，仅 iOS .ipa）、镜像测速、新手引导站内弹窗
- 待清尾巴（并行，不阻塞本稿）：Bot 假绑定删除待构建复验、Telegram 频道推送 403、新手弹窗首访自动弹出待清缓存复测、12-25 首周数据分析

## 1. 定位

- **PWA = 获客入口**：链接打开即用，负责拉新与新手引导，不停、不降级
- **IPA = 留存形态**：给已会签名、已收藏应用的进阶用户，负责回访
- 悖论须认清：目标用户是小白，装 IPA 先要会签名，所以 IPA 不替代 PWA、不做唯一分发
- 不上 App Store / TestFlight：核心功能是提供其他应用下载，审核指南 2.5.2 大概率拦截；IPA 自签分发为正道，不为审核阉割功能
- 先套壳验证留存，数据成立再谈 SwiftUI 原生重写；不成立停在套壳版

## 2. 技术路线（已拍板）

- **Capacitor 9**，iOS 工程 SwiftUI 入口、依赖只用 SPM；不用旧版 UIKit 入口 + CocoaPods，避免日后迁移
- 复用现有 Astro 构建产物套壳，一套代码双形态（PWA / IPA），禁止为 IPA 分叉一份前端
- 原生能力经 Capacitor 插件或自写薄插件接入，Web 层做能力探测：有能力启用、无能力静默降级，界面不报错、不留死入口
- 最低系统版本跟随 Capacitor 9 要求，在 STATE 记录实际值

## 3. MVP 范围（只做这些）

### 3.1 套壳五页
- 发现 / 应用 / 私服 / 收藏 / 设置五页与 PWA 同功能同数据，390px 零横向溢出
- 底栏、安全区、状态栏样式适配原生壳；外链（原帖、仓库、Docker Hub）用系统浏览器打开，不困在 WebView
- 本地数据（收藏、自定义源、偏好、downloadedVersion）与 PWA 同结构，支持导出/导入 JSON 互通

### 3.2 离线缓存
- 首启在线拉取后，断网可打开五页并浏览最近一次数据（目录 index、feed、收藏）
- 数据缓存策略：Network-First + 缓存兜底；图标/头像 Cache-First 有限容量（沿用现有 120 条 FIFO 思路）
- 离线状态有明确轻提示，恢复网络自动刷新；缓存带数据时间戳，过期不冒充最新

### 3.3 本地通知查收藏更新
- 后台/启动时比对收藏应用与私服容器的 downloadedVersion / 已知版本与目录最新版，有更新发**本地通知**，点开直达收藏页待更新筛选
- 检查频率克制（启动时 + 每日最多一次后台检查），同版本不重复通知；设置页可关
- 这是 MVP 的更新提醒主线，不依赖 APNs

### 3.4 一键转 LCSign
- 沿用现有协议：仅 iOS `.ipa` 直链拼 `loadcontroller://import?url=<encoded>&name=<file>`，无 sha256 省略
- 未装 LCSign 时点击无响应须有回退：复制直链 + 一句说明，不留死按钮
- 下载/转 LCSign 后自动收藏并记录 downloadedVersion，与 PWA 行为一致

### 3.5 分享扩展导入源
- iOS 分享扩展：从 Safari/其他 App 分享 AltSource/LCSign JSON 源链接到新世界，解析后预览源内应用，确认后加入自定义源
- 只接受用户主动分享的源链接；解析失败给人话报错，不写入坏数据
- 扩展与主 App 数据互通若依赖 App Group 且签名证书无此能力，降级为：扩展把链接经 URL Scheme 传主 App 完成导入，不阻塞 MVP

### 3.6 推送 / iCloud（能力探测，静默降级）
- 真推送（APNs）与 iCloud 同步依赖签名团队与证书能力（App Group / iCloud 容器），自签用户多数落不了地，**不作 MVP 卖点、不承诺**
- 实现为可选层：探测到能力才启用入口；无能力完全隐藏，不显示「未绑定」之类假状态（假绑定教训）
- 收藏同步 MVP 只做本地 + 导出/导入 JSON；Gist/WebDAV/iCloud 按既有路线后期再议

## 4. 不做清单（本轮明确不做）

- SwiftUI 全原生重写、液态玻璃原生精装（留存验证后再议）
- App Store / TestFlight 上架适配与功能阉割
- 自有后端、账号系统、服务端存用户数据
- APNs 真推送服务端、iCloud 同步（仅能力探测占位，见 3.6）
- 安卓原生包（安卓继续 PWA；数据契约 platform 字段保留扩展位）
- 对比度 / 浅色 / 无障碍专项（站长已明确暂缓，不顺手改）
- 新增数据源、改发现页来源名单、恢复已删功能（隐藏、功能增强、TG 频道源、capbeard 精选等已废弃项一律不回潮）
- 私有源预置：TeleStore 合并源等 Tailscale 私有地址永不写入公开配置

## 5. 数据 JSON 契约版本化

- 现有 `public/data/**` 为 PWA 与 IPA 共用数据源，IPA 不另建数据管线
- 每个数据文件顶层加契约字段：`schemaVersion`（整数，首版 1）、`generatedAt`（ISO 时间）、`minAppVersion`（可选，旧客户端不兼容时提示更新）
- 兼容规则：新增字段不升大版本；删字段/改语义升 `schemaVersion`，且管线至少保留上一版文件一个发布周期
- 客户端解析须容错：未知字段忽略、缺字段走现有回退（如 index 失败回退全量 JSON），契约版本高于客户端支持上限时提示更新而非白屏
- 管线改动同步更新 `DATA_CONTRACT.md`，写清每文件 schemaVersion 与字段增删记录
- canonical id 沿用现有统一标识，收藏/下载/更新对比跨 PWA 与 IPA 对得上同一条目

## 6. 分支与目录

- 分支：`feat/ipa-mvp`，从 main 拉；PWA 线上发布不受影响，合并前 Muse 验收
- 目录（新增，不动现有结构）：
  - `capacitor.config.ts`（仓库根）
  - `ios/`（Capacitor 生成的 iOS 工程，SPM 依赖）
  - `src/lib/native/`（能力探测与原生桥封装：通知、分享导入、LCSign 回退、离线状态）
  - `.github/workflows/build-ipa.yml`（见第 7 节）
  - `docs/IPA-MVP.md`（本稿入仓版）
- Web 构建产物目录与 Capacitor `webDir` 对齐 Astro 输出，不复制一份前端源码
- 图标用现有集装箱+玻璃方块，生成 iOS 全尺寸；Bundle ID 用可被用户证书改写的常规值并在 README/STATE 注明，签名时允许改 Bundle ID（显式 App ID 证书场景）

## 7. Actions 出未签名 IPA

- workflow `build-ipa.yml`：`workflow_dispatch` 手动触发 + 打 tag 触发，不随数据管线每小时跑
- macOS runner：装依赖 → Web 构建 → `cap sync ios` → `xcodebuild` 无签名构建（`CODE_SIGNING_ALLOWED=NO`）→ 打包未签名 `.ipa`
- 产物：GitHub Release 附件（tag 如 `ipa-v0.1.0`）+ Actions artifact 双留；Release 说明写清版本、变更、签名方法（LCSign 导入、Bundle ID 可改、移除 Embedded 说明）
- 同步把新世界自身条目更新进站长 LCSign 源（ipa-source）吃自己的狗粮，版本与 Release 对齐
- 构建失败不影响数据管线与 PWA 部署，三个 workflow 互不阻塞

## 8. 验收清单（Muse 逐项核，Antigravity 自测后报）

构建与安装：
- [ ] Actions 成功产出未签名 IPA，Release 可下载，版本号与 tag 一致
- [ ] 站长用 LCSign 签名安装成功（含改 Bundle ID 场景），冷启动无白屏

功能：
- [ ] 五页与 PWA 同数据同功能，390px 零溢出，外链走系统浏览器
- [ ] 断网可浏览最近数据并有离线提示，恢复网络自动刷新
- [ ] 收藏有新版时本地通知触发一次、点开直达待更新筛选；同版本不重复；设置可关
- [ ] 一键转 LCSign 成功导入；未装 LCSign 时有复制直链回退
- [ ] 分享扩展导入一个真实 JSON 源成功并出应用列表；坏链接报错不写坏数据
- [ ] 收藏/自定义源导出 JSON 可导入 PWA，反之亦然
- [ ] 无推送/iCloud 能力时界面无假入口、无报错（静默降级实证）

数据与回归：
- [ ] 数据文件带 schemaVersion/generatedAt，旧 PWA 读新数据不破
- [ ] PWA 线上五页、管线、频道推送现状无回归
- [ ] 零 emoji 配置/命名，零私有源地址入仓，合规红线（只官方直链、社区源自填、TG 只跳原帖）不变

## 9. 留存指标（决定是否精装）

小范围发布（GitHub Release + 站长 LCSign 源）后观察，口径先定、数据后看：

- **7 日 / 30 日留存**：IPA 装机用户回访率，对比 PWA 同期回访（CF Web Analytics）
- **更新采纳率**：新版 IPA 发布 7 天内升级比例（Release 下载量 + 源内版本分布估算）
- **收藏更新触达**：本地通知开启率、通知点击回访占比
- **支持成本**：每装机签名/安装问题数（群反馈计数）
- 判定：IPA 留存明显高于 PWA 且支持成本可控 → 立项原生精装（液态玻璃等）；不成立 → 停在套壳版维护，资源回内容与管线
- 12-25 首周 PWA 数据先作基线存档，IPA 数据与之同口径对比

## 10. 协作与回写

- 开工前拉最新读 docs/DECISIONS.md、STATE.md 与本稿；完工更新 STATE，新决定追加 DECISIONS（只增不删）
- 分段交付：脚手架可装 → 离线+通知 → 分享扩展+契约版本化 → Release 出包；每段报验收再进下一段
- 本稿未尽事项先问站长，不自行扩范围；与已废弃决定冲突的建议直接丢弃
