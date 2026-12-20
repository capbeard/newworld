import { createHash } from 'node:crypto';
import { readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  fetchJsonSafe,
  fetchTextSafe,
  readJsonSafe,
  stripEmoji,
  writeJsonPretty
} from './lib.mjs';

function shortUrlHash(url) {
  return createHash('sha1').update(String(url || '')).digest('hex').slice(0, 12);
}

function isValidHttpsUrl(url) {
  return typeof url === 'string' && url.trim().startsWith('https://');
}

function isValidAvatar(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/icons/sources/') && !trimmed.includes('..') && !/\s/.test(trimmed)) {
    return true;
  }
  return trimmed.startsWith('https://');
}

function normalizeSafeUrl(url) {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) return `https://${trimmed.slice('http://'.length)}`;
  return undefined;
}

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function cleanHtmlText(html) {
  const decodedOnce = decodeHtmlEntities(html);
  const stripped = decodedOnce
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;[^&]*?&gt;/gi, ' ');
  const plain = decodeHtmlEntities(stripped)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripEmoji(plain);
}

function hasBlockedKeyword(text, keywords) {
  const lower = String(text || '').toLowerCase();
  return keywords.some((kw) => kw && lower.includes(String(kw).toLowerCase()));
}

function parseViewsCount(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return 0;
  const num = parseFloat(s);
  if (Number.isNaN(num)) return 0;
  if (s.endsWith('M')) return Math.round(num * 1000000);
  if (s.endsWith('K')) return Math.round(num * 1000);
  return Math.round(num);
}

