import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Polaris Capacitor 9 配置（SwiftUI + SPM）
 * Bundle ID 采用常规值，使用个人/显式 App ID 证书或 LCSign 签名时可自由改写。
 */
const config: CapacitorConfig = {
  appId: 'app.newworld.ios',
  appName: 'Polaris',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#090b10',
    allowsLinkPreview: false,
    scrollEnabled: true
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#090b10'
    }
  }
};

export default config;
