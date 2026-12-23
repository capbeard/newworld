import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const PIPELINE_DIR = __dirname;
export const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');

export async function readJsonSafe(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export const DATA_SCHEMA_VERSION = 1;

export function withContractEnvelope(payload, nowIso = new Date().toISOString()) {
  const base = payload && typeof payload === 'object' ? payload : {};
  const generatedAt =
    typeof base.generatedAt === 'string' && base.generatedAt.trim()
      ? base.generatedAt.trim()
      : typeof base.updatedAt === 'string' && base.updatedAt.trim()
        ? base.updatedAt.trim()
        : nowIso;
  const envelope = {
    schemaVersion: DATA_SCHEMA_VERSION,
    generatedAt,
    ...(typeof base.minAppVersion === 'string' && base.minAppVersion.trim()
      ? { minAppVersion: base.minAppVersion.trim() }
      : {})
  };
  return { ...envelope, ...base, schemaVersion: DATA_SCHEMA_VERSION, generatedAt };
}

export async function writeJsonPretty(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export async function writeCatalogWithSplitNotes(fullJsonPath, payload) {
  const nowIso = new Date().toISOString();
  const wrappedFull = withContractEnvelope(payload, nowIso);
  await writeJsonPretty(fullJsonPath, wrappedFull);
  const dir = path.dirname(fullJsonPath);
  const base = path.basename(fullJsonPath, '.json');
  const items = Array.isArray(wrappedFull?.items) ? wrappedFull.items : [];
  const notes = {};
  const slimItems = items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const { releaseNotes, ...rest } = item;
    const rawId = String(rest.canonicalId || rest.id || '').trim();
    const normalizedId = rawId && !rawId.includes(':') ? `${base}:${rawId}` : rawId;
    if (typeof releaseNotes === 'string' && releaseNotes.trim()) {
      if (normalizedId) notes[normalizedId] = releaseNotes.trim();
      return { ...rest, hasReleaseNotes: true };
    }
    return rest;
  });
  const indexPath = path.join(dir, `${base}-index.json`);
  const notesPath = path.join(dir, `${base}-notes.json`);
  await fs.writeFile(
    indexPath,
    JSON.stringify(
      withContractEnvelope(
        {
          version: wrappedFull?.version || 3,
          updatedAt: wrappedFull?.updatedAt || nowIso,
          ...(wrappedFull?.minAppVersion ? { minAppVersion: wrappedFull.minAppVersion } : {}),
          items: slimItems
        },
        wrappedFull.generatedAt
      )
    ),
    'utf8'
  );
  await fs.writeFile(
    notesPath,
    JSON.stringify(
      withContractEnvelope(
        {
          version: wrappedFull?.version || 3,
          updatedAt: wrappedFull?.updatedAt || nowIso,
          ...(wrappedFull?.minAppVersion ? { minAppVersion: wrappedFull.minAppVersion } : {}),
          notes
        },
        wrappedFull.generatedAt
      )
    ),
    'utf8'
  );
}

export function stripEmoji(input) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\uFE0F\u200D]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 8500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonSafe(url, headers = {}, timeoutMs = 8500) {
  try {
    const mergedHeaders = { Accept: 'application/json', 'User-Agent': 'newworld-pipeline/1.2', ...headers };
    if (url.startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN) {
      mergedHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    const res = await fetchWithTimeout(url, { headers: mergedHeaders }, timeoutMs);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchTextSafe(url, timeoutMs = 9500) {
  try {
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; NewWorldPipeline/1.2)',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
        }
      },
      timeoutMs
    );
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export function extractGitHubOwnerRepo(url) {
  if (typeof url !== 'string') return null;
  const ghMatch = url.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
  if (ghMatch) return ghMatch[1].replace(/\.git$/i, '');
  const rawMatch = url.match(/^https:\/\/raw\.githubusercontent\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
  if (rawMatch) return rawMatch[1];
  return null;
}

/**
 * Batch-query GitHub repository stars & pushed_at using Search API (8 repos/query)
 * so both local runs (no GITHUB_TOKEN) and CI runs avoid 60/hr core rate limits.
 */
export async function fetchGitHubBatchRepos(ownerRepos, chunkSize = 8) {
  const unique = [...new Set((ownerRepos || []).map((r) => String(r || '').trim()).filter((r) => /^[^/\s]+\/[^/\s]+$/.test(r)))];
  const map = new Map();
  if (unique.length === 0) return map;

  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const q = chunk.map((r) => `repo:${r}`).join(' ');
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=30`;
    const data = await fetchJsonSafe(url, {}, 10000);
    if (data && Array.isArray(data.items)) {
      for (const item of data.items) {
        const full = String(item?.full_name || '').toLowerCase();
        if (!full) continue;
        map.set(full, {
          stars: typeof item.stargazers_count === 'number' ? item.stargazers_count : undefined,
          pushedAt: typeof item.pushed_at === 'string' ? item.pushed_at : undefined,
          htmlUrl: typeof item.html_url === 'string' ? item.html_url : `https://github.com/${item.full_name}`,
          description: stripEmoji(String(item.description || ''))
        });
      }
    }
    if (i + chunkSize < unique.length) {
      await sleep(process.env.GITHUB_TOKEN ? 350 : 1250);
    }
  }
  return map;
}

