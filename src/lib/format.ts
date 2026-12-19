export function formatGitHubStars(num?: number): string | null {
  if (typeof num !== 'number' || num <= 0 || !Number.isFinite(num)) return null;
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(num));
}

export function formatDockerPulls(num?: number): string | null {
  if (typeof num !== 'number' || num <= 0 || !Number.isFinite(num)) return null;
  if (num >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  }
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(num));
}