function formatCompactViews(num) {
  if (typeof num !== 'number' || num <= 0) return '';
  if (num >= 1000000) return `${(num / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(num));
}

const BOILERPLATE_PATTERNS = [
  /由公开频道动态自动提炼摘要与要点[，,]?\s*不搬运长篇原文或广告内容[。.]?/giu,
  /点击(?:右下角|底部)[「『]?(?:前往)?原帖[」』]?查看(?:该频道完整动态上下文|完整原帖|完整原文|开发者讨论)[。.]?/giu,
  /原文已保留外部来源跳转[，,]?\s*可在底部点击前往原帖核对上下文[。.]?/giu,
  /仅索引标题与原站入口[，,]?\s*点击底部[「『]?前往原帖[」』]?查看完整原帖[。.]?/giu,
  /本站仅保留标题与外链跳转[，,]?\s*不抓取搬运原帖正文[。.]?/giu,
  /已按时效性与热门降噪规则过滤低互动或促销杂讯[，,]?\s*不搬运全文[。.]?/giu,
  /来自关注频道的热门科技动态/giu
];

function stripChannelFooters(text) {
  let out = String(text || '');
  out = out.replace(
    /(?:\s*[·•|｜\-—]?\s*)?(?:科技圈\s*[·•]?\s*)?(?:在花频道|茶馆(?:聊天)?)\s*[·•|｜]?\s*(?:社区讨论\s*[·•|｜]?\s*)?投稿(?:通道)?[\s\S]*$/iu,
    ''
  );
  out = out.replace(/(?:\s*[·•|｜]?\s*)?投稿\s+频道[\s\S]*$/iu, '');
  out = out.replace(
    /\s*(?:官方)?(?:群组|频道|标签|交流群|讨论组|投稿|商务|赞助|联系\/广告合作)\s*[:：]?\s*(?:@\S+|#\S+)(?:\s*(?:(?:官方)?(?:群组|频道|标签|交流群|讨论组|投稿|商务|赞助)\s*[:：]\s*)?(?:@\S+|#\S+))*[\s….\u2026]*$/giu,
    ''
  );
  out = out.replace(/\s+(?:标签|频道|群组|官方群组|讨论组)\s*[:：]\s*[\s\S]*$/iu, '');
  out = out.replace(/\s*@(?:WidgetPlusBot|JianjiaoQun|me888888888888|imbbbbbbbbbbb)\S*/giu, '');
  out = out.replace(/\s+via\s+[\w\u4e00-\u9fa5@_-]+\s*$/iu, '');
  out = out.replace(/(?:\s+(?:@[A-Za-z0-9_]{4,}|#[\w\u4e00-\u9fa5_-]+)){2,}[\s….\u2026]*$/u, '');
  out = out.replace(/(?:\s*#\S+)+\s*$/u, '');
  return out
    .replace(/[·•|｜\-—\s]+$/g, '')
    .replace(/^[·•|｜\-—\s]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripBoilerplateText(text) {
  let out = String(text || '');
  for (const re of BOILERPLATE_PATTERNS) {
    out = out.replace(re, ' ');
  }
  return out
    .replace(/\s+/g, ' ')
    .replace(/[·•|｜\-—，,、\s]+$/g, '')
    .trim();
}

function parseTelegramHtmlToLines(rawHtml) {
  let html = String(rawHtml || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<tg-emoji[\s\S]*?<\/tg-emoji>/gi, ' ')
    .replace(/<i\s+class="emoji"[\s\S]*?<\/i>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  let text = stripEmoji(decodeHtmlEntities(html))
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ');

  if (!text.includes('\n') && / {2,}/.test(text)) {
    text = text.replace(/ {2,}/g, '\n');
  }

  const lines = [];
  for (const rawLine of text.split('\n')) {
    let line = rawLine.replace(/https?:\/\/\S+/g, '').replace(/[ \t]+/g, ' ').trim();
    if (!line) continue;
    line = stripChannelFooters(line);
    if (!line) continue;
    // Skip hashtag-only lines or pure channel promo lines
    if (/^(?:#[\w\u4e00-\u9fa5_-]+\s*)+$/u.test(line)) continue;
    if (/^(?:联系\/广告合作|讨论组|频道|群组|官方群组|投稿|商务合作)\b/iu.test(line)) continue;
    if (/^(?:NYT|WSJ|Reuters|Bloomberg|NHK\s*ニュース|新浪财经|纽约时报\s*\|\s*欧盟新闻稿|cryptography-letter\.ai)$/iu.test(line)) {
      continue;
    }
    line = line.replace(/^[▎▍▌▋▊▉•·▪▸►▶\-—\s]+/u, '').trim();
    if (!line) continue;
    lines.push(line);
  }
  return lines;
}

function splitTelegramTitleAndBody(rawHtml) {
  const lines = parseTelegramHtmlToLines(rawHtml);
  if (lines.length === 0) return { title: '', summary: '', detail: '' };

  let title = '';
  let bodyLines = [];
  const first = lines[0];

  if (first.length <= 96) {
    title = first.replace(/[。！!]+$/, '').trim();
    bodyLines = lines.slice(1);
  } else {
    // Only split at a natural sentence terminator — never cut mid-phrase on a single space!
    const sentMatch = first.slice(0, 96).match(/^(.{12,}?[。！？!?])\s*([\s\S]*)$/);
    if (sentMatch?.[1]) {
      title = sentMatch[1].replace(/[。！!]+$/, '').trim();
      bodyLines = [first.slice(sentMatch[1].length).trim(), ...lines.slice(1)].filter(Boolean);
    } else {
      title = first;
      bodyLines = lines.slice(1);
    }
  }

  // Drop empty lines and trailing standalone "GitHub" link captions left after URL stripping
  const cleanedBodyLines = bodyLines
    .map((l) => l.replace(/\s+(?:主页|官网)\s+GitHub$/i, '').replace(/\s+(?:主页|官网|GitHub)$/i, '').trim())
    .filter((l) => l.length > 0 && !/^(?:GitHub|原文|查看原文|链接|主页|官网)$/i.test(l));
  const fullDetail = stripBoilerplateText(cleanedBodyLines.join('\n\n')).slice(0, 2400);
  // Restore paragraph breaks if stripBoilerplateText flattened them
  const preservedDetail = cleanedBodyLines
    .map((l) => stripBoilerplateText(l))
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 2400);

  const detail = preservedDetail || fullDetail;
  const summary = detail.slice(0, 140);
  return { title, summary, detail };
}

function extractTelegramAvatar(html, fallbackAvatar) {
  if (html) {
    const ogMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
    if (isValidHttpsUrl(ogMatch?.[1])) return ogMatch[1].trim();
    const photoMatch = html.match(/tgme_page_photo_image[^>]*>\s*<img[^>]+src="([^"]+)"/i);
    if (isValidHttpsUrl(photoMatch?.[1])) return photoMatch[1].trim();
  }
  return isValidAvatar(fallbackAvatar) ? fallbackAvatar.trim() : undefined;
}

async function fetchTelegramSource(srcCfg, excludeKeywords, cachedItems) {
  const html = await fetchTextSafe(`https://t.me/s/${srcCfg.handle}`);
  const resolvedAvatar = extractTelegramAvatar(html, srcCfg.avatarUrl);
  const limit = typeof srcCfg.limit === 'number' ? srcCfg.limit : 20;
  const minViews = typeof srcCfg.minViews === 'number' ? srcCfg.minViews : 0;
  const rawItems = [];

  if (html) {
    const blocks = html.split('<div class="tgme_widget_message_wrap');
    for (const block of blocks.slice(1)) {
      const postMatch = block.match(/data-post="([^"]+)"/);
      const timeMatch = block.match(/<time[^>]+datetime="([^"]+)"/);
      const viewsMatch = block.match(/tgme_widget_message_views">([^<]+)</);
      const textMatch = block.match(
        /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/
      );
      if (!postMatch || !textMatch) continue;

      const views = parseViewsCount(viewsMatch?.[1] || '0');
      if (views > 0 && minViews > 0 && views < minViews) continue;

      const postPath = postMatch[1];
      const postUrl = `https://t.me/${postPath}`;
      const plain = cleanHtmlText(textMatch[1]);
      if (plain.length < 18) continue;
      if (hasBlockedKeyword(plain, excludeKeywords)) continue;

      const hasBinaryAttachment =
        /tgme_widget_message_document/.test(block) &&
        /\.(?:apk|ipa|exe|dmg|zip|rar|7z)\b/i.test(block);
      const { title, summary, detail } = splitTelegramTitleAndBody(textMatch[1]);
      if (!title) continue;
      const totalCleanLen = title.length + (detail || summary || '').length;
      if (totalCleanLen < 45) continue;
      if (hasBinaryAttachment && totalCleanLen < 90) continue;

      rawItems.push({
        id: `tg-${postPath.replace(/\//g, '-')}`,
        category: 'news',
        sourceId: srcCfg.id,
        title,
        summary,
        ...(detail && detail !== summary ? { detail } : {}),
        sources: [{ id: srcCfg.id, name: srcCfg.name, url: postUrl }],
        ...(resolvedAvatar ? { sourceAvatar: resolvedAvatar } : {}),
        sourceType: 'telegram',
        ...(views > 0 ? { views, heatLabel: formatCompactViews(views) } : {}),
        popularityScore: views || 1000,
        publishedAt: timeMatch?.[1] || new Date().toISOString()
      });
    }
  }

  // Live freshly parsed items ALWAYS overwrite cached items with the same id
  const byId = new Map();
  for (const item of Array.isArray(cachedItems) ? cachedItems : []) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of rawItems) {
    byId.set(item.id, item);
  }
  const combined = [...byId.values()];
  combined.sort(
    (a, b) =>
      String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')) ||
      (b.popularityScore || 0) - (a.popularityScore || 0)
  );

  const seen = new Set();
  const deduped = [];
  for (const item of combined) {
    if (!item?.title || !item?.id) continue;
    const totalLen =
      String(item.title).trim().length + String(item.detail || item.summary || '').trim().length;
    if (totalLen < 45) continue;
    const key = String(item.title).toLowerCase().replace(/\s+/g, '');
    const prefixKey = key.slice(0, 26);
    const urlKey = item.sources?.[0]?.url || '';
    if (
      seen.has(key) ||
      (prefixKey.length >= 16 && seen.has(`p:${prefixKey}`)) ||
      (urlKey && seen.has(`u:${urlKey}`)) ||
      seen.has(item.id)
    ) {
      continue;
    }
    if (hasBlockedKeyword(`${item.title} ${item.detail || item.summary || ''}`, excludeKeywords)) continue;
    seen.add(key);
    if (prefixKey.length >= 16) seen.add(`p:${prefixKey}`);
    if (urlKey) seen.add(`u:${urlKey}`);
    seen.add(item.id);
    deduped.push({
      ...item,
      ...(resolvedAvatar ? { sourceAvatar: resolvedAvatar } : {})
    });
    if (deduped.length >= limit) break;
  }

  const byHeat = [...deduped].sort(
    (a, b) =>
      (b.popularityScore || 0) - (a.popularityScore || 0) ||
      String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
  );
  byHeat.forEach((it, idx) => {
    it.rank = idx + 1;
  });

  return { items: byHeat, avatar: resolvedAvatar };
}

