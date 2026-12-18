import { useMemo, useState } from 'react';
import { ExternalLink, Search, Sparkles, User, X } from 'lucide-react';
import CuratedServicesSection from '@/components/CuratedServicesSection';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  ENHANCEMENT_KIND_LABELS,
  type EnhancementEntry,
  type SiteConfig
} from '@/types/contract';

interface Props {
  enhancements: EnhancementEntry[];
  siteConfig: SiteConfig | null;
  onCopy: (text: string, msg: string) => void;
}

function resolveAuthor(item: EnhancementEntry): string {
  if (item.author?.trim()) return item.author.trim();
  const m = item.repoUrl.match(/^https:\/\/github\.com\/([^/]+)\//i);
  if (m?.[1]) return m[1];
  const prefix = item.name.split('/')[0]?.trim();
  return prefix || '开源维护者';
}

export default function EnhancementsPanel({ enhancements, siteConfig, onCopy }: Props) {
  const [query, setQuery] = useState('');

  const scriptRepos = useMemo(
    () => enhancements.filter((e) => (e.group || 'script-repo') === 'script-repo'),
    [enhancements]
  );

  const visibleEnhancements = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return scriptRepos;
    return scriptRepos.filter((item) => {
      const author = resolveAuthor(item).toLowerCase();
      const toolsText = item.tools.join(' ').toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        author.includes(q) ||
        toolsText.includes(q)
      );
    });
  }, [scriptRepos, query]);

  return (
    <div className="space-y-3">
      <div
        className="rounded-2xl border p-3.5 text-xs leading-relaxed space-y-1"
        style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
      >
        <div className="font-semibold">使用前提与合规说明</div>
        <p style={{ color: 'var(--nw-muted)' }}>
          需先安装 Surge / Loon / Quantumult X 等代理工具。本区仅收录开源明文脚本仓库（签到自动化、去广告规则与网络优化，绝不收录会员解锁或破解脚本），导入前请先审查仓库源码，不作安全担保。
        </p>
      </div>

      {/* 按脚本名称、作者或代理工具搜索 */}
      <div className="relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: 'var(--nw-muted)' }}
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索脚本名称、作者或代理工具（Surge / Loon / Quantumult X）..."
          className="w-full pl-8 pr-8 py-2 rounded-xl border text-xs outline-none"
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-text)'
          }}
        />
        {query && (
          <button
            type="button"
            aria-label="清空搜索"
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded"
            style={{ color: 'var(--nw-muted)' }}
          >
            <X size={13} />
          </button>
        )}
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
          {query.trim() ? `未找到匹配「${query.trim()}」的脚本仓库。` : '暂无脚本仓库模块。'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleEnhancements.map((item) => {
            const safeModule = sanitizeHttpsUrl(item.moduleUrl);
            const safeRepo = sanitizeHttpsUrl(item.repoUrl);
            const author = resolveAuthor(item);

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
                        style={{
                          backgroundColor: 'rgba(168, 85, 247, 0.16)',
                          borderColor: 'rgba(168, 85, 247, 0.34)',
                          color: '#c084fc'
                        }}
                      >
                        脚本仓库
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
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium"
                    style={{
                      backgroundColor: 'var(--nw-surface)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <User size={11} style={{ color: 'var(--nw-gold)' }} />
                    <span>作者：{author}</span>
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
                        onCopy(safeModule, '已复制仓库/订阅地址，可导入代理工具')
                      }
                      className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <Sparkles size={12} />
                      <span>复制仓库订阅</span>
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
                      <span>前往仓库源码</span>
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
