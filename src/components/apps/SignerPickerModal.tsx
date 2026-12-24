import { useEffect } from 'react';
import { Check, X } from 'lucide-react';
import ModalPortal from '@/components/ModalPortal';
import { IOS_SIGNERS } from '@/lib/native';
import type { IosSignerId } from '@/types/contract';

interface Props {
  activeSignerId: IosSignerId;
  appName?: string;
  mode?: 'launch' | 'settings';
  onSelect: (signerId: IosSignerId) => void;
  onSetDefault?: (signerId: IosSignerId) => void;
  onClose: () => void;
}

export default function SignerPickerModal({
  activeSignerId,
  appName,
  mode = 'launch',
  onSelect,
  onSetDefault,
  onClose
}: Props) {
  useEffect(() => {
    const onEsc = () => onClose();
    window.addEventListener('polaris:escape', onEsc);
    return () => window.removeEventListener('polaris:escape', onEsc);
  }, [onClose]);

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] bg-black/60 flex items-end justify-center lg:items-center"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="选择签名与安装工具"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[480px] max-h-[80dvh] polaris-sheet lg:rounded-3xl border-t lg:border p-4 pt-3 overflow-y-auto space-y-3"
        style={{
          color: 'var(--polaris-text)',
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        <div className="polaris-sheet-handle lg:hidden" />
        <div
          className="flex items-start justify-between gap-2 pb-2 border-b"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">
              {mode === 'settings' ? '默认签名工具' : '选择签名工具'}
            </h3>
            <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--polaris-muted)' }}>
              {mode === 'settings'
                ? '点击任意工具设为应用卡片主按钮的默认唤起目标'
                : `导入 ${appName || 'IPA'} · 选择即打开并记住为默认`}
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭签名工具选择"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="shrink-0 p-1 rounded-lg border"
            style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-2">
          {IOS_SIGNERS.map((signer) => {
            const active = signer.id === activeSignerId;
            return (
              <div
                key={signer.id}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border transition-colors"
                style={{
                  backgroundColor: active ? 'var(--polaris-gold-soft)' : 'var(--polaris-surface)',
                  borderColor: active ? 'var(--polaris-gold-border)' : 'var(--polaris-border)'
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelect(signer.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="text-sm font-semibold"
                      style={{ color: active ? 'var(--polaris-gold)' : 'var(--polaris-text)' }}
                    >
                      {signer.name}
                    </span>
                    <span className="text-[10px] font-mono" style={{ color: 'var(--polaris-muted)' }}>
                      {signer.scheme}
                    </span>
                  </div>
                  <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--polaris-muted)' }}>
                    {signer.note}
                  </div>
                </button>
                {active ? (
                  <span
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                    style={{
                      backgroundColor: 'var(--polaris-primary-bg)',
                      color: 'var(--polaris-primary-fg)'
                    }}
                  >
                    <Check size={11} />
                    <span>默认</span>
                  </span>
                ) : (
                  onSetDefault && mode === 'launch' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetDefault(signer.id);
                      }}
                      className="shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-medium"
                      style={{
                        backgroundColor: 'var(--polaris-card)',
                        borderColor: 'var(--polaris-border)',
                        color: 'var(--polaris-muted)'
                      }}
                    >
                      设为默认
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