function parseRssXml(xml, srcCfg, excludeKeywords) {
  if (!xml) return [];
  const limit = typeof srcCfg.limit === 'number' ? srcCfg.limit : 20;
  const maxAgeHours = typeof srcCfg.maxAgeHours === 'number' ? srcCfg.maxAgeHours : 336;
  const blocks = xml.split(/<(?:item|entry)(?:\s|>)/i).slice(1);
  const avatar = isValidAvatar(srcCfg.avatarUrl) ? srcCfg.avatarUrl.trim() : undefined;
  const maxAgeMs = maxAgeHours * 3600 * 1000;
  const nowMs = Date.now();
  const results = [];
  const seen = new Set();

  for (const block of blocks) {
    if (results.length >= limit) break;
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch =
      block.match(/<link[^>]+href="([^"]+)"[^>]*\/?>/i) ||
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<(?:description|summary|content:encoded)[^>]*>([\s\S]*?)<\/(?:description|summary|content:encoded)>/i);
    const dateMatch = block.match(/<(?:pubDate|updated|published)[^>]*>([\s\S]*?)<\/(?:pubDate|updated|published)>/i);

    const title = cleanHtmlText(titleMatch?.[1] || '').slice(0, 72);
    const url = normalizeSafeUrl(decodeHtmlEntities(linkMatch?.[1] || '').trim());
    const plain = stripBoilerplateText(cleanHtmlText(descMatch?.[1] || ''));
    if (!title || !url) continue;
    if (seen.has(url) || seen.has(title.toLowerCase())) continue;
    if (hasBlockedKeyword(`${title} ${plain.slice(0, 120)}`, excludeKeywords)) continue;

    const rawDate = dateMatch ? decodeHtmlEntities(dateMatch[1]).trim() : '';
    const parsedDate = rawDate ? new Date(rawDate) : new Date(nowMs);
    const ts = Number.isNaN(parsedDate.getTime()) ? nowMs : parsedDate.getTime();
    if (nowMs - ts > maxAgeMs) continue;

    seen.add(url);
    seen.add(title.toLowerCase());
    const rank = results.length + 1;
    results.push({
      id: `rss-${srcCfg.id}-${shortUrlHash(url)}`,
      category: 'news',
      sourceId: srcCfg.id,
      rank,
      title,
      summary: plain.slice(0, 120),
      sources: [{ id: srcCfg.id, name: srcCfg.name, url }],
      ...(avatar ? { sourceAvatar: avatar } : {}),
      sourceType: 'rss',
      popularityScore: Math.max(100, 1800 - rank * 60),
      publishedAt: new Date(ts).toISOString()
    });
  }
  return results;
}

