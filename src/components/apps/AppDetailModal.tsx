import { useEffect } from 'react';
import { Copy, ExternalLink, X, Zap } from 'lucide-react';
import ModalPortal from '@/components/ModalPortal';
import { applyMirrorUrl } from '@/lib/mirror';
import { recordDownloadFavorite, savePrefs } from '@/lib/storage';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import type { AppEntry, Channel, SiteConfig, UserPrefs } from '@/types/contract';

const CHANNEL_KIND_LABELS: Record<Channel['kind'], string> = {
  official: '官方发布',
  altsource: 'AltSource / 订阅源',
  post: '社区原帖'
};

const CHANNEL_STATUS_LABELS: Record<Channel['status'], string> = {
  ok: '最近检查可用',
  broken: '链接暂不可用',
  unknown: '状态待核验'
};

function formatBytesMb(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface Props {
  app: AppEntry;
  prefs: UserPrefs;
  siteConfig: SiteConfig | null;
  onClose: () => void;
  onCopy: (text: string, msg: string) => void;
  onToast: (msg: string) => void;
}

export default function AppDetailModal({
  app,
  prefs,
  siteConfig,
  onClose,
  onCopy,
  onToast
}: Props) {
  useEffect(() => {
    const onEsc = () => onClose();
    window.addEventListener('polaris:escape', onEsc);
    return () => window.removeEventListener('polaris:escape', onEsc);
  }, [onClose]);

  const handleDownloadChannel = (ch: Channel, originalUrl: string) => {
    recordDownloadFavorite({
      type: 'app',
      id: app.canonicalId,
      canonicalId: app.canonicalId,
      version: ch.version || app.latestVersion,
      snapshot: {
        title: app.name,
        summary: app.summary,
        category: app.category,
        url: originalUrl
      }
    });
    onToast('已打开下载并自动加入收藏');
  };

  const handleToggleMirrorQuick = (enable: boolean) => {
    savePrefs({
      mirror: {
        ...prefs.mirror,
        enabled: enable
      }
    });
    onToast(enable ? '已开启镜像加速，下方链接已更新' : '已切回官方直连');
  };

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
          aria-label={`获取 ${app.name}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[480px] max-h-[84dvh] polaris-sheet border-t p-4 pt-3 overflow-y-auto space-y-3"
        style={{
          color: 'var(--polaris-text)',
          paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))'
        }}
      >
        <div className="polaris-sheet-handle" />
        <div
          className="flex items-start justify-between gap-2 pb-2.5 border-b"
          style={{ borderColor: 'var(--polaris-border)' }}
        >
          <div>
            <h3 className="text-sm font-semibold">获取 {app.name}</h3>
            {app.bundleId && (
              <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--polaris-muted)' }}>
                {app.bundleId}（应用唯一标识）
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="关闭获取窗口"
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

        <p className="text-xs leading-relaxed" style={{ color: 'var(--polaris-muted)' }}>
          客观说明：仅整理公开下载直链或原帖地址与检查时间，不代表对第三方包的安全担保；点击下载将自动存入你的收藏并记录版本。
        </p>

        <div className="space-y-2.5">
          {app.channels.map((ch, idx) => {
            const safeUrl = sanitizeHttpsUrl(ch.url);
            const safeRelease = sanitizeHttpsUrl(ch.releaseUrl);
            const sizeMb = formatBytesMb(ch.sizeBytes);
            const isPostOnly = ch.kind === 'post' || ch.action === 'page';
            const isBroken = ch.status === 'broken';
            const mirrorInfo = safeUrl ? applyMirrorUrl(safeUrl, prefs, siteConfig) : null;

            return (
              <div
                key={`${ch.label}-${idx}`}
                className="rounded-xl border p-3 space-y-2 text-xs"
                style={{
                  backgroundColor: 'var(--polaris-surface)',
                  borderColor: 'var(--polaris-border)'
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">
                    {idx === 0 ? '推荐 · ' : '备选 · '}
                    {CHANNEL_KIND_LABELS[ch.kind]}（{ch.label}）
                  </span>
                  <span style={{ color: 'var(--polaris-muted)' }}>
                    {CHANNEL_STATUS_LABELS[ch.status]}
                  </span>
                </div>

                <div
                  className="flex flex-wrap items-center gap-x-3 gap-y-1"
                  style={{ color: 'var(--polaris-muted)' }}
                >
                  {ch.version && <span>版本 v{ch.version}</span>}
                  {sizeMb && <span>体积 {sizeMb}</span>}
                  <span>检查于 {formatRelativeTime(ch.lastCheckedAt)}</span>
                  {mirrorInfo && mirrorInfo.eligible && (
                    <span
                      className="px-2 py-0.5 rounded-full border"
                      style={
                        mirrorInfo.mirrored
                          ? {
                              backgroundColor: 'var(--polaris-gold-soft)',
                              borderColor: 'var(--polaris-gold-border)',
                              color: 'var(--polaris-gold)'
                            }
                          : {
                              backgroundColor: 'var(--polaris-card)',
                              borderColor: 'var(--polaris-border)',
                              color: 'var(--polaris-muted)'
                            }
                      }
                    >
                      {mirrorInfo.mirrored
                        ? `镜像加速（${mirrorInfo.mirrorLabel}）`
                        : '官方直连'}
                    </span>
                  )}
                </div>

                {!safeUrl || !mirrorInfo || isBroken ? (
                  <div style={{ color: 'var(--polaris-muted)' }}>
                    {isBroken ? '该渠道最近检测不可用。' : '链接格式受限。'}
                  </div>
                ) : isPostOnly ? (
                  <a
                    href={mirrorInfo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleDownloadChannel(ch, safeUrl)}
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl border font-medium"
                    style={{
                      backgroundColor: 'var(--polaris-card)',
                      borderColor: 'var(--polaris-border)',
                      color: 'var(--polaris-text)'
                    }}
                  >
                    <span>前往原帖 / 发布页</span>
                    <ExternalLink size={12} />
                  </a>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onCopy(
                            mirrorInfo.url,
                            mirrorInfo.mirrored ? '已复制镜像下载地址' : `已复制 ${ch.label} 直链`
                          )
                        }
                        className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium"
                        style={{
                          backgroundColor: 'var(--polaris-card)',
                          borderColor: 'var(--polaris-border)',
                          color: 'var(--polaris-text)'
                        }}
                      >
                        <Copy size={12} />
                        <span>{mirrorInfo.mirrored ? '复制镜像链接' : '复制直链'}</span>
                      </button>
                      <a
                        href={mirrorInfo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleDownloadChannel(ch, safeUrl)}
                        className="inline-flex items-center justify-center gap-1 py-2 rounded-xl font-semibold"
                        style={{
                          backgroundColor: idx === 0 ? 'var(--polaris-gold)' : 'var(--polaris-card)',
                          color: idx === 0 ? 'var(--polaris-gold-fg)' : 'var(--polaris-text)',
                          border: idx === 0 ? 'none' : '1px solid var(--polaris-border)'
                        }}
                      >
                        <span>{mirrorInfo.mirrored ? '镜像下载' : '下载文件'}</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>

                    {mirrorInfo.eligible && !mirrorInfo.mirrored && (
                      <div
                        className="flex items-center justify-between gap-2 p-2 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--polaris-bg)',
                          borderColor: 'var(--polaris-border)',
                          color: 'var(--polaris-muted)'
                        }}
                      >
                        <span>直连下载慢或打不开？</span>
                        <button
                          type="button"
                          onClick={() => handleToggleMirrorQuick(true)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold"
                          style={{
                            backgroundColor: 'var(--polaris-gold-soft)',
                            color: 'var(--polaris-gold)',
                            border: '1px solid var(--polaris-gold-border)'
                          }}
                        >
                          <Zap size={11} />
                          <span>一键开启镜像</span>
                        </button>
                      </div>
                    )}

                    {mirrorInfo.mirrored && (
                      <div
                        className="flex items-center justify-between gap-2 p-2 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--polaris-bg)',
                          borderColor: 'var(--polaris-border)',
                          color: 'var(--polaris-muted)'
                        }}
                      >
                        <span>镜像为第三方转发加速，重要包请核对哈希。</span>
                        <button
                          type="button"
                          onClick={() => handleToggleMirrorQuick(false)}
                          className="shrink-0 underline underline-offset-4"
                          style={{ color: 'var(--polaris-text)' }}
                        >
                          切回直连
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {safeRelease && (
                  <a
                    href={safeRelease}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline underline-offset-4"
                    style={{ color: 'var(--polaris-muted)' }}
                  >
                    <span>查看发布说明</span>
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>
            );
          })}
        </div>

        {/* 下载后怎么装三步简述 */}
        <div
          className="rounded-xl border p-3 space-y-2 text-xs"
          style={{ backgroundColor: 'var(--polaris-bg)', borderColor: 'var(--polaris-border)' }}
        >
          <div className="font-semibold">下载后怎么装（三步简述）</div>
          {app.platform === 'android' ? (
            <ol className="list-decimal pl-4 space-y-1" style={{ color: 'var(--polaris-muted)' }}>
              <li>下载得到的 `.apk` 安装包可在手机通知栏或「下载」目录找到。</li>
              <li>点击安装包如提示风险，按引导开启「允许安装来自此来源的应用」。</li>
              <li>安装后建议核对包名与 GitHub 官方发布版本号是否一致。</li>
            </ol>
          ) : (
            <>
              <ol className="list-decimal pl-4 space-y-1" style={{ color: 'var(--polaris-muted)' }}>
                <li>下载得到的 `.ipa` 文件保存在手机「文件」App 中。</li>
                <li>用你的签名工具导入该 `.ipa`，签好自己的证书后点击安装。</li>
                <li>首次打开如提示未受信任，前往系统「设置 → 通用 → VPN 与设备管理」信任即可。</li>
              </ol>
              <div className="flex items-center gap-3 pt-1">
                <a
                  href="/guides/ios-signing-methods"
                  className="underline underline-offset-4"
                  style={{ color: 'var(--polaris-text)' }}
                >
                  四种签名怎么选 &rsaquo;
                </a>
                <a
                  href="/guides/ios-sideload-first-steps"
                  className="underline underline-offset-4"
                  style={{ color: 'var(--polaris-text)' }}
                >
                  完整安装入门 &rsaquo;
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
