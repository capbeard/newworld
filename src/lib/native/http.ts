import { CapacitorHttp } from '@capacitor/core';

const DEFAULT_REMOTE_DATA_BASE = 'https://newworld.finn199502.workers.dev/data';

export function getRemoteDataBaseUrl(): string {
  const raw =
    import.meta.env.PUBLIC_NATIVE_DATA_BASE_URL ||
    import.meta.env.PUBLIC_DATA_BASE_URL ||
    DEFAULT_REMOTE_DATA_BASE;
  const trimmed = String(raw).trim().replace(/\/+$/, '');
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return DEFAULT_REMOTE_DATA_BASE;
}

async function fetchBundledJsonFallback<T>(cleanPath: string, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`/data/${cleanPath}`, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`内置快照读取失败（HTTP ${res.status}）`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 原生壳数据拉取：优先通过 CapacitorHttp 直连线上同源 JSON（与 PWA 完全同数据），
 * 网络失败或超时时自动降级读取随包内置的 /data/* 快照，保证冷启动与弱网不白屏。
 */
export async function nativeFetchJson<T>(
  relativePath: string,
  opts?: { timeoutMs?: number; bypassCache?: boolean }
): Promise<T> {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const cleanPath = relativePath.replace(/^\/+/, '');
  const remoteBase = getRemoteDataBaseUrl();
  const url = opts?.bypassCache
    ? `${remoteBase}/${cleanPath}?t=${Date.now()}`
    : `${remoteBase}/${cleanPath}`;

  try {
    const res = await CapacitorHttp.get({
      url,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      headers: {
        Accept: 'application/json',
        ...(opts?.bypassCache ? { 'Cache-Control': 'no-cache' } : {})
      }
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`数据请求失败（HTTP ${res.status}）`);
    }
    if (typeof res.data === 'string') {
      return JSON.parse(res.data) as T;
    }
    return res.data as T;
  } catch (remoteErr) {
    try {
      return await fetchBundledJsonFallback<T>(cleanPath, Math.min(timeoutMs, 4000));
    } catch {
      throw remoteErr instanceof Error ? remoteErr : new Error('数据加载失败');
    }
  }
}