function formatUapisHeat(row) {
  const rank = Number(row?.index || 0);
  const ex = row?.extra || {};
  if (typeof ex.hot_score === 'number' && ex.hot_score > 0) {
    return {
      heatLabel: formatCompactViews(ex.hot_score) + ' 热度',
      popularityScore: ex.hot_score
    };
  }
  if (typeof ex.like_count === 'number' || typeof ex.comment_count === 'number') {
    const likes = Number(ex.like_count || 0);
    const comments = Number(ex.comment_count || 0);
    const parts = [];
    if (likes > 0) parts.push(`${formatCompactViews(likes)} 赞`);
    if (comments > 0) parts.push(`${formatCompactViews(comments)} 评`);
    if (parts.length > 0) {
      return {
        heatLabel: parts.join(' · '),
        popularityScore: likes * 20 + comments * 40 + Math.max(0, 400 - rank * 20)
      };
    }
  }
  const rawHot = cleanHtmlText(row?.hot_value || '');
  const isAllZeroMetric = rawHot && /\d/.test(rawHot) && !/[1-9]/.test(rawHot);
  if (rawHot && !isAllZeroMetric) {
    return {
      heatLabel: rawHot.slice(0, 18),
      popularityScore: Math.max(300, 3200 - rank * 100)
    };
  }
  return {
    heatLabel: '',
    popularityScore: Math.max(300, 3200 - rank * 100)
  };
}