export function extractPreferredChineseSection(raw) {
  let text = String(raw || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<a\s+[^>]*><\/a>/gi, '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!text) return '';

  // Remove top bilingual switcher lines such as:
  //   "English | [简体中文](...)" / "[English](...) | 简体中文" / "**目录 / Contents**：..."
  text = text
    .replace(
      /^(?:(?:\[?English\]?(?:\([^)]*\))?)\s*[|｜·/]\s*(?:\[?(?:简体中文|中文|繁體中文)\]?(?:\([^)]*\))?)|(?:\[?(?:简体中文|中文|繁體中文)\]?(?:\([^)]*\))?)\s*[|｜·/]\s*(?:\[?English\]?(?:\([^)]*\))?))\s*\n+/i,
      ''
    )
    .replace(/^\*{0,2}目录\s*\/\s*Contents\*{0,2}\s*[:：][^\n]*\n+/im, '')
    .trim();

  const countZh = (s) => (String(s || '').match(/[\u4e00-\u9fff]/g) || []).length;
  const totalZh = countZh(text);
  if (totalZh < 15) return text;

  const lines = text.split('\n');

  // Case 1: Explicit Chinese heading exists (handles English-first & Chinese-second like MeloX/Silverphase/AirBeep)
  const zhHeadingRe =
    /^#{1,4}\s*(?:简体中文|中文(?:\s*(?:版|版本|说明|更新|日志|[/／·|-].*))?|更新日志|更新内容|更新说明|发行说明|主要更新|核心修复与优化)\s*$/i;
  const enHeadingRe =
    /^#{1,3}\s*(?:english(?:\s*(?:version|notes|changelog|[/／·|-].*))?|changelog\s*\(en\)|release\s+notes\s*\(en\)|what'?s\s+changed\s*\(en\))\s*$/i;

  let firstZhIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (zhHeadingRe.test(trimmed)) {
      firstZhIdx = i;
      break;
    }
  }

  if (firstZhIdx !== -1) {
    // Only trim earlier lines if they look like a separate English section before the Chinese heading
    const beforeText = lines.slice(0, firstZhIdx).join('\n');
    const beforeLatin = (beforeText.match(/[A-Za-z]/g) || []).length;
    const beforeZh = countZh(beforeText);
    const shouldDropBefore =
      firstZhIdx > 0 &&
      beforeLatin >= 40 &&
      (beforeZh <= Math.max(8, beforeLatin * 0.08) || /#{1,3}\s*English\b/i.test(beforeText));

    let endIdx = lines.length;
    for (let j = firstZhIdx + 1; j < lines.length; j++) {
      const trimmed = lines[j].trim();
      if (enHeadingRe.test(trimmed)) {
        endIdx = j;
        break;
      }
    }

    if (shouldDropBefore) {
      const headingLine = lines[firstZhIdx].trim();
      const isGenericLangHeader = /^#{1,4}\s*(?:简体中文|中文)\s*$/i.test(headingLine);
      const startLine = isGenericLangHeader ? firstZhIdx + 1 : firstZhIdx;
      const zhBlock = lines.slice(startLine, endIdx).join('\n').replace(/\n*[-*_]{3,}\s*$/, '').trim();
      if (countZh(zhBlock) >= 15) return zhBlock;
    } else if (endIdx < lines.length) {
      const zhBlock = lines.slice(0, endIdx).join('\n').replace(/\n*[-*_]{3,}\s*$/, '').trim();
      if (countZh(zhBlock) >= 15) return zhBlock;
    }
  }

  // Case 2: Chinese text comes first, followed by an English heading or horizontal divider + pure English block
  let zhSeenBeforeHeading = 0;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const isEnDivider =
      enHeadingRe.test(trimmed) ||
      /^(?:#{1,4}\s*)?(?:english(?:\s+(?:version|notes|changelog))?|changelog\s*\(en\)|what'?s\s+changed(?:\s*\(en\))?)[:\s]*$/i.test(
        trimmed
      ) ||
      /^[-*_]{3,}\s*$/.test(trimmed);

    if (isEnDivider && zhSeenBeforeHeading >= 15) {
      const rest = lines.slice(i + 1).join('\n');
      const restZh = countZh(rest);
      const restLatin = (rest.match(/[A-Za-z]/g) || []).length;
      if (restLatin >= 40 && restZh <= Math.max(5, restLatin * 0.06)) {
        return lines.slice(0, i).join('\n').trim();
      }
    }
    zhSeenBeforeHeading += countZh(trimmed);
  }

  return text;
}

