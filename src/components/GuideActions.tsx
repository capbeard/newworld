import { useCallback, useEffect, useState } from 'react';
import { Bookmark, Copy, Sparkles } from 'lucide-react';
import { STORAGE_CHANGE_EVENT, getFavorites, toggleFavorite } from '@/lib/storage';
import type { GuideSummary } from '@/types/contract';

interface Props {
  guide: GuideSummary;
}

export default function GuideActions({ guide }: Props) {
  const [isFav, setIsFav] = useState(false);
  const [popping, setPopping] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const syncFav = useCallback(() => {
    const exists = getFavorites().some((f) => f.type === 'guide' && f.id === guide.slug);
    setIsFav(exists);
  }, [guide.slug]);

  useEffect(() => {
    syncFav();
    const onChange = () => syncFav();
    window.addEventListener(STORAGE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(STORAGE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [syncFav]);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const handleToggleFav = () => {
    const saved = toggleFavorite({
      type: 'guide',
      id: guide.slug,
      snapshot: {
        title: guide.title,
        summary: guide.summary,
        category: guide.category
      }
    });
    setPopping(true);
    setTimeout(() => setPopping(false), 260);
    setToastMsg(saved ? '已收藏教程（含离线快照）' : '已取消收藏');
  };

  const handleCopyPrompt = async () => {
    if (!guide.aiPrompt) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(guide.aiPrompt);
      }
      setToastMsg('已复制 AI 一句话部署提示词');
    } catch {
      setToastMsg('已生成提示词，请手动复制');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggleFav}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium ${
            popping ? 'nw-pop' : ''
          }`}
          style={{
            backgroundColor: 'var(--nw-card)',
            borderColor: 'var(--nw-border)',
            color: isFav ? 'var(--nw-gold)' : 'var(--nw-text)'
          }}
        >
          <Bookmark size={14} fill={isFav ? 'currentColor' : 'none'} />
          <span>{isFav ? '已收藏教程' : '收藏教程'}</span>
        </button>

        {guide.aiPrompt && (
          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium"
            style={{
              backgroundColor: 'var(--nw-surface)',
              borderColor: 'var(--nw-border)',
              color: 'var(--nw-text)'
            }}
          >
            <Sparkles size={13} />
            <span>复制 AI 部署词</span>
          </button>
        )}
      </div>

      {guide.aiPrompt && (
        <div
          className="rounded-2xl border p-3.5 space-y-2"
          style={{ backgroundColor: 'var(--nw-card)', borderColor: 'var(--nw-border)' }}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold">AI 一句话部署（懒得动手直接复制给 AI）</span>
            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs shrink-0"
              style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-text)' }}
            >
              <Copy size={11} />
              <span>复制</span>
            </button>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
            {guide.aiPrompt}
          </p>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full text-xs font-medium border shadow-lg whitespace-nowrap"
          style={{
            backgroundColor: 'var(--nw-surface)',
            borderColor: 'var(--nw-gold-border)',
            color: 'var(--nw-text)'
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
