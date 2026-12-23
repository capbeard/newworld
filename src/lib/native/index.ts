export { initNativeShell } from './bootstrap';
export { installExternalLinkInterceptor, openExternalUrl } from './externalLinks';
export { getRemoteDataBaseUrl, nativeFetchJson } from './http';
export { getNativeCapabilities, isNativeApp, isNativeIos } from './platform';
export type { NativeCapabilities } from './platform';
export { syncNativeStatusBar } from './statusBar';
