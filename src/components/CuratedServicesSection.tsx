import { AlertTriangle, BookOpen, ExternalLink } from 'lucide-react';
import { sanitizeHttpsUrl } from '@/lib/url';
import type { CuratedServiceItem } from '@/types/contract';

interface Props {
  services?: CuratedServiceItem[];
  placement: 'apps' | 'enhancements' | 'selfhost';
}

export default function CuratedServicesSection({ services = [], placement }: Props) {
  const list = services.filter((item) => item.placement === placement);
  if (list.length === 0) return null;

  return (
    <section className="pt-2 space-y-2.5">
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold">配套服务参考</h3>
        <p className="text-xs" style={{ color: 'var(--nw-muted)' }}>
          由站点配置注入，公开标明价格与风险提示，不做暗广也不作安全担保
        </p>
      </div>

      <div className="space-y-2.5">
        {list.map((svc) => {
          const safeUrl = sanitizeHttpsUrl(svc.url);
          return (
            <article
              key={svc.id}
              className="rounded-2xl border p-3.5 space-y-2 text-xs"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-sm leading-snug">{svc.name}</div>
                <span
                  className="shrink-0 px-2 py-0.5 rounded-full border text-xs"
                  style={{
                    backgroundColor: 'var(--nw-gold-soft)',
                    color: 'var(--nw-gold)',
                    borderColor: 'var(--nw-gold-border)'
                  }}
                >
                  {svc.badge}
                </span>
              </div>

              <p className="leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                {svc.summary}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded border"
                  style={{
                    backgroundColor: 'var(--nw-surface)',
                    borderColor: 'var(--nw-border)',
                    color: 'var(--nw-text)'
                  }}
                >
                  参考价格：{svc.priceHint}
                </span>

                {svc.guideSlug && (
                  <a
                    href={`/guides/${svc.guideSlug}`}
                    className="inline-flex items-center gap-1 underline underline-offset-4"
                    style={{ color: 'var(--nw-text)' }}
                  >
                    <BookOpen size={11} />
                    <span>查看配套教程</span>
                  </a>
                )}

                {safeUrl && (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline underline-offset-4"
                    style={{ color: 'var(--nw-text)' }}
                  >
                    <span>访问渠道</span>
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>

              <div
                className="flex items-start gap-1.5 pt-2 border-t leading-relaxed"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                <AlertTriangle size={12} className="shrink-0 mt-0.5" style={{ color: 'var(--nw-gold)' }} />
                <span>{svc.riskNote}</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
