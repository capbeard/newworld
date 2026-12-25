import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNativeApp } from './platform';

export type HapticKind = 'light' | 'medium' | 'selection' | 'success';

/**
 * 原生轻触觉反馈封装（仅 Capacitor iOS/Android 生效，Web/PWA 静默忽略）。
 */
export function triggerHaptic(kind: HapticKind): void {
  if (!isNativeApp()) return;
  try {
    if (!Capacitor.isPluginAvailable('Haptics')) return;
    if (kind === 'selection') {
      void Haptics.selectionChanged().catch(() => {});
      return;
    }
    if (kind === 'success') {
      void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
      return;
    }
    void Haptics.impact({
      style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light
    }).catch(() => {});
  } catch {
    // Never throw from tactile feedback
  }
}
