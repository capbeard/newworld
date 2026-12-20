import { useEffect, useState } from 'react';
import { Bookmark, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { deriveDockerHubUrl, deriveGitHubOwner, fetchReleaseNotesForItem } from '@/lib/data';
import { formatDockerPulls } from '@/lib/format';
import { compareVersions } from '@/lib/mirror';
import { formatRelativeTime } from '@/lib/time';
import { sanitizeHttpsUrl } from '@/lib/url';
import {
  DIFFICULTY_LABELS,
  USE_CASE_META,
  type DockerProject,
  type FavoriteRecord
} from '@/types/contract';
import ReleaseNotesView from '../ReleaseNotesView';

interface Props {
  project: DockerProject;
  isExpanded: boolean;
  onToggleExpand: () => void;
  isFav: boolean;
  favRecord?: FavoriteRecord;
  showDownloadedBanner?: boolean;
  isPopping?: boolean;
  onToggleFavorite: (project: DockerProject) => void;
  onCopy: (text: string, msg: string) => void;
}

function formatImageSize(bytes?: number): string | null {
  if (typeof bytes !== 'number' || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)}GB`;
  if (mb < 1) return `${Math.round(bytes / 1024)}KB`;
  return `${mb.toFixed(1)}MB`;
}

function formatReleaseDate(iso?: string): string {
  if (!iso) return '';
  const rel = formatRelativeTime(iso);
  if (rel) return rel;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatVer(raw?: string): string {
  const v = (raw || '').trim();
  if (!v) return '';
  return /^v/i.test(v) ? v : `v${v}`;
}

export default function DockerCard({
  project,
  isExpanded,
  onToggleExpand,
  isFav,
  favRecord,
  showDownloadedBanner = false,
  isPopping = false,
  onToggleFavorite,
  onCopy
}: Props) {
  const [iconFailed, setIconFailed] = useState(false);
  const [hasOpened, setHasOpened] = useState(isExpanded);
  const [lazyNotes, setLazyNotes] = useState<string | undefined>(undefined);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const resolvedNotes = project.releaseNotes || lazyNotes;

  useEffect(() => {
    if (isExpanded) setHasOpened(true);
  }, [isExpanded]);

  useEffect(() => {
    if (!isExpanded || resolvedNotes || !project.hasReleaseNotes) return;
    let active = true;
    setLoadingNotes(true);
    void fetchReleaseNotesForItem('docker', project.canonicalId)
      .then((text) => {
        if (active && text) setLazyNotes(text);
      })
      .finally(() => {
        if (active) setLoadingNotes(false);
      });
    return () => {
      active = false;
    };
  }, [isExpanded, resolvedNotes, project.hasReleaseNotes, project.canonicalId]);

  const safeRepoUrl = sanitizeHttpsUrl(project.githubRepo || project.repoUrl);
  const owner = project.author || deriveGitHubOwner(safeRepoUrl);
  const safeDockerHubUrl =
    sanitizeHttpsUrl(project.dockerHubUrl) || deriveDockerHubUrl(project.dockerImage);
  const ownerAvatarUrl = owner ? `https://github.com/${owner}.png?size=96` : undefined;
  const showAvatar = Boolean(ownerAvatarUrl && !iconFailed);
  const pullsText =
    typeof project.dockerPulls === 'number' && project.dockerPulls > 0
      ? formatDockerPulls(project.dockerPulls)
      : '—';
  const versionText = formatVer(project.latestVersion);
  const imageSizeText = formatImageSize(project.imageSizeBytes);
  const releaseDateRight = formatReleaseDate(project.releasePublishedAt);
  const primaryUseCase = project.useCases[0] ? USE_CASE_META[project.useCases[0]] : null;

  const verStatus = compareVersions(favRecord?.downloadedVersion, project.latestVersion);
  const hasUpdate = verStatus === 'update';
  const downloadedVerText = formatVer(favRecord?.downloadedVersion);

  const avatarNode = showAvatar ? (
    <img
      src={ownerAvatarUrl}
      alt={project.name}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setIconFailed(true)}
      className="w-10 h-10 rounded-xl border object-cover shrink-0"
      style={{
        borderColor: 'var(--nw-border)',
        backgroundColor: 'var(--nw-surface)'
      }}
    />
  ) : (
    <div
      className="w-10 h-10 rounded-xl border flex items-center justify-center text-sm font-bold shrink-0"
      style={{
        backgroundColor: 'var(--nw-surface)',
        borderColor: 'var(--nw-border)',
        color: 'var(--nw-text)'
      }}
    >
      {project.name.slice(0, 1).toUpperCase()}
    </div>
  );

  return (
    <article
      aria-expanded={isExpanded}
      onClick={(e) => {
        if (
          (e.target as HTMLElement | null)?.closest(
            'a, button, input, textarea, select, pre, code'
          )
        ) {
          return;
        }
        if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
          return;
        }
        onToggleExpand();
      }}
      className={`nw-card nw-card-press border p-4 space-y-2.5 cursor-pointer ${
        showDownloadedBanner && hasUpdate ? 'nw-card-updatable' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {safeRepoUrl ? (
            <a
              href={safeRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`打开 ${project.name} 官方仓库`}
              onClick={(e) => e.stopPropagation()}
              className="shrink-0 transition-opacity hover:opacity-85"
            >
              {avatarNode}
            </a>
          ) : (
            <div className="shrink-0">{avatarNode}</div>
          )}

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-sm font-semibold leading-snug">{project.name}</h2>
              {project.isOfficialImage && (
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] border"
                  style={{
                    backgroundColor: 'var(--nw-surface)',
                    borderColor: 'var(--nw-border)',
                    color: 'var(--nw-muted)'
                  }}
                >
                  <ShieldCheck size={10} />
                  <span>官方镜像</span>
                </span>
              )}
              {hasUpdate && (
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] border font-medium"
                  style={{
                    backgroundColor: 'var(--nw-gold-soft)',
                    borderColor: 'var(--nw-gold-border)',
                    color: 'var(--nw-gold)'
                  }}
                >
                  可更新
                </span>
              )}
            </div>

            {owner && (
              <div className="text-[11px] truncate" style={{ color: 'var(--nw-muted)' }}>
                {owner}
              </div>
            )}

            <p className="text-xs leading-relaxed pt-0.5" style={{ color: 'var(--nw-muted)' }}>
              {project.summary}
            </p>
          </div>
        </div>

        <span
          className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium nw-num"
          style={{
            backgroundColor: 'var(--nw-surface)',
            borderColor: 'var(--nw-border)',
            color: 'var(--nw-muted)'
          }}
          title={pullsText !== '—' ? `Docker Hub 拉取 ${pullsText}` : '暂无拉取数据'}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="#2496ED"
            aria-hidden="true"
          >
            <path d="M13.98 11.08h2.12v2.09h-2.12v-2.09Zm-2.9 0h2.12v2.09h-2.12v-2.09Zm-2.91 0h2.12v2.09H8.17v-2.09Zm-2.9 0h2.12v2.09H5.27v-2.09Zm2.9-2.85h2.12v2.09H8.17V8.23Zm2.91 0h2.12v2.09h-2.12V8.23Zm2.9 0h2.12v2.09h-2.12V8.23Zm-2.9-2.86h2.12v2.09h-2.12V5.37Zm10.74 6.66c-.45-.3-1.48-.41-2.28-.26-.1-.76-.52-1.42-1.31-2.02l-.45-.3-.29.45c-.37.57-.49 1.38-.42 2.04.04.35.16.71.36 1.01-.34.19-.76.33-1.18.39H2.28l-.07.4c-.16.95-.03 1.91.36 2.8.56 1.24 1.49 2.13 2.74 2.68 1.42.62 3.16.86 5.01.86 1.65 0 3.31-.26 4.78-.89 1.22-.52 2.27-1.26 3.09-2.23.96-1.13 1.54-2.51 1.79-3.95l.19-.01c.71 0 1.43-.28 1.88-.93.26-.37.4-.8.45-1.22l-.1-.64-.58-.16Z" />
          </svg>
          <span>{pullsText}</span>
        </span>
      </div>

      {/* 收藏页版本对比提示行 */}
      {showDownloadedBanner && favRecord?.downloadedVersion && (
        <div
          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] nw-num"
          style={
            hasUpdate
              ? {
                  backgroundColor: 'var(--nw-gold-soft)',
                  borderColor: 'var(--nw-gold-border)',
                  color: 'var(--nw-gold)'
                }
              : {
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }
          }
        >
          <span>
            {hasUpdate && versionText
              ? `已下载 ${downloadedVerText} → 最新 ${versionText}`
              : `已下载 ${downloadedVerText} · ${verStatus === 'current' ? '已是最新' : '已记录'}`}
          </span>
          {favRecord.downloadedAt && (
            <span className="shrink-0 opacity-85">{formatRelativeTime(favRecord.downloadedAt)}</span>
          )}
        </div>
      )}

      {/* 元信息行：分类胶囊 + 版本胶囊 + 体积胶囊，Release 日期右对齐弱色（同应用） */}
      <div
        className="flex items-center justify-between gap-2 text-[10px] nw-num"
        style={{ color: 'var(--nw-muted)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          {primaryUseCase && (
            <span
              className="px-1.5 py-0.5 rounded-full font-medium border leading-none"
              style={{
                backgroundColor: primaryUseCase.bg,
                color: primaryUseCase.fg,
                borderColor: primaryUseCase.border
              }}
            >
              {primaryUseCase.label}
            </span>
          )}
          {versionText && (
            <span
              className="px-2 py-0.5 rounded-full border leading-none"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-text)'
              }}
            >
              {versionText}
            </span>
          )}
          {imageSizeText && (
            <span
              className="px-2 py-0.5 rounded-full border leading-none"
              style={{
                backgroundColor: 'var(--nw-surface)',
                borderColor: 'var(--nw-border)',
                color: 'var(--nw-muted)'
              }}
            >
              {imageSizeText}
            </span>
          )}
        </div>
        <span className="shrink-0 opacity-80 text-right text-[11px]">
          {releaseDateRight || '—'}
        </span>
      </div>

      {/* 收起态底部操作栏：精简仅留展开提示 + 收藏 */}
      <div
        className="flex items-center justify-between gap-2 pt-2 border-t text-[11px]"
        style={{ borderColor: 'var(--nw-border)', color: 'var(--nw-muted)' }}
      >
        <span>{isExpanded ? '点击收起详情' : '点击查看更新说明与部署'}</span>
        <button
          type="button"
          aria-label={isFav ? '取消收藏容器' : '收藏容器'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(project);
          }}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
            isPopping ? 'nw-pop' : ''
          }`}
          style={
            isFav
              ? {
                  backgroundColor: 'var(--nw-gold-soft)',
                  borderColor: 'var(--nw-gold-border)',
                  color: 'var(--nw-gold)'
                }
              : {
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)',
                  color: 'var(--nw-muted)'
                }
          }
        >
          <Bookmark size={11} fill={isFav ? 'currentColor' : 'none'} />
          <span>{isFav ? '已收藏' : '收藏'}</span>
        </button>
      </div>

      {/* 展开详情：平滑过渡 + 按需懒加载更新说明，其后 AI 部署词 / Compose / 避坑 */}
      {hasOpened && (
        <div className="nw-collapse" data-open={isExpanded ? 'true' : 'false'}>
          <div className="nw-collapse-inner">
            <div
              className="pt-3 border-t space-y-3 nw-fade-in"
              style={{ borderColor: 'var(--nw-border)' }}
            >
              <div className="space-y-1.5 text-xs">
                <div className="font-semibold" style={{ color: 'var(--nw-text)' }}>
                  最新更新说明
                </div>
                {loadingNotes ? (
                  <div className="space-y-1.5 py-1 animate-pulse">
                    <div className="h-3 w-4/5 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
                    <div className="h-3 w-3/5 rounded" style={{ backgroundColor: 'var(--nw-surface)' }} />
                  </div>
                ) : (
                  <ReleaseNotesView text={resolvedNotes} />
                )}
                <div className="flex items-center gap-3 flex-wrap pt-0.5">
                  {safeRepoUrl && (
                    <a
                      href={safeRepoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline underline-offset-4"
                      style={{ color: 'var(--nw-muted)' }}
                    >
                      <span>GitHub 仓库</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                  {safeDockerHubUrl && (
                    <a
                      href={safeDockerHubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline underline-offset-4"
                      style={{ color: 'var(--nw-muted)' }}
                    >
                      <span>Docker Hub</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              </div>

              <div
                className="p-3 rounded-xl border space-y-1.5"
                style={{
                  backgroundColor: 'var(--nw-surface)',
                  borderColor: 'var(--nw-border)'
                }}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">AI 一句话部署词</span>
                  <button
                    type="button"
                    onClick={() => onCopy(project.aiPrompt, `已复制 ${project.name} AI 提示词`)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs shrink-0"
                    style={{
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-text)'
                    }}
                  >
                    <Copy size={11} />
                    <span>复制</span>
                  </button>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--nw-muted)' }}>
                  {project.aiPrompt}
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-1.5 text-[11px]"
                style={{ color: 'var(--nw-muted)' }}
              >
                <span
                  className="px-2 py-0.5 rounded border"
                  style={{ borderColor: 'var(--nw-border)' }}
                >
                  难度：{DIFFICULTY_LABELS[project.difficulty]}
                </span>
                {project.hardware && (
                  <span
                    className="px-2 py-0.5 rounded border"
                    style={{ borderColor: 'var(--nw-border)' }}
                  >
                    硬件：{project.hardware}
                  </span>
                )}
                {project.dockerImage && (
                  <span
                    className="px-2 py-0.5 rounded border font-mono truncate max-w-full"
                    style={{ borderColor: 'var(--nw-border)' }}
                  >
                    {project.dockerImage}
                  </span>
                )}
              </div>

              {project.compose && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">docker-compose.yml</span>
                    <button
                      type="button"
                      onClick={() =>
                        onCopy(project.compose!, `已复制 ${project.name} Compose 配置`)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--nw-surface)',
                        borderColor: 'var(--nw-border)',
                        color: 'var(--nw-text)'
                      }}
                    >
                      <Copy size={12} />
                      <span>复制 Compose</span>
                    </button>
                  </div>
                  <pre
                    className="p-3 rounded-xl border text-xs overflow-x-auto font-mono leading-relaxed"
                    style={{
                      backgroundColor: 'var(--nw-bg)',
                      borderColor: 'var(--nw-border)',
                      color: 'var(--nw-muted)'
                    }}
                  >
                    {project.compose}
                  </pre>
                </div>
              )}

              {project.pitfalls && project.pitfalls.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-medium">避坑清单</div>
                  <ul
                    className="list-disc pl-4 space-y-1 text-xs"
                    style={{ color: 'var(--nw-muted)' }}
                  >
                    {project.pitfalls.map((tip, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {tip}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
