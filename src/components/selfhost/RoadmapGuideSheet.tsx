import { BookOpen, CheckCircle2, ChevronRight, Compass, ExternalLink, Sparkles, X } from 'lucide-react';
import { sanitizeHttpsUrl } from '@/lib/url';
import type { GuideSummary, SelfhostRoadmapResponse } from '@/types/contract';

interface Props {
  roadmap: SelfhostRoadmapResponse;
  guidesMap: Record<string, GuideSummary>;
  onFinish: () => void;
  onSkip: () => void;
  onCopy: (text: string, msg: string) => void;
}

/** 私服首次引导：五步入门路线（选机 → 装系统 → 网络 → 备份 → 首个容器），仅首次弹出，跳过后不再提示。 */
export default function RoadmapGuideSheet({ roadmap, guidesMap, onFinish, onSkip, onCopy }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-end justify-center"
      onClick={onSkip}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="私服新手引导"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[88dvh] nw-sheet border-t flex flex-col"
        style={{ color: 'var(--nw-text)' }}
      >
        <div className="px-4 pt-3 space-y-2.5">
          <div className="nw-sheet-handle" />
          <div
            className="flex items-center justify-between gap-2 pb-2.5 border-b"
            style={{ borderColor: 'var(--nw-border)' }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Compass size={16} style={{ color: 'var(--nw-gold)' }} className="shrink-0" />
              <span className="text-sm font-semibold truncate">
                {roadmap.title || '私服新手引导'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onSkip}
                className="px-2.5 py-1 rounded-lg border text-xs"
                style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
              >
                跳过，不再提示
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
          {roadmap.subtitle && (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
              {roadmap.subtitle}
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {roadmap.steps.map((step) => (
            <section
              key={step.id}
              className="rounded-2xl border p-3.5 space-y-2.5"
              style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
            >
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold">{step.title}</h2>
                <p className="text-xs font-medium" style={{ color: 'var(--nw-gold)' }}>
                  {step.subtitle}
                </p>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                {step.summary}
              </p>

              {step.checklist && step.checklist.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {step.checklist.map((pt, i) => (
                    <li key={i} className="flex items-start gap-1.5 leading-relaxed">
                      <CheckCircle2
                        size={13}
                        className="shrink-0 mt-0.5"
                        style={{ color: 'var(--nw-gold)' }}
                      />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              )}

              {step.flagshipGuides && step.flagshipGuides.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-xs font-medium">站内旗舰教程</div>
                  {step.flagshipGuides.map((fg) => {
                    const gMeta = guidesMap[fg.slug];
                    return (
                      <a
                        key={fg.slug}
                        href={`/guides/${fg.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                        style={{
                          backgroundColor: 'var(--nw-surface)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <BookOpen size={13} style={{ color: 'var(--nw-gold)' }} className="shrink-0" />
                            <span className="font-medium truncate">{gMeta?.title || fg.title}</span>
                          </div>
                          <div style={{ color: 'var(--nw-muted)' }}>
                            {fg.originLabel} · 更新于 {gMeta?.updatedAt || fg.updatedAt}
                          </div>
                        </div>
                        <ChevronRight size={13} style={{ color: 'var(--nw-muted)' }} className="shrink-0" />
                      </a>
                    );
                  })}
                </div>
              )}

              {step.aggregatedDocs && step.aggregatedDocs.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-xs font-medium">外部通用教程（保留来源与日期）</div>
                  {step.aggregatedDocs.map((doc) => {
                    const safeDocUrl = sanitizeHttpsUrl(doc.url);
                    if (!safeDocUrl) return null;
                    return (
                      <a
                        key={safeDocUrl}
                        href={safeDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block px-3 py-2 rounded-xl border text-xs space-y-0.5"
                        style={{
                          backgroundColor: 'var(--nw-bg)',
                          borderColor: 'var(--nw-border)',
                          color: 'var(--nw-text)'
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium truncate">{doc.title}</span>
                          <ExternalLink size={12} className="shrink-0" style={{ color: 'var(--nw-muted)' }} />
                        </div>
                        <p className="leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                          {doc.summary}
                        </p>
                        <div style={{ color: 'var(--nw-muted)' }}>
                          来源：{doc.sourceName} · 日期：{doc.publishedDate}
                        </div>
                      </a>
                    );
                  })}
                </div>
              )}

              {step.aiPrompt && (
                <button
                  type="button"
                  onClick={() => onCopy(step.aiPrompt!, '已复制 AI 备份规划提示词')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--nw-surface)',
                    borderColor: 'var(--nw-border)',
                    color: 'var(--nw-text)'
                  }}
                >
                  <Sparkles size={12} style={{ color: 'var(--nw-gold)' }} />
                  <span>复制 AI 备份规划提示词</span>
                </button>
              )}
            </section>
          ))}
        </div>

        <div
          className="px-4 pt-3 border-t"
          style={{
            borderColor: 'var(--nw-border)',
            paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))'
          }}
        >
          <button
            type="button"
            onClick={onFinish}
            className="w-full py-2.5 rounded-xl text-xs font-semibold"
            style={{ backgroundColor: 'var(--nw-gold)', color: 'var(--nw-gold-fg)' }}
          >
            我知道了，去挑第一个容器
          </button>
          <p className="text-center text-[11px] mt-2" style={{ color: 'var(--nw-muted)' }}>
            之后可在「我的 → 偏好设置 → 新手引导」重新查看
          </p>
        </div>
      </div>
    </div>
  );
}
