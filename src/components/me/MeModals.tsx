import { ExternalLink, X } from 'lucide-react';
import ModalPortal from '@/components/ModalPortal';
import { sanitizeHttpsUrl } from '@/lib/url';
import type { FavoriteRecord, FavoriteType, SiteConfig } from '@/types/contract';

const FAVORITE_TYPE_LABELS: Record<'all' | FavoriteType, string> = {
  all: '全部',
  feed: '历史动态',
  app: '应用',
  docker: '容器',
  guide: '教程',
  enhancement: '增强'
};

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

interface ReviewModalProps {
  fav: FavoriteRecord;
  latestHref?: string;
  onClose: () => void;
}

export function ReviewFavoriteModal({ fav, latestHref, onClose }: ReviewModalProps) {
  const safeExternalUrl = sanitizeHttpsUrl(fav.snapshot.url);
  const resolvedKeyPoints = fav.snapshot.keyPoints || [];
  const resolvedBackground = fav.snapshot.background;

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-[100] bg-black/60 flex items-end justify-center"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={fav.snapshot.title}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[82dvh] polaris-sheet border-t p-4 pt-3 overflow-y-auto space-y-3"
        style={{
          color: 'var(--polaris-text)',
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        <div className="polaris-sheet-handle" />
        <div
          className="flex items-start justify-between gap-2 pb-2 border-b"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <h3 className="text-sm font-semibold leading-snug">{fav.snapshot.title}</h3>
          <button
            type="button"
            aria-label="关闭详情回顾"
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

        <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--polaris-muted)' }}>
          <span>{FAVORITE_TYPE_LABELS[fav.type] || '收藏'}</span>
          {(fav.snapshot.sourceName) && (
            <span>· 来源：{fav.snapshot.sourceName}</span>
          )}
          {(fav.snapshot.publishedAt) && (
            <span>· {formatShortDate(fav.snapshot.publishedAt)}</span>
          )}
        </div>

        {(fav.snapshot.summary) && (
          <p className="text-xs leading-relaxed">
            {fav.snapshot.summary}
          </p>
        )}

        {resolvedKeyPoints.length > 0 && (
          <div
            className="p-3 rounded-xl border space-y-1.5 text-xs"
            style={{
              backgroundColor: 'var(--polaris-surface)',
              borderColor: 'var(--polaris-border)'
            }}
          >
            <div className="font-semibold">核心要点</div>
            <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--polaris-muted)' }}>
              {resolvedKeyPoints.map((pt, i) => (
                <li key={i} className="leading-relaxed">
                  {pt}
                </li>
              ))}
            </ul>
          </div>
        )}

        {resolvedBackground && (
          <div
            className="p-3 rounded-xl border space-y-1 text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--polaris-bg)',
              borderColor: 'var(--polaris-border)'
            }}
          >
            <div className="font-semibold">背景说明</div>
            <p style={{ color: 'var(--polaris-muted)' }}>{resolvedBackground}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1 text-xs">
          {latestHref && (
            <a
              href={latestHref}
              className="flex-1 py-2.5 rounded-xl text-center font-semibold"
              style={{
                backgroundColor: 'var(--polaris-primary-bg)',
                color: 'var(--polaris-primary-fg)'
              }}
            >
              前往对应页面查看
            </a>
          )}
          {safeExternalUrl && (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1 py-2.5 rounded-xl border font-medium"
              style={{
                backgroundColor: 'var(--polaris-surface)',
                borderColor: 'var(--polaris-border)',
                color: 'var(--polaris-text)'
              }}
            >
              <span>前往原链接</span>
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

interface ExportModalProps {
  exportJson: string;
  onClose: () => void;
  onCopy: (text: string, msg: string) => void;
  onDownload: () => void;
}

export function ExportBackupModal({ exportJson, onClose, onCopy, onDownload }: ExportModalProps) {
  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-[100] bg-black/60 flex items-end justify-center"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="导出备份"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[82dvh] polaris-sheet border-t p-4 pt-3 overflow-y-auto space-y-3"
        style={{
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        <div className="polaris-sheet-handle" />
        <div
          className="flex items-center justify-between pb-2 border-b"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <h3 className="text-sm font-semibold">导出备份（version: 4）</h3>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="p-1 rounded-lg border"
            style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
        <pre
          className="p-3 rounded-xl border font-mono text-xs overflow-x-auto max-h-60"
          style={{
            backgroundColor: 'var(--polaris-bg)',
            borderColor: 'var(--polaris-border)',
            color: 'var(--polaris-muted)'
          }}
        >
          {exportJson}
        </pre>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onCopy(exportJson, '已复制完整备份 JSON')}
            className="py-2 rounded-xl border text-xs font-medium"
            style={{
              backgroundColor: 'var(--polaris-surface)',
              borderColor: 'var(--polaris-border)',
              color: 'var(--polaris-text)'
            }}
          >
            一键复制
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="py-2 rounded-xl text-xs font-semibold"
            style={{ backgroundColor: 'var(--polaris-primary-bg)', color: 'var(--polaris-primary-fg)' }}
          >
            下载 .json 文件
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

interface ImportModalProps {
  importText: string;
  importFeedback: { ok: boolean; message: string; warnings: string[] } | null;
  onChangeText: (text: string) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function ImportBackupModal({
  importText,
  importFeedback,
  onChangeText,
  onFileChange,
  onConfirm,
  onClose
}: ImportModalProps) {
  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-[100] bg-black/60 flex items-end justify-center"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="导入恢复"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[82dvh] polaris-sheet border-t p-4 pt-3 overflow-y-auto space-y-3"
        style={{
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        <div className="polaris-sheet-handle" />
        <div
          className="flex items-center justify-between pb-2 border-b"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <h3 className="text-sm font-semibold">导入恢复（JSON）</h3>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="p-1 rounded-lg border"
            style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
        <p className="text-xs" style={{ color: 'var(--polaris-muted)' }}>
          兼容 version 1 / 2 / 3 / 4 及旧版备份字段；自动校验 https:// 协议并忽略未知字段。
        </p>
        <label
          className="block w-full py-2 px-3 rounded-xl border text-xs text-center cursor-pointer"
          style={{
            backgroundColor: 'var(--polaris-surface)',
            borderColor: 'var(--polaris-border)',
            color: 'var(--polaris-text)'
          }}
        >
          选择本地 .json 文件
          <input
            type="file"
            accept="application/json,.json"
            onChange={onFileChange}
            className="hidden"
          />
        </label>
        <textarea
          rows={5}
          value={importText}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder='粘贴备份 JSON，例如 {"version":4,"favorites":[],"customSources":[]}'
          className="w-full p-2.5 rounded-xl border font-mono text-[16px] lg:text-xs outline-none"
          style={{
            backgroundColor: 'var(--polaris-bg)',
            borderColor: 'var(--polaris-border)',
            color: 'var(--polaris-text)'
          }}
        />
        {importFeedback && (
          <div
            className="p-2.5 rounded-xl border text-xs space-y-1"
            style={{
              backgroundColor: 'var(--polaris-surface)',
              borderColor: 'var(--polaris-border)'
            }}
          >
            <div className={importFeedback.ok ? 'text-emerald-400' : 'text-red-400'}>
              {importFeedback.message}
            </div>
            {importFeedback.warnings.map((w, i) => (
              <div key={i} style={{ color: 'var(--polaris-muted)' }}>
                {w}
              </div>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={onConfirm}
          className="w-full py-2.5 rounded-xl text-xs font-semibold"
          style={{ backgroundColor: 'var(--polaris-primary-bg)', color: 'var(--polaris-primary-fg)' }}
        >
          校验并恢复数据
        </button>
      </div>
    </div>
    </ModalPortal>
  );
}

interface InfoModalProps {
  mode: 'about' | 'legal';
  appVersion: string;
  siteConfig: SiteConfig | null;
  onClose: () => void;
}

export function InfoLegalModal({ mode, appVersion, siteConfig, onClose }: InfoModalProps) {
  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-[100] bg-black/60 flex items-end justify-center"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'about' ? '关于 Polaris' : '用户协议与隐私说明'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] max-h-[80dvh] polaris-sheet border-t p-4 pt-3 overflow-y-auto space-y-3"
        style={{
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        <div className="polaris-sheet-handle" />
        <div
          className="flex items-center justify-between pb-2 border-b"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <h3 className="text-sm font-semibold">
            {mode === 'about' ? '关于 Polaris' : '用户协议与隐私说明'}
          </h3>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="p-1 rounded-lg border"
            style={{ borderColor: 'var(--polaris-border)', color: 'var(--polaris-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
        {mode === 'about' ? (
          <div className="space-y-2 text-xs leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
            <div>
              <p style={{ color: 'var(--polaris-text)' }} className="font-semibold text-sm">
                Polaris v{appVersion} — {siteConfig?.slogan || '开源应用与侧载雷达'}
              </p>
              <p className="text-[11px] mt-0.5 opacity-80">
                Open-source app &amp; sideload radar.
              </p>
            </div>
            <p>{siteConfig?.aboutText}</p>
            <p className="text-[11px] pt-1 opacity-85">
              开发者：由 {siteConfig?.curatorName || 'capbeard'} 开源维护
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-xs leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
            <div>
              <div className="font-semibold mb-1" style={{ color: 'var(--polaris-text)' }}>
                用户协议
              </div>
              <p>{siteConfig?.termsSummary}</p>
            </div>
            <div>
              <div className="font-semibold mb-1" style={{ color: 'var(--polaris-text)' }}>
                隐私说明
              </div>
              <p>{siteConfig?.privacySummary}</p>
            </div>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
