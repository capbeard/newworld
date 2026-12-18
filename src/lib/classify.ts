import type { AppCategory } from '@/types/contract';

const EXPLICIT_MAP: Record<string, AppCategory> = {
  media: 'media',
  video: 'media',
  entertainment: 'media',
  music: 'media',
  books: 'media',
  reading: 'media',
  photo: 'media',
  tool: 'tool',
  tools: 'tool',
  utilities: 'tool',
  utility: 'tool',
  productivity: 'tool',
  developer: 'tool',
  proxy: 'proxy',
  network: 'proxy',
  networking: 'proxy',
  vpn: 'proxy',
  game: 'game',
  games: 'game',
  gaming: 'game'
};

const MEDIA_RE =
  /短剧|影视|电影|视频|动漫|追剧|弹幕|漫画|小说|听书|音乐|喜马拉雅|播放器|直播|书库|相册|抖音|b站|bilibili|youtube|emby|plex|jellyfin|iptv|player|video|comic|manga|novel|music|audio|fm|tv/i;
const PROXY_RE =
  /代理|节点|分流|翻墙|科学|梯子|clash|mihomo|sing-box|v2ray|surge|loon|quantumult|shadowrocket|stash|nekobox|wireguard|vpn|proxy|tunnel/i;
const GAME_RE =
  /游戏|手柄|串流|模拟器|任天堂|moonlight|retro|game|play|emulator|steam|switch|psp|gba/i;
const TOOL_RE =
  /工具|签名|侧载|软件源|管理|下载|文件|终端|浏览器|清理|效率|笔记|密码|备份|录音|插件|开源|助手|客户端|store|sign|ipa|apk|repo|file|ssh|term|util|tool|manager|reader|recorder/i;

/**
 * Normalize app category across built-in and third-party AltSource entries
 * so items do not collapse into "other".
 */
export function classifyAppCategory(
  name: string,
  summary: string,
  rawCategory?: unknown
): AppCategory {
  if (typeof rawCategory === 'string') {
    const mapped = EXPLICIT_MAP[rawCategory.trim().toLowerCase()];
    if (mapped) return mapped;
  }

  const text = `${name} ${summary}`;
  if (PROXY_RE.test(text)) return 'proxy';
  if (MEDIA_RE.test(text)) return 'media';
  if (GAME_RE.test(text)) return 'game';
  if (TOOL_RE.test(text)) return 'tool';
  return 'other';
}
