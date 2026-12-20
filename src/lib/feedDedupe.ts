/**
 * Cross-source title similarity deduplication helper.
 * Normalizes titles and computes character 2-gram Dice coefficient so duplicate
 * news events across RSS / hotrank / TG sources are collapsed cleanly.
 */
export function normalizeFeedTitle(title: string): string {
  return String(title || '')
    .toLowerCase()
    .replace(/^[【\[][^\]】]{1,12}[】\]]\s*/g, '')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

function buildBigrams(normalized: string): Set<string> {
  const grams = new Set<string>();
  if (normalized.length < 2) {
    if (normalized) grams.add(normalized);
    return grams;
  }
  for (let i = 0; i < normalized.length - 1; i++) {
    grams.add(normalized.slice(i, i + 2));
  }
  return grams;
}

export function titleDiceSimilarity(normA: string, normB: string): number {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.length < 8 || normB.length < 8) return 0;
  const a = buildBigrams(normA);
  const b = buildBigrams(normB);
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const g of a) {
    if (b.has(g)) overlap += 1;
  }
  return (2 * overlap) / (a.size + b.size);
}

/**
 * Deduplicate items across sources while preserving the first (preferred) item.
 */
export function dedupeCrossSourceItems<T extends { title: string; sourceId?: string }>(
  items: T[],
  threshold = 0.62
): T[] {
  const kept: Array<{ item: T; norm: string }> = [];
  for (const item of items) {
    const norm = normalizeFeedTitle(item.title);
    if (!norm) continue;
    let isDup = false;
    for (const entry of kept) {
      if (entry.norm === norm) {
        isDup = true;
        break;
      }
      if (titleDiceSimilarity(entry.norm, norm) >= threshold) {
        isDup = true;
        break;
      }
    }
    if (!isDup) {
      kept.push({ item, norm });
    }
  }
  return kept.map((entry) => entry.item);
}