async function fetchUapisSource(srcCfg, excludeKeywords, cachedItems) {
  const minIntervalHours = typeof srcCfg.minIntervalHours === 'number' ? srcCfg.minIntervalHours : 0;
  if (minIntervalHours > 0 && Array.isArray(cachedItems) && cachedItems.length >= 3) {
    const latestTs = cachedItems.reduce(
      (max, it) => Math.max(max, Date.parse(it.publishedAt || '') || 0),
      0
    );
    if (latestTs > 0 && Date.now() - latestTs < minIntervalHours * 3600 * 1000) {
      console.log(`[sync-feed] ${srcCfg.id} cooldown active (<${minIntervalHours}h), reusing ${cachedItems.length} items`);
      return cachedItems;
    }
  }

  const data = await fetchJsonSafe(
    srcCfg.url || `https://uapis.cn/api/v1/misc/hotboard?type=${encodeURIComponent(srcCfg.uapisType)}`
  );
  const list = data?.list;
  const limit = typeof srcCfg.limit === 'number' ? srcCfg.limit : 25;
  const avatar = isValidAvatar(srcCfg.avatarUrl) ? srcCfg.avatarUrl.trim() : undefined;
  const fallbackPageUrl = normalizeSafeUrl(srcCfg.fallbackPageUrl || '');
  const nowIso = new Date().toISOString();

  if (Array.isArray(list) && list.length > 0) {
    const results = [];
    const seen = new Set();
    for (const row of list) {
      if (results.length >= limit) break;
      const title = cleanHtmlText(row?.title || '').slice(0, 72);
      if (!title || hasBlockedKeyword(title, excludeKeywords)) continue;
      if (seen.has(title.toLowerCase())) continue;
      const url = normalizeSafeUrl(row?.url || '') || fallbackPageUrl;
      if (!url) continue;

      seen.add(title.toLowerCase());
      const rank = results.length + 1;
      const { heatLabel, popularityScore } = formatUapisHeat({ ...row, index: row?.index || rank });
      const rawSummary = cleanHtmlText(row?.extra?.summary || '').slice(0, 120);
      const author = cleanHtmlText(row?.extra?.author || '');
      const summary = rawSummary || (author ? `作者 ${author}` : '');

      results.push({
        id: `${srcCfg.id}-${shortUrlHash(title)}`,
        category: 'news',
        sourceId: srcCfg.id,
        rank,
        title,
        summary,
        sources: [{ id: srcCfg.id, name: srcCfg.name, url }],
        ...(avatar ? { sourceAvatar: avatar } : {}),
        sourceType: 'hotrank',
        ...(heatLabel ? { heatLabel } : {}),
        popularityScore,
        publishedAt: nowIso
      });
    }
    if (results.length > 0) return results;
  }

  if (srcCfg.fallbackRssUrl) {
    console.log(`[sync-feed] ${srcCfg.id} uapis empty, falling back to RSS`);
    const rssItems = parseRssXml(await fetchTextSafe(srcCfg.fallbackRssUrl), srcCfg, excludeKeywords);
    if (rssItems.length > 0) return rssItems;
  }

  return Array.isArray(cachedItems) ? cachedItems : [];
}

