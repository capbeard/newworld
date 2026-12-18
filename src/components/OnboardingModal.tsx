import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  ExternalLink,
  X
} from 'lucide-react';
import { sanitizeHttpsUrl } from '@/lib/url';
import type { OnboardingRecItem, SiteConfig } from '@/types/contract';

export type OnboardingFlow = 'appsIos' | 'appsAndroid' | 'selfhost';

interface Props {
  flow: OnboardingFlow;
  siteConfig: SiteConfig | null;
  onFinish: () => void;
  onSkip: () => void;
}

const FLOW_TITLES: Record<OnboardingFlow, string> = {
  appsIos: 'iOS 应用新手引导',
  appsAndroid: '安卓应用新手引导',
  selfhost: '私服容器新手引导'
};

function renderRecCard(rec: OnboardingRecItem) {
  const safeExternal = sanitizeHttpsUrl(rec.url);
  return (
    <div
      key={rec.id}
      className="rounded-xl border p-3 space-y-2 text-xs"
      style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="font-semibold leading-snug">{rec.title}</div>
        <span
          className="shrink-0 px-2 py-0.5 rounded-full border text-xs"
          style={{
            backgroundColor: 'var(--nw-gold-soft)',
            color: 'var(--nw-gold)',
            borderColor: 'var(--nw-gold-border)'
          }}
        >
          {rec.badge}
        </span>
      </div>

      <p className="leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
        {rec.summary}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <span
          className="px-2 py-0.5 rounded border"
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-text)'
          }}
        >
          参考价格：{rec.priceHint}
        </span>
        {rec.guideSlug && (
          <a
            href={`/guides/${rec.guideSlug}`}
            className="inline-flex items-center gap-1 underline underline-offset-4"
            style={{ color: 'var(--nw-text)' }}
          >
            <BookOpen size={11} />
            <span>查看教程</span>
          </a>
        )}
        {safeExternal && (
          <a
            href={safeExternal}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-4"
            style={{ color: 'var(--nw-text)' }}
          >
            <span>了解详情</span>
            <ExternalLink size={11} />
          </a>
        )}
      </div>

      <div
        className="flex items-start gap-1.5 pt-1 border-t leading-relaxed"
        style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
      >
        <AlertTriangle size={12} className="shrink-0 mt-0.5" style={{ color: 'var(--nw-gold)' }} />
        <span>{rec.riskNote}</span>
      </div>
    </div>
  );
}

