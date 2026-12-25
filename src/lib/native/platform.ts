import { Capacitor } from '@capacitor/core';

export interface NativeCapabilities {
  isNative: boolean;
  platform: 'ios' | 'android' | 'web';
  browser: boolean;
  statusBar: boolean;
  app: boolean;
  appLauncher: boolean;
  localNotifications: boolean;
  haptics: boolean;
  /** MVP 无 APNs 服务端，严格为 false，禁止展示假入口 */
  pushNotifications: false;
  /** 仅真实探测到 iCloud 容器能力才为 true，MVP 默认隐藏入口 */
  icloudSync: false;
  /** 第 3 段接入分享扩展与 App Group 探测 */
  appGroup: false;
}

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeIos(): boolean {
  if (!isNativeApp()) return false;
  try {
    return Capacitor.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

export function getNativeCapabilities(): NativeCapabilities {
  const native = isNativeApp();
  const rawPlatform = native ? Capacitor.getPlatform() : 'web';
  const platform: 'ios' | 'android' | 'web' =
    rawPlatform === 'ios' ? 'ios' : rawPlatform === 'android' ? 'android' : 'web';

  const hasPlugin = (name: string): boolean => {
    if (!native) return false;
    try {
      return Capacitor.isPluginAvailable(name);
    } catch {
      return false;
    }
  };

  return {
    isNative: native,
    platform,
    browser: hasPlugin('Browser'),
    statusBar: hasPlugin('StatusBar'),
    app: hasPlugin('App'),
    appLauncher: hasPlugin('AppLauncher'),
    localNotifications: hasPlugin('LocalNotifications'),
    haptics: hasPlugin('Haptics'),
    pushNotifications: false,
    icloudSync: false,
    appGroup: false
  };
}