async function fetchV2exSource(srcCfg, excludeKeywords) {
  const list = await fetchJsonSafe(srcCfg.url || 'https://www.v2ex.com/api/topics/hot.json');
  if (!Array.isArray(list)) return [];

  const limit = typeof srcCfg.limit === 'number' ? srcCfg.limit : 25;
  const excludeNodes = new Set(Array.isArray(srcCfg.excludeNodes) ? srcCfg.excludeNodes : []);
  const avatar = isValidAvatar(srcCfg.avatarUrl) ? srcCfg.avatarUrl.trim() : '/icons/sources/v2ex.png';
  const results = [];

  for (const t of list) {
    if (results.length >= limit) break;
    if (!t || !t.id || !t.title) continue;
    const nodeTitle = cleanHtmlText(t.node?.title || t.node?.name || '');
    if (nodeTitle && excludeNodes.has(nodeTitle)) continue;

    const title = cleanHtmlText(t.title).slice(0, 72);
    const plainContent = cleanHtmlText(t.content || t.content_rendered || '');
    if (!title || hasBlockedKeyword(`${title} ${plainContent.slice(0, 120)}`, excludeKeywords)) continue;

    const url = normalizeSafeUrl(t.url || `https://www.v2ex.com/t/${t.id}`);
    if (!url) continue;

    const replies = Number(t.replies || 0);
    const rank = results.length + 1;
    results.push({
      id: `v2ex-hot-${t.id}`,
      category: 'news',
      sourceId: srcCfg.id,
      rank,
      title,
      summary: plainContent.slice(0, 120),
      ...(plainContent.length > 120 ? { detail: plainContent.slice(0, 1600) } : {}),
      sources: [{ id: srcCfg.id, name: srcCfg.name, url }],
      sourceAvatar: avatar,
      sourceType: 'hotrank',
      heatLabel: `${replies} 评`,
      popularityScore: replies * 25 + 400,
      publishedAt:
        typeof t.created === 'number'
          ? new Date(t.created * 1000).toISOString()
          : new Date().toISOString()
    });
  }

  results.sort((a, b) => (b.popularityScore || 0) - (a.popularityScore || 0));
  results.forEach((it, idx) => {
    it.rank = idx + 1;
  });
  return results;
}

async function fetchDiscoverSource(srcCfg, excludeKeywords, cachedItems) {
  if (!srcCfg?.enabled) return { items: [], avatar: srcCfg?.avatarUrl };
  if (srcCfg.kind === 'telegram') {
    return fetchTelegramSource(srcCfg, excludeKeywords, cachedItems);
  }
  if (srcCfg.kind === 'hotrank') {
    if (srcCfg.provider === 'v2ex') {
      const items = await fetchV2exSource(srcCfg, excludeKeywords);
      return { items: items.length > 0 ? items : cachedItems || [], avatar: srcCfg.avatarUrl };
    }
    const items = await fetchUapisSource(srcCfg, excludeKeywords, cachedItems);
    return { items, avatar: srcCfg.avatarUrl };
  }
  const rssItems = parseRssXml(await fetchTextSafe(srcCfg.url), srcCfg, excludeKeywords);
  return {
    items: rssItems.length > 0 ? rssItems : cachedItems || [],
    avatar: srcCfg.avatarUrl
  };
}

function normalizeFeedTitle(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/^[【\[][^\]】]{1,12}[】\]]\s*/g, '')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

function titleDiceSimilarity(normA, normB) {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.length < 8 || normB.length < 8) return 0;
  const grams = (s) => {
    const out = new Set();
    for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
    return out;
  };
  const a = grams(normA);
  const b = grams(normB);
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const g of a) {
    if (b.has(g)) overlap += 1;
  }
  return (2 * overlap) / (a.size + b.size);
}

function dedupeCrossSourceItems(items, threshold = 0.62) {
  const kept = [];
  for (const item of items) {
    const norm = normalizeFeedTitle(item?.title || '');
    if (!norm) continue;
    let dup = false;
    for (const prev of kept) {
      if (prev.norm === norm || titleDiceSimilarity(prev.norm, norm) >= threshold) {
        dup = true;
        break;
      }
    }
    if (!dup) kept.push({ item, norm });
  }
  return kept.map((entry) => entry.item);
}

