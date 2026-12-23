import { Check, X } from 'lucide-react';
import { IOS_SIGNERS } from '@/lib/native';
import type { IosSignerId } from '@/types/contract';

interface Props {
  activeSignerId: IosSignerId;
  appName: string;
  onSelect: (signerId: IosSignerId) => void;
  onClose: () => void;
}

export default function SignerPickerModal({
  activeSignerId,
  appName,
  onSelect,
  onClose
}: Props) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end justify-center"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="选择签名与安装工具"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[80dvh] nw-sheet border-t p-4 pt-3 overflow-y-auto space-y-3"
        style={{
          color: 'var(--nw-text)',
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        <div className="nw-sheet-handle" />
        <div
          className="flex items-start justify-between gap-2 pb-2 border-b"
          style={{ borderColor: 'var(--nw-border)' }}
        >
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">选择签名工具</h3>
            <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--nw-muted)' }}>
              导入 {appName} · 选择后将记住为默认签名工具，下次短按直接打开
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭签名工具选择"
            onClick={onClose}
            className="shrink-0 p-1 rounded-lg border"
            style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-2">
          {IOS_SIGNERS.map((signer) => {
            const active = signer.id === activeSignerId;
            return (
              <button
                key={signer.id}
                type="button"
                onClick={() => onSelect(signer.id)}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border text-left transition-colors"
                style={{
                  backgroundColor: active ? 'var(--nw-gold-soft)' : 'var(--nw-surface)',
                  borderColor: active ? 'var(--nw-gold-border)' : 'var(--nw-border)'
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-sm font-semibold"
                      style={{ color: active ? 'var(--nw-gold)' : 'var(--nw-text)' }}
                    >
                      {signer.name}
                    </span>
                    <span className="text-[10px] font-mono" style={{ color: 'var(--nw-muted)' }}>
                      {signer.scheme}
                    </span>
                  </div>
                  <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--nw-muted)' }}>
                    {signer.note}
                  </div>
                </div>
                {active && (
                  <span
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                    style={{
                      backgroundColor: 'var(--nw-gold)',
                      color: 'var(--nw-gold-fg)'
                    }}
                  >
                    <Check size={11} />
                    <span>默认</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
