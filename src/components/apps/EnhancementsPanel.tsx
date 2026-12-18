import { useMemo, useState } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import CuratedServicesSection from '@/components/CuratedServicesSection';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  ENHANCEMENT_GROUP_LABELS,
  ENHANCEMENT_KIND_LABELS,
  type EnhancementEntry,
  type EnhancementGroup,
  type SiteConfig
} from '@/types/contract';

interface Props {
  enhancements: EnhancementEntry[];
  siteConfig: SiteConfig | null;
  onCopy: (text: string, msg: string) => void;
}

export default function EnhancementsPanel({ enhancements, siteConfig, onCopy }: Props) {
  const [enhGroup, setEnhGroup] = useState<'all' | EnhancementGroup>('all');

  const visibleEnhancements = useMemo(() => {
    if (enhGroup === 'all') return enhancements;
    return enhancements.filter((e) => (e.group || 'script-repo') === enhGroup);
  }, [enhancements, enhGroup]);

  return (
    <div className="space-y-3">
      <div
        className="rounded-2xl border p-3.5 text-xs leading-relaxed space-y-1"
        style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
      >
        <div className="font-semibold">使用前提与合规说明</div>
        <p style={{ color: 'var(--nw-muted)' }}>
          需先安装 Surge / Loon / Quantumult X 等代理工具。本区仅收录开源明文的签到自动化、去广告规则与网络优化模块（绝不收录会员解锁或破解脚本），导入前请先查看开源源码，不作安全担保。
        </p>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto nw-scroll-hide">
        {(
          [
            { id: 'all', label: '全部模块' },
            { id: 'script-repo', label: ENHANCEMENT_GROUP_LABELS['script-repo'] },
            { id: 'net-aggregate', label: ENHANCEMENT_GROUP_LABELS['net-aggregate'] }
          ] as const
        ).map((grp) => {
          const active = enhGroup === grp.id;
          return (
            <button
              key={grp.id}
              type="button"
              onClick={() => setEnhGroup(grp.id)}
              className="shrink-0 px-3 py-1 rounded-full border text-xs transition-colors"
              style={
                active
                  ? {
                      backgroundColor: 'var(--nw-gold-soft)',
                      borderColor: 'var(--nw-gold-border)',
                      color: 'var(--nw-gold)',
                      fontWeight: 600
                    }
                  : {
                      backgroundColor: 'var(--nw-card)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }
              }
            >
              {grp.label}
            </button>
          );
        })}
      </div>

      {visibleEnhancements.length === 0 ? (
        <div
          className="rounded-2xl border p-5 text-center text-xs"
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-muted)'
          }}
        >
          暂无功能增强模块。
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleEnhancements.map((item) => {
            const safeModule = sanitizeHttpsUrl(item.moduleUrl);
            const safeRepo = sanitizeHttpsUrl(item.repoUrl);

            return (
              <article
                key={item.canonicalId}
                className="rounded-2xl border p-3.5 space-y-2.5"
                style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="px-2 py-0.5 rounded-full border text-xs font-medium"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        {ENHANCEMENT_KIND_LABELS[item.kind]}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full border text-xs"
                        style={{
                          backgroundColor: 'var(--nw-bg)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-muted)'
                        }}
                      >
                        {ENHANCEMENT_GROUP_LABELS[item.group || 'script-repo']}
                      </span>
                      <h3 className="text-sm font-semibold">{item.name}</h3>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                      {item.summary}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs" style={{ color: 'var(--nw-muted)' }}>
                  {item.tools.map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded border"
                      style={{ borderColor: 'var(--nw-border)' }}
                    >
                      {t}
                    </span>
                  ))}
                  <span>· 更新于 {formatRelativeTime(item.updatedAt)}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  {safeModule ? (
                    <button
                      type="button"
                      onClick={() => onCopy(safeModule, '已复制模块地址，可导入代理工具')}
                      className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <Sparkles size={12} />
                      <span>复制模块链接</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  {safeRepo ? (
                    <a
                      href={safeRepo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--nw-bg)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-muted)'
                      }}
                    >
                      <span>审查源码</span>
                      <ExternalLink size={12} />
                    </a>
                  ) : (
                    <span />
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 从应用精选区移入的代理与配套服务参考 */}
      <CuratedServicesSection services={siteConfig?.curatedServices} placement="enhancements" />
    </div>
  );
}
