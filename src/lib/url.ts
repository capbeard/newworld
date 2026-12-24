function parseHttpsUrl(raw: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!/^https:\/\//i.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return /[\s\u0080-\uffff]/.test(trimmed) ? parsed.toString() : trimmed;
  } catch {
    try {
      const encoded = encodeURI(trimmed);
      const parsed = new URL(encoded);
      return parsed.protocol === 'https:' ? parsed.toString() : undefined;
    } catch {
      return undefined;
    }
  }
}

/** Strict https:-only URL validation for external links and custom sources. */
export function isSafeHttpsUrl(raw: string): boolean {
  return Boolean(parseHttpsUrl(raw));
}

/** Return trimmed (or safely percent-encoded) https URL or undefined when unsafe/invalid. */
export function sanitizeHttpsUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  return parseHttpsUrl(raw);
}

/** Allow relative internal paths (single leading slash) or strict https: external URLs. */
export function sanitizeSafeHref(
  raw?: string
): { href: string; external: boolean } | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return { href: trimmed, external: false };
  }
  if (isSafeHttpsUrl(trimmed)) {
    return { href: trimmed, external: true };
  }
  return undefined;
}

/** Allow local static source icon paths under /icons/ or strict https: external URLs. */
export function sanitizeAvatarSrc(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('/icons/') &&
    !trimmed.startsWith('//') &&
    !trimmed.includes('..') &&
    !/\s/.test(trimmed)
  ) {
    return trimmed;
  }
  return isSafeHttpsUrl(trimmed) ? trimmed : undefined;
}