export function cleanReleaseBody(raw, maxLen = 1200) {
  if (typeof raw !== 'string') return undefined;
  const preferred = extractPreferredChineseSection(raw);
  const cleaned = stripEmoji(
    preferred
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
      .replace(/\r\n/g, '\n')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return undefined;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen).trim()}...` : cleaned;
}

function extractVersionSectionFromChangelog(md, latestVersion) {
  const text = String(md || '').replace(/\r\n/g, '\n').trim();
  if (!text) return '';
  const lines = text.split('\n');
  const normVer = String(latestVersion || '').trim().replace(/^v/i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let startIdx = -1;

  if (normVer) {
    const exactRe = new RegExp(`^##\\s+\\[?v?${normVer}(?:\\]|\\b|\\s|-|$)`, 'i');
    startIdx = lines.findIndex((l) => exactRe.test(l.trim()));
  }
  if (startIdx === -1) {
    startIdx = lines.findIndex((l) => /^##\s+\[?v?\d+\.\d+/i.test(l.trim()));
  }
  if (startIdx === -1) {
    return text;
  }

  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i].trim())) {
      endIdx = i;
      break;
    }
  }
  // Skip the version heading itself if it just repeats the version number
  return lines.slice(startIdx + 1, endIdx).join('\n').trim();
}

