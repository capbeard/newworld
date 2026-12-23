import { openInSignerWithFallback } from './signers';

export interface OpenLcSignOptions {
  lcSignUrl: string;
  ipaUrl: string;
  fileName?: string;
  onOpened?: () => void;
  onFallbackCopy: (ipaUrl: string, message: string) => void;
}

/**
 * 兼容旧入口：委托至统一 signers.ts。
 */
export async function openInLcSignWithFallback({
  lcSignUrl,
  ipaUrl,
  fileName,
  onOpened,
  onFallbackCopy
}: OpenLcSignOptions): Promise<void> {
  if (!lcSignUrl || !ipaUrl) return;
  let resolvedName = fileName || 'app.ipa';
  if (!fileName) {
    try {
      const parsed = new URL(lcSignUrl);
      const qName = parsed.searchParams.get('name');
      if (qName) resolvedName = qName;
    } catch {
      // ignore
    }
  }
  return openInSignerWithFallback({
    signerId: 'lcsign',
    ipaUrl,
    fileName: resolvedName,
    onOpened,
    onFallbackCopy
  });
}