async function syncIosAwjChannel(cfg, excludeKeywords, nowIso) {
  const awjCfg = cfg?.iosAwjChannel || {
    handle: 'iOSAWJ',
    name: 'iOSAWJ 软件分享',
    channelUrl: 'https://t.me/iOSAWJ',
    limit: 25
  };
  const outPath = path.join(DATA_DIR, 'apps', 'iosawj.json');
  const handle = String(awjCfg.handle || 'iOSAWJ').replace(/^@/, '');
  const previewUrl = `https://t.me/s/${handle}`;
  const channelUrl = `https://t.me/${handle}`;

  let html = '';
  let redirectedToClient = false;
  try {
    const res = await fetch(previewUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
      },
      redirect: 'follow'
    });
    if (res.ok) {
      const finalUrl = String(res.url || '');
      if (!finalUrl.includes('/s/')) {
        redirectedToClient = true;
      } else {
        html = await res.text();
      }
    }
  } catch {
    redirectedToClient = true;
  }

  const blocks = html ? html.split('<div class="tgme_widget_message_wrap').slice(1) : [];
  if (redirectedToClient || blocks.length === 0) {
    await writeJsonPretty(outPath, {
      version: 3,
      updatedAt: nowIso,
      channelName: awjCfg.name || handle,
      channelUrl,
      previewAvailable: false,
      statusMessage:
        't.me/s/iOSAWJ 当前未开启 Telegram 网页预览（自动跳转至客户端页面），免登管线无法读取历史帖子，仅保留原频道入口。',
      items: []
    });
    console.log(`[sync-feed] iOSAWJ preview unavailable (redirected=${redirectedToClient}, blocks=${blocks.length})`);
    return;
  }

  const softwareHintRe = /(iOS|iPad|IPA|App|软件|应用|工具|版本|v\d+\.\d+|更新|开源|插件|播放器)/i;
  const items = [];
  const seen = new Set();
  for (const block of blocks.reverse()) {
    if (items.length >= (awjCfg.limit || 25)) break;
    const postMatch = block.match(/data-post="([^"]+)"/);
    const timeMatch = block.match(/datetime="([^"]+)"/);
    const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const postId = postMatch?.[1];
    if (!postId || seen.has(postId)) continue;
    const lines = parseTelegramHtmlToLines(textMatch?.[1] || '');
    const joined = stripChannelFooters(lines).join(' ').trim();
    if (!joined || hasBlockedKeyword(joined, excludeKeywords)) continue;
    if (!softwareHintRe.test(joined)) continue;
    const title = cleanHtmlText(lines[0] || joined).slice(0, 80);
    if (!title || title.length < 3) continue;
    seen.add(postId);
    items.push({
      id: `iosawj-${postId.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
      title,
      publishedAt: timeMatch?.[1] || nowIso,
      url: `https://t.me/${postId}`
    });
  }

  await writeJsonPretty(outPath, {
    version: 3,
    updatedAt: nowIso,
    channelName: awjCfg.name || handle,
    channelUrl,
    previewAvailable: true,
    items
  });
  console.log(`[sync-feed] iOSAWJ parsed ${items.length} software posts`);
}