export async function resolveOfficialChineseReleaseNotes(rawBody, latestVersion, maxLen = 1200) {
  if (typeof rawBody !== 'string' || !rawBody.trim()) return undefined;
  const head = rawBody.slice(0, 600);
  const zhLinkMatch = head.match(
    /\[(?:简体中文|中文(?:更新日志|说明)?)\]\((https:\/\/github\.com\/([^/\s)]+)\/([^/\s)]+)\/blob\/([^/\s)]+)\/([^)\s#]+\.md))(?:#[^)\s]*)?\)/i
  );
  if (zhLinkMatch) {
    const [, , owner, repo, ref, filePath] = zhLinkMatch;
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${filePath}`;
    const md = await fetchTextSafe(rawUrl, 8500);
    if (md) {
      const section = extractVersionSectionFromChangelog(md, latestVersion);
      const zhCount = (section.match(/[\u4e00-\u9fff]/g) || []).length;
      if (zhCount >= 15) {
        return cleanReleaseBody(section, maxLen);
      }
    }
  }
  return cleanReleaseBody(rawBody, maxLen);
}

export async function fetchGitHubMetrics(ownerRepo, wantedExt = '') {
  if (!ownerRepo) return null;
  const repo = await fetchJsonSafe(`https://api.github.com/repos/${ownerRepo}`);
  if (!repo || typeof repo !== 'object') return null;

  const stars = typeof repo.stargazers_count === 'number' ? repo.stargazers_count : undefined;
  let updatedAt = typeof repo.pushed_at === 'string' ? repo.pushed_at : undefined;
  let publishedAt;
  let releaseNotes;
  let latestVersion;
  let releaseUrl;
  let assetUrl;
  let assetSize;

  const release = await fetchJsonSafe(`https://api.github.com/repos/${ownerRepo}/releases/latest`);
  if (release && typeof release === 'object') {
    if (typeof release.tag_name === 'string' && release.tag_name) {
      latestVersion = release.tag_name.replace(/^v/i, '');
    }
    if (typeof release.published_at === 'string' && release.published_at) {
      publishedAt = release.published_at;
      updatedAt = release.published_at;
    }
    releaseNotes = await resolveOfficialChineseReleaseNotes(release.body, latestVersion);
    if (typeof release.html_url === 'string' && release.html_url.startsWith('https://')) {
      releaseUrl = release.html_url;
    }
    if (wantedExt && Array.isArray(release.assets)) {
      const extLower = `.${wantedExt.toLowerCase()}`;
      const matched =
        release.assets.find((a) => {
          const n = String(a?.name || '').toLowerCase();
          return n.endsWith(extLower) && !/debug|arm64-v8a-debug|armeabi/i.test(n);
        }) ||
        release.assets.find((a) => String(a?.name || '').toLowerCase().endsWith(extLower));
      if (matched && typeof matched.browser_download_url === 'string' && matched.browser_download_url.startsWith('https://')) {
        assetUrl = matched.browser_download_url;
        assetSize = typeof matched.size === 'number' ? matched.size : undefined;
      }
    }
  }

  return {
    htmlUrl: `https://github.com/${ownerRepo}`,
    stars,
    updatedAt,
    publishedAt,
    releaseNotes,
    latestVersion,
    releaseUrl,
    assetUrl,
    assetSize
  };
}

export async function fetchGitHubLatestReleaseOnly(ownerRepo, wantedExt = '') {
  if (!ownerRepo) return null;
  const release = await fetchJsonSafe(`https://api.github.com/repos/${ownerRepo}/releases/latest`);
  if (!release || typeof release !== 'object') return null;
  const latestVersion = typeof release.tag_name === 'string' && release.tag_name
    ? release.tag_name.replace(/^v/i, '')
    : undefined;
  const publishedAt = typeof release.published_at === 'string' && release.published_at
    ? release.published_at
    : undefined;
  const updatedAt = publishedAt;
  const releaseNotes = await resolveOfficialChineseReleaseNotes(release.body, latestVersion);
  const releaseUrl = typeof release.html_url === 'string' && release.html_url.startsWith('https://')
    ? release.html_url
    : undefined;
  let assetUrl;
  let assetSize;
  if (wantedExt && Array.isArray(release.assets)) {
    const extLower = `.${wantedExt.toLowerCase()}`;
    const matched =
      release.assets.find((a) => {
        const n = String(a?.name || '').toLowerCase();
        return n.endsWith(extLower) && !/debug|arm64-v8a-debug|armeabi/i.test(n);
      }) ||
      release.assets.find((a) => String(a?.name || '').toLowerCase().endsWith(extLower));
    if (matched && typeof matched.browser_download_url === 'string' && matched.browser_download_url.startsWith('https://')) {
      assetUrl = matched.browser_download_url;
      assetSize = typeof matched.size === 'number' ? matched.size : undefined;
    }
  }
  return { latestVersion, updatedAt, publishedAt, releaseNotes, releaseUrl, assetUrl, assetSize };
}

export async function fetchDockerHubMetrics(dockerHubRepo) {
  if (!dockerHubRepo) return null;
  const parts = dockerHubRepo.split('/');
  const ns = parts.length === 2 ? parts[0] : 'library';
  const name = parts.length === 2 ? parts[1] : parts[0];
  const baseUrl = `https://hub.docker.com/v2/repositories/${ns}/${name}`;
  const [data, tagsRes] = await Promise.all([
    fetchJsonSafe(`${baseUrl}/`),
    fetchJsonSafe(`${baseUrl}/tags/?page_size=4`).catch(() => null)
  ]);
  if (!data || typeof data !== 'object') return null;
  const results = Array.isArray(tagsRes?.results) ? tagsRes.results : [];
  const tag = results.find((t) => t?.name === 'latest') || results[0];
  const amd64Size = Array.isArray(tag?.images)
    ? tag.images.find((img) => img?.architecture === 'amd64' && typeof img?.size === 'number' && img.size > 0)?.size
    : undefined;
  const rawSize = amd64Size || (typeof tag?.full_size === 'number' && tag.full_size > 0 ? tag.full_size : undefined);

  return {
    pulls: typeof data.pull_count === 'number' ? data.pull_count : undefined,
    updatedAt: typeof data.last_updated === 'string' ? data.last_updated : undefined,
    isOfficialImage: ns === 'library',
    ...(typeof rawSize === 'number' && rawSize > 0 ? { imageSizeBytes: rawSize } : {})
  };
}

export async function translateEnToZhSafe(text) {
  const clean = stripEmoji(String(text || '')).trim();
  if (!clean) return '';
  const zhChars = (clean.match(/[\u4e00-\u9fff]/g) || []).length;
  if (zhChars >= 4) return clean;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(clean.slice(0, 320))}`;
    const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, 4500);
    if (!res.ok) return '';
    const json = await res.json();
    if (!Array.isArray(json) || !Array.isArray(json[0])) return '';
    const translated = json[0].map((seg) => (Array.isArray(seg) ? seg[0] || '' : '')).join('');
    return stripEmoji(translated);
  } catch {
    return '';
  }
}

const EXPLICIT_CATEGORY_MAP = {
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
  /短剧|影视|电影|视频|动漫|追剧|弹幕|漫画|小说|听书|音乐|喜马拉雅|播放器|直播|书库|相册|抖音|b站|bilibili|youtube|emby|plex|jellyfin|iptv|player|video|comic|manga|novel|music|audio|fm|tv|podcast|media/i;
const PROXY_RE =
  /代理|节点|分流|翻墙|科学|梯子|clash|mihomo|sing-box|v2ray|surge|loon|quantumult|shadowrocket|stash|nekobox|wireguard|vpn|proxy|tunnel|tailscale|dns/i;
const GAME_RE =
  /游戏|手柄|串流|模拟器|任天堂|moonlight|retro|game|play|emulator|steam|switch|psp|gba|dolphin|arcade/i;
const TOOL_RE =
  /工具|签名|侧载|软件源|管理|下载|文件|终端|浏览器|清理|效率|笔记|密码|备份|录音|插件|开源|助手|客户端|store|sign|ipa|apk|repo|file|ssh|term|util|tool|manager|reader|recorder|auth|sync|map|weather/i;

export function classifyAppCategoryNode(name, summary, rawCategory) {
  if (typeof rawCategory === 'string') {
    const mapped = EXPLICIT_CATEGORY_MAP[rawCategory.trim().toLowerCase()];
    if (mapped) return mapped;
  }
  const text = `${name || ''} ${summary || ''}`;
  if (PROXY_RE.test(text)) return 'proxy';
  if (MEDIA_RE.test(text)) return 'media';
  if (GAME_RE.test(text)) return 'game';
  if (TOOL_RE.test(text)) return 'tool';
  return 'other';
}

/**
 * Optional CI LLM hook: when GEMINI_API_KEY is injected via Actions Secrets,
 * polish up to 12 incoming feed items into crisp beginner-friendly Chinese summaries.
 * Zero-cost no-op locally or when key is unset; falls back cleanly on any network error.
 */
export async function polishFeedWithGeminiIfConfigured(items, maxItems = 12) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !Array.isArray(items) || items.length === 0) return 0;

  const candidates = items
    .filter((it) => it && (it.sourceType === 'hn' || it.sourceType === 'ph' || it.sourceType === 'telegram'))
    .slice(0, maxItems);
  if (candidates.length === 0) return 0;

  const payloadLines = candidates.map((it, idx) => ({
    i: idx,
    title: String(it.title || '').slice(0, 80),
    summary: String(it.summary || '').slice(0, 180)
  }));

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const prompt =
      '请把下面科技动态整理成适合普通用户的简明中文（严禁 emoji）。返回 JSON 数组，每项字段为 {"i": 序号, "updateSummary": "20-42字单行更新总结", "keyPoints": ["要点1", "要点2"]}。输入：' +
      JSON.stringify(payloadLines);

    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3 }
        })
      },
      12000
    );
    if (!res.ok) return 0;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return 0;
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return 0;

    let updated = 0;
    for (const row of parsed) {
      const target = candidates[Number(row?.i)];
      if (!target) continue;
      if (typeof row.updateSummary === 'string' && row.updateSummary.trim()) {
        target.updateSummary = stripEmoji(row.updateSummary).slice(0, 52);
      }
      if (Array.isArray(row.keyPoints) && row.keyPoints.length > 0) {
        const cleanPts = row.keyPoints.map((k) => stripEmoji(String(k))).filter(Boolean).slice(0, 3);
        if (cleanPts.length > 0) target.keyPoints = cleanPts;
      }
      updated += 1;
    }
    return updated;
  } catch {
    return 0;
  }
}
