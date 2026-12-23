import { AppLauncher } from '@capacitor/app-launcher';
import type { IosSignerId } from '@/types/contract';
import { getNativeCapabilities, isNativeApp } from './platform';

export interface IosSignerDef {
  id: IosSignerId;
  name: string;
  shortLabel: string;
  scheme: string;
  note: string;
}

/**
 * 仅收录已核验公开仓库源码/官方文档 URL Scheme 的 iOS 签名与安装工具。
 * - LCSign: loadcontroller://import?url=<encoded>&name=<encoded>
 * - Feather: feather://install/<raw https:// URL>（源码 URL+validateScheme.swift 校验明文 https://）
 * - SideStore: sidestore://install?url=<encoded>（SideStore URLHandler.swift）
 * - AltStore: altstore://install?url=<encoded>（AltStore AppDelegate.swift）
 * - TrollStore: apple-magnifier://install?url=<encoded>（TrollStore README）
 */
export const IOS_SIGNERS: readonly IosSignerDef[] = [
  {
    id: 'lcsign',
    name: 'LCSign',
    shortLabel: 'LCSign',
    scheme: 'loadcontroller://',
    note: '证书自签工具（默认推荐）'
  },
  {
    id: 'feather',
    name: 'Feather',
    shortLabel: 'Feather',
    scheme: 'feather://',
    note: '开源证书签名器'
  },
  {
    id: 'sidestore',
    name: 'SideStore',
    shortLabel: 'SideStore',
    scheme: 'sidestore://',
    note: '免费 Apple ID 无线自签'
  },
  {
    id: 'altstore',
    name: 'AltStore',
    shortLabel: 'AltStore',
    scheme: 'altstore://',
    note: '免费 Apple ID 经典自签'
  },
  {
    id: 'trollstore',
    name: 'TrollStore',
    shortLabel: '巨魔',
    scheme: 'apple-magnifier://',
    note: '巨魔永久安装（支持版本）'
  }
] as const;

export function getSignerById(id?: IosSignerId | string | null): IosSignerDef {
  return IOS_SIGNERS.find((s) => s.id === id) || IOS_SIGNERS[0];
}

export function buildSignerUrl(signerId: IosSignerId, ipaUrl: string, fileName: string): string {
  switch (signerId) {
    case 'feather':
      // Feather's URL+validateScheme.swift expects raw unencoded https:// right after "/install/"
      return `feather://install/${ipaUrl}`;
    case 'sidestore':
      return `sidestore://install?url=${encodeURIComponent(ipaUrl)}`;
    case 'altstore':
      return `altstore://install?url=${encodeURIComponent(ipaUrl)}`;
    case 'trollstore':
      return `apple-magnifier://install?url=${encodeURIComponent(ipaUrl)}`;
    case 'lcsign':
    default:
      return `loadcontroller://import?url=${encodeURIComponent(ipaUrl)}&name=${encodeURIComponent(fileName)}`;
  }
}

export interface OpenSignerOptions {
  signerId: IosSignerId;
  ipaUrl: string;
  fileName: string;
  onOpened?: () => void;
  onFallbackCopy: (ipaUrl: string, message: string) => void;
}

/**
 * 打开指定 iOS 签名/安装工具；未安装或无法拉起时自动复制 .ipa 直链回退。
 */
export async function openInSignerWithFallback({
  signerId,
  ipaUrl,
  fileName,
  onOpened,
  onFallbackCopy
}: OpenSignerOptions): Promise<void> {
  if (!ipaUrl) return;
  const signer = getSignerById(signerId);
  const targetUrl = buildSignerUrl(signer.id, ipaUrl, fileName);
  const fallbackMsg = `未检测到 ${signer.name}，已复制 .ipa 直链，请在签名工具中粘贴导入`;

  const caps = getNativeCapabilities();
  if (isNativeApp() && caps.appLauncher) {
    try {
      const can = await AppLauncher.canOpenUrl({ url: signer.scheme });
      if (!can.value) {
        onFallbackCopy(ipaUrl, fallbackMsg);
        return;
      }
      const opened = await AppLauncher.openUrl({ url: targetUrl });
      if (opened.completed) {
        onOpened?.();
        return;
      }
    } catch {
      // Fall through to copy fallback
    }
    onFallbackCopy(ipaUrl, fallbackMsg);
    return;
  }

  let leftPage = false;
  const markLeft = () => {
    leftPage = true;
    cleanup();
    onOpened?.();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') markLeft();
  };
  const cleanup = () => {
    window.removeEventListener('pagehide', markLeft);
    window.removeEventListener('blur', markLeft);
    document.removeEventListener('visibilitychange', onVisibility);
  };

  window.addEventListener('pagehide', markLeft, { once: true });
  window.addEventListener('blur', markLeft, { once: true });
  document.addEventListener('visibilitychange', onVisibility);

  try {
    window.location.href = targetUrl;
  } catch {
    cleanup();
    onFallbackCopy(ipaUrl, fallbackMsg);
    return;
  }

  window.setTimeout(() => {
    cleanup();
    if (!leftPage && document.visibilityState !== 'hidden') {
      onFallbackCopy(ipaUrl, fallbackMsg);
    }
  }, 1100);
}
