function parseUrlWithProtocols(raw: string, allowedProtocols: ReadonlySet<string>): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const protoMatch = trimmed.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (!protoMatch) return undefined;
  const proto = `${protoMatch[1].toLowerCase()}:`;
  if (!allowedProtocols.has(proto)) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (!allowedProtocols.has(parsed.protocol)) return undefined;
    return /[\s\u0080-\uffff]/.test(trimmed) ? parsed.toString() : trimmed;
  } catch {
    try {
      const encoded = encodeURI(trimmed);
      const parsed = new URL(encoded);
      return allowedProtocols.has(parsed.protocol) ? parsed.toString() : undefined;
    } catch {
      return undefined;
    }
  }
}

const HTTPS_ONLY = new Set(['https:']);
const HTTP_OR_HTTPS = new Set(['https:', 'http:']);

/** Strict https:-only URL validation for public external links. */
export function isSafeHttpsUrl(raw: string): boolean {
  return Boolean(parseUrlWithProtocols(raw, HTTPS_ONLY));
}

/** Return trimmed (or safely percent-encoded) https URL or undefined when unsafe/invalid. */
export function sanitizeHttpsUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  return parseUrlWithProtocols(raw, HTTPS_ONLY);
}

/** Allow https: and http: (e.g. Tailscale 100.x / LAN / localhost / *.local) for custom sources. */
export function isSafeSourceUrl(raw: string): boolean {
  return Boolean(parseUrlWithProtocols(raw, HTTP_OR_HTTPS));
}

/** Return trimmed (or safely percent-encoded) http/https URL for custom sources & their assets. */
export function sanitizeSourceUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  return parseUrlWithProtocols(raw, HTTP_OR_HTTPS);
}

/** Match Polaris itself across new and legacy bundle IDs / author metadata. */
export function isPolarisSelfApp(app: {
  bundleId?: string;
  canonicalId?: string;
  name?: string;
  author?: string;
}): boolean {
  const bid = String(app.bundleId || '').trim().toLowerCase();
  const cid = String(app.canonicalId || '').trim().toLowerCase();
  if (
    bid === 'app.polaris.ios' ||
    bid === 'app.newworld.ios' ||
    cid === 'ios:app.polaris.ios' ||
    cid === 'ios:app.newworld.ios'
  ) {
    return true;
  }
  return (
    String(app.name || '').trim().toLowerCase() === 'polaris' &&
    String(app.author || '').trim().toLowerCase() === 'capbeard'
  );
}

/** Detect default GitHub author avatar URLs (or missing URL) that should fall back to Polaris icon. */
export function isGitHubAvatarUrl(rawUrl?: string): boolean {
  if (!rawUrl || !rawUrl.trim()) return true;
  return /^https?:\/\/(?:avatars\.githubusercontent\.com\/|github\.com\/capbeard\.png)/i.test(
    rawUrl.trim()
  );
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
  return isSafeSourceUrl(trimmed) ? trimmed : undefined;
}