export default function OnboardingModal({ flow, siteConfig, onFinish, onSkip }: Props) {
  const [step, setStep] = useState(0);
  const [iosBranch, setIosBranch] = useState<'cert-personal' | 'cert-freesign'>('cert-personal');
  const [serverBranch, setServerBranch] = useState<'srv-idle' | 'srv-nas' | 'srv-vps'>('srv-idle');

  const iosRecs = siteConfig?.onboardingRecs?.iosCert || [];
  const serverRecs = siteConfig?.onboardingRecs?.selfhostServer || [];

  const stepsMeta =
    flow === 'appsIos'
      ? [
          {
            title: '第 1 步 · 认识签名',
            desc: 'iPhone 对非 App Store 下载的开源应用（.ipa 文件）都有签名校验要求。把别人开源的好工具装进自己手机之前，只需给安装包贴上你自己的证书「通行证」，系统才会放行打开。'
          },
          {
            title: '第 2 步 · 购买签名或自签（二选一）',
            desc: '新手按预算和习惯二选一即可：想省心不限数量可了解个人证书；想零成本尝鲜可用免费自签方案。'
          },
          {
            title: '第 3 步 · 准备签名工具',
            desc: '选好证书方式后，在手机安装对应签名工具（如免费自签用 SideStore / AltStore，已有个人证书可用 Feather 等），下载完 .ipa 后导入工具就能签名安装。'
          },
          {
            title: '第 4 步 · 添加软件源并开始使用',
            desc: '「高星热门」整理了开源直链应用；「我的软件源」支持你手动粘贴 AltSource JSON 或 Telegram 频道动态。遇到 GitHub 下载慢，可在下载弹窗一键开启镜像加速。'
          }
        ]
      : flow === 'appsAndroid'
        ? [
            {
              title: '第 1 步 · 认识 APK 直装',
              desc: '安卓比 iOS 更自由：无需购买签名证书也不用每 7 天续签。本页收录的都是开源社区高星项目官方发布的 .apk 安装包，下载即装。'
            },
            {
              title: '第 2 步 · 允许安装未知来源应用',
              desc: '首次安装非应用商店的 APK 时，系统会提示「未知来源应用」风险拦截：前往系统设置给浏览器或文件管理器放行一次，并养成只认 GitHub 官方发布源的习惯。'
            },
            {
              title: '第 3 步 · 下载并追踪更新',
              desc: '在「高星热门」挑选工具点「获取」即可下载，下载后会自动进入你的本地收藏夹并记录版本，后续发新版会在收藏页提醒更新。'
            },
            {
              title: '第 4 步 · 添加软件源',
              desc: '除了站内高星榜单，切换到「我的软件源」还能自填 F-Droid 仓库 JSON（index-v2.json / index-v1.json）、新世界 JSON 或 Telegram 频道，打造自己的更新清单。'
            }
          ]
        : [
            {
              title: '第 1 步 · 认识私服与 Docker 容器',
              desc: 'Docker 就像标准集装箱：不管你想在家里搭 Emby 影院、Syncthing 私有同步盘还是智能家居中枢，每个服务打包在独立容器里，一条命令启动、随时清理不弄乱系统。'
            },
            {
              title: '第 2 步 · 选择一台服务器（三选一）',
              desc: '不一定要花钱买贵机器，按手头条件选一个最适合你的起点（所有推荐均标明参考价格与风险提示）：'
            },
            {
              title: '第 3 步 · 连接你的服务器',
              desc: '服务器准备好后，新手最省事的办法是直接复制提示词，让 AI 助手指导或帮你通过 SSH 连上机器完成 Docker 环境准备。'
            },
            {
              title: '第 4 步 · 部署第一个容器',
              desc: '回到私服页「双榜热门」或「精选」，展开任何项目卡片都能看到「AI 一句话部署词」、Compose 配置和避坑清单，复制给你的 AI 就能起步。'
            }
          ];

  const currentMeta = stepsMeta[step];
  const isLast = step === stepsMeta.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onSkip}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={FLOW_TITLES[flow]}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[86dvh] rounded-t-2xl sm:rounded-2xl border p-4 overflow-y-auto space-y-3.5 shadow-2xl"
        style={{
          backgroundColor: 'var(--nw-sheet-bg)',
          borderColor: 'var(--nw-border)',
          color: 'var(--nw-text)',
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        {/* 顶栏 */}
        <div
          className="flex items-center justify-between gap-2 pb-2.5 border-b"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Compass size={16} style={{ color: 'var(--nw-gold)' }} className="shrink-0" />
            <span className="text-sm font-semibold truncate">{FLOW_TITLES[flow]}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSkip}
              className="px-2.5 py-1 rounded-lg border text-xs"
              style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
            >
              跳过引导
            </button>
            <button
              type="button"
              aria-label="关闭引导"
              onClick={onSkip}
              className="p-1 rounded-lg border"
              style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* 进度条点 */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {stepsMeta.map((_, idx) => (
              <span
                key={idx}
                className="h-1.5 rounded-full transition-all"
                style={{
                  width: idx === step ? '1.5rem' : '0.45rem',
                  backgroundColor: idx <= step ? 'var(--nw-gold)' : 'var(--nw-border)'
                }}
              />
            ))}
          </div>
          <span style={{ color: 'var(--nw-muted)' }}>
            {step + 1} / {stepsMeta.length}
          </span>
        </div>

        {/* 步骤主体 */}
        <div className="space-y-3">
          <h3 className="text-base font-semibold leading-snug">{currentMeta.title}</h3>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
            {currentMeta.desc}
          </p>

          {/* iOS 第 2 步分流 + 证书推荐卡 */}
          {flow === 'appsIos' && step === 1 && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    { id: 'cert-personal', label: '购买个人证书' },
                    { id: 'cert-freesign', label: '免费自签方案' }
                  ] as const
                ).map((opt) => {
                  const active = iosBranch === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setIosBranch(opt.id)}
                      className="py-2 px-3 rounded-xl border font-medium transition-colors"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--nw-gold)',
                              color: 'var(--nw-gold-fg)',
                              borderColor: 'var(--nw-gold)'
                            }
                          : {
                              backgroundColor: 'var(--nw-surface)',
                              color: 'var(--nw-text)',
                              borderColor: 'var(--nw-border)'
                            }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {iosRecs
                .filter((r) => r.id === iosBranch)
                .map((rec) => renderRecCard(rec))}
            </div>
          )}

          {/* iOS 第 3 步教程入口 */}
          {flow === 'appsIos' && step === 2 && (
            <a
              href="/guides/ios-sideload-first-steps"
              className="flex items-center justify-between gap-2 p-3 rounded-xl border text-xs"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              <span className="inline-flex items-center gap-1.5 font-medium">
                <BookOpen size={13} style={{ color: 'var(--nw-gold)' }} />
                <span>配套教程：iOS 侧载第一步（从工具到装好软件）</span>
              </span>
              <ArrowRight size={13} style={{ color: 'var(--nw-muted)' }} />
            </a>
          )}

          {/* 私服第 2 步三选一 + 服务器推荐卡 */}
          {flow === 'selfhost' && step === 1 && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(
                  [
                    { id: 'srv-idle', label: '闲置电脑' },
                    { id: 'srv-nas', label: '成品 NAS' },
                    { id: 'srv-vps', label: '云端 VPS' }
                  ] as const
                ).map((opt) => {
                  const active = serverBranch === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setServerBranch(opt.id)}
                      className="py-2 px-2 rounded-xl border font-medium transition-colors truncate"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--nw-gold)',
                              color: 'var(--nw-gold-fg)',
                              borderColor: 'var(--nw-gold)'
                            }
                          : {
                              backgroundColor: 'var(--nw-surface)',
                              color: 'var(--nw-text)',
                              borderColor: 'var(--nw-border)'
                            }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {serverRecs
                .filter((r) => r.id === serverBranch)
                .map((rec) => renderRecCard(rec))}
            </div>
          )}

          {/* 私服第 3 步 AI 连接服务器教程 */}
          {flow === 'selfhost' && step === 2 && (
            <a
              href="/guides/ai-connect-server"
              className="flex items-center justify-between gap-2 p-3 rounded-xl border text-xs"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              <span className="inline-flex items-center gap-1.5 font-medium">
                <BookOpen size={13} style={{ color: 'var(--nw-gold)' }} />
                <span>查看教程：用 AI 助手连接并初始化服务器</span>
              </span>
              <ArrowRight size={13} style={{ color: 'var(--nw-muted)' }} />
            </a>
          )}
        </div>

        {/* 底部翻页操作 */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--nw-border)' }}>
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-medium disabled:opacity-40"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            <ArrowLeft size={13} />
            <span>上一步</span>
          </button>

          {!isLast ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(stepsMeta.length - 1, s + 1))}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl font-semibold"
              style={{
                backgroundColor: 'var(--nw-gold)',
                color: 'var(--nw-gold-fg)'
              }}
            >
              <span>下一步</span>
              <ArrowRight size={13} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onFinish}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl font-semibold"
              style={{
                backgroundColor: 'var(--nw-gold)',
                color: 'var(--nw-gold-fg)'
              }}
            >
              <Check size={13} />
              <span>完成并开始使用</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
