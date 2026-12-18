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

function extractScriptFileName(url?: string): string | null {
  if (!url) return null;
  try {
    const clean = url.split('?')[0];
    const parts = clean.split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    if (last && /\.[a-z0-9]{1,8}$/i.test(last)) return last;
    return null;
  } catch {
    return null;
  }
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
            const groupKey: EnhancementGroup = item.group || 'script-repo';
            const isNetAggregate = groupKey === 'net-aggregate';
            const scriptFile = isNetAggregate ? extractScriptFileName(safeModule) : null;

            return (
              <article
                key={item.canonicalId}
                className="nw-card border p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="px-2 py-0.5 rounded-full border text-xs font-medium"
                        style={
                          isNetAggregate
                            ? {
                                backgroundColor: 'rgba(6, 182, 212, 0.16)',
                                borderColor: 'rgba(6, 182, 212, 0.34)',
                                color: '#22d3ee'
                              }
                            : {
                                backgroundColor: 'rgba(168, 85, 247, 0.16)',
                                borderColor: 'rgba(168, 85, 247, 0.34)',
                                color: '#c084fc'
                              }
                        }
                      >
                        {ENHANCEMENT_GROUP_LABELS[groupKey]}
                      </span>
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
                      <h3 className="text-sm font-semibold">{item.name}</h3>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                      {item.summary}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs" style={{ color: 'var(--nw-muted)' }}>
                  <span
                    className="px-2 py-0.5 rounded border"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    {isNetAggregate
                      ? `单文件规则/脚本${scriptFile ? `：${scriptFile}` : ''}`
                      : '脚本与规则集合仓库'}
                  </span>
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
                      onClick={() =>
                        onCopy(
                          safeModule,
                          isNetAggregate
                            ? '已复制脚本/规则直链，可导入代理工具'
                            : '已复制仓库/订阅地址，可导入代理工具'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <Sparkles size={12} />
                      <span>{isNetAggregate ? '复制脚本直链' : '复制仓库订阅'}</span>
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
                      <span>{isNetAggregate ? '审查脚本源码' : '前往仓库源码'}</span>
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
