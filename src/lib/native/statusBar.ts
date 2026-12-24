import { StatusBar, Style } from '@capacitor/status-bar';
import { getNativeCapabilities, isNativeIos } from './platform';

let watching = false;

async function applyStatusBarStyle(): Promise<void> {
  const caps = getNativeCapabilities();
  if (!caps.isNative || !caps.statusBar) return;

  const theme = document.documentElement.getAttribute('data-theme');
  const isLight = theme === 'light';
  try {
    if (isNativeIos()) {
      await StatusBar.setOverlaysWebView({ overlay: true });
    }
    // StatusBar Style.Dark = 深色背景配浅色文字；Style.Light = 浅色背景配深色文字
    await StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark });
  } catch {
    // Silent degrade if status bar API is unavailable on this OS build
  }
}

export function syncNativeStatusBar(): void {
  if (!getNativeCapabilities().isNative || typeof document === 'undefined') return;
  void applyStatusBarStyle();

  if (watching) return;
  watching = true;

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes' && m.attributeName === 'data-theme') {
        void applyStatusBarStyle();
        break;
      }
    }
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });

  window.addEventListener('polaris:storage-change', () => {
    void applyStatusBarStyle();
  });
}