async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  const sources = Array.isArray(cfg?.discoverSources) ? cfg.discoverSources : [];
  if (sources.length === 0) {
    throw new Error('Missing discoverSources in sources.config.json');
  }

  const thresholds = cfg.popularityThresholds || {};
  const adKeywords = Array.isArray(cfg.adKeywords) ? cfg.adKeywords : [];
  const rssExclude = Array.isArray(thresholds.rssExcludeKeywords) ? thresholds.rssExcludeKeywords : [];
  const excludeKeywords = [...new Set([...adKeywords, ...rssExclude])];

  const feedLatestPath = path.join(DATA_DIR, 'feed', 'latest.json');
  const feedSourcesPath = path.join(DATA_DIR, 'feed', 'sources.json');
  const existingLatest = await readJsonSafe(feedLatestPath, { items: [] });
  const existingLatestBySource = new Map();
  for (const it of existingLatest.items || []) {
    const sid = it?.sourceId || it?.sources?.[0]?.id;
    if (!sid || it?.category !== 'news' || sid === 'src-52pojie') continue;
    if (!existingLatestBySource.has(sid)) existingLatestBySource.set(sid, []);
    existingLatestBySource.get(sid).push(it);
  }

  const nowIso = new Date().toISOString();
  const orderedSources = [...sources].sort((a, b) => (a.order || 99) - (b.order || 99));
  const rawDefaultItems = [];
  const rawSourcesManifest = [];
  const summaryStats = [];

  for (const srcCfg of orderedSources) {
    if (!srcCfg.enabled) continue;
    const isOptional = srcCfg.group === 'optional';
    const extraPath = path.join(DATA_DIR, 'feed', 'extra', `${srcCfg.id}.json`);
    const cachedItems = isOptional
      ? (await readJsonSafe(extraPath, { items: [] }))?.items || []
      : existingLatestBySource.get(srcCfg.id) || [];

    const sourceExtraRules = Array.isArray(srcCfg.sourceExcludeKeywords)
      ? srcCfg.sourceExcludeKeywords
      : [];
    const mergedExclude = [...new Set([...excludeKeywords, ...sourceExtraRules])];

    const { items, avatar } = await fetchDiscoverSource(srcCfg, mergedExclude, cachedItems);
    const safeAvatar = isValidAvatar(avatar) ? avatar : srcCfg.avatarUrl;
    const cleanItems = items
      .filter((it) => !hasBlockedKeyword(`${it?.title || ''} ${it?.summary || ''}`, mergedExclude))
      .map((it, idx) => ({
        ...it,
        category: 'news',
        sourceId: srcCfg.id,
        rank: typeof it.rank === 'number' && it.rank > 0 ? it.rank : idx + 1,
        sourceAvatar: safeAvatar
      }));

    if (isOptional) {
      await writeJsonPretty(extraPath, {
        version: 3,
        updatedAt: nowIso,
        sourceId: srcCfg.id,
        items: cleanItems
      });
    } else {
      rawDefaultItems.push(...cleanItems);
    }

    rawSourcesManifest.push({
      id: srcCfg.id,
      name: srcCfg.name,
      shortName: srcCfg.shortName || srcCfg.name,
      avatarUrl: safeAvatar,
      group: isOptional ? 'optional' : 'default',
      kind: srcCfg.kind,
      summary: srcCfg.summary || '',
      order: srcCfg.order || rawSourcesManifest.length + 1,
      itemCount: cleanItems.length,
      updatedAt: nowIso,
      ...(isOptional ? { dataUrl: `feed/extra/${srcCfg.id}.json` } : {})
    });

    summaryStats.push(`${srcCfg.shortName || srcCfg.id}:${cleanItems.length}`);
  }

  // Cross-source title similarity deduplication on default feed
  const sortedForDedupe = [...rawDefaultItems].sort(
    (a, b) =>
      String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')) ||
      (a.rank || 999) - (b.rank || 999)
  );
  const defaultItems = dedupeCrossSourceItems(sortedForDedupe, 0.62);
  const dedupedCount = rawDefaultItems.length - defaultItems.length;

  // Keep sources.json itemCount closed-loop with post-dedupe default items
  const defaultCounts = new Map();
  for (const it of defaultItems) {
    defaultCounts.set(it.sourceId, (defaultCounts.get(it.sourceId) || 0) + 1);
  }
  const sourcesManifest = rawSourcesManifest.map((s) =>
    s.group === 'default' ? { ...s, itemCount: defaultCounts.get(s.id) || 0 } : s
  );

  const optionalIdSet = new Set(
    sourcesManifest.filter((s) => s.group === 'optional').map((s) => s.id)
  );
  const extraDir = path.join(DATA_DIR, 'feed', 'extra');
  try {
    const files = await readdir(extraDir);
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const baseId = file.slice(0, -5);
      if (!optionalIdSet.has(baseId)) {
        await unlink(path.join(extraDir, file));
        console.log(`[sync-feed] removed stale optional shard ${file}`);
      }
    }
  } catch {
    // Ignore if extraDir does not exist yet
  }

  await writeJsonPretty(feedLatestPath, {
    version: 3,
    updatedAt: nowIso,
    archives: [],
    items: defaultItems
  });

  await writeJsonPretty(feedSourcesPath, {
    version: 3,
    updatedAt: nowIso,
    items: sourcesManifest
  });

  await syncIosAwjChannel(cfg, excludeKeywords, nowIso);

  console.log(
    `[sync-feed] wrote ${defaultItems.length} default items (cross-source deduped: ${dedupedCount}) + ${sourcesManifest.filter((s) => s.group === 'optional').length} optional shards (${summaryStats.join(', ')})`
  );
}

main().catch((err) => {
  console.error('[sync-feed] failed:', err);
  process.exit(1);
});
