import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  extractGitHubOwnerRepo,
  fetchDockerHubMetrics,
  fetchGitHubMetrics,
  fetchJsonSafe,
  fetchTextSafe,
  polishFeedWithGeminiIfConfigured,
  readJsonSafe,
  stripEmoji,
  translateEnToZhSafe,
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

function validateSourceAvatars(cfg) {
  const missing = [];
  for (const ch of cfg.telegramChannels || []) {
    if (ch.enabled && !isValidAvatar(ch.avatarUrl)) {
      missing.push(`telegramChannels:${ch.id || ch.handle}`);
    }
  }
  for (const rss of cfg.rssFeeds || []) {
    if (rss.enabled && !isValidAvatar(rss.avatarUrl)) {
      missing.push(`rssFeeds:${rss.id || rss.name}`);
    }
  }
  for (const gh of cfg.githubReleaseFeeds || []) {
    if (gh.enabled && !isValidAvatar(gh.avatarUrl)) {
      missing.push(`githubReleaseFeeds:${gh.id || gh.ownerRepo}`);
    }
  }
  for (const hub of cfg.dockerHubFeeds || []) {
    if (hub.enabled && !isValidAvatar(hub.avatarUrl)) {
      missing.push(`dockerHubFeeds:${hub.id || hub.dockerHubRepo}`);
    }
  }
  for (const [key, hr] of Object.entries(cfg.hotRankSources || {})) {
    if (hr?.enabled && !isValidAvatar(hr.avatarUrl)) {
      missing.push(`hotRankSources:${key}`);
    }
  }
  if (cfg.hnConfig?.enabled && !isValidAvatar(cfg.hnConfig.avatarUrl)) {
    missing.push('hnConfig');
  }
  if (cfg.productHuntConfig?.enabled && !isValidAvatar(cfg.productHuntConfig.avatarUrl)) {
    missing.push('productHuntConfig');
  }
  if (missing.length > 0) {
    throw new Error(`[sync-feed] Enabled sources missing required avatarUrl (/icons/sources/ or https://): ${missing.join(', ')}`);
  }
}

function githubOrgAvatar(ownerRepo, fallbackUrl) {
  if (typeof ownerRepo === 'string' && ownerRepo.includes('/')) {
    const owner = ownerRepo.split('/')[0].trim();
    if (/^[A-Za-z0-9_.-]+$/.test(owner)) {
      return `https://github.com/${owner}.png?size=64`;
    }
  }
  return fallbackUrl || '/icons/sources/github.png';
}

function decodeEntitiesOnly(str) {
  let text = String(str || '');
  for (let pass = 0; pass < 2; pass += 1) {
    text = text
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : ' ';
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : ' ';
      })
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&nbsp;/gi, ' ');
  }
  return text;
}

function cleanHtmlText(str) {
  let text = decodeEntitiesOnly(str);
  text = text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|section|article)>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/<[a-zA-Z!/][^>]*$/g, '')
    .replace(/&#[xX]?[0-9a-fA-F]*$/g, '');
  text = decodeEntitiesOnly(text)
    .replace(/<[^>]*>/g, ' ')
    .replace(/<[a-zA-Z!/][^>]*$/g, '')
    .replace(/&#[xX]?[0-9a-fA-F]*$/g, '')
    .replace(/(?:查看全文|阅读原文|Read more)\s*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripEmoji(text);
}

function normalizeSafeUrl(rawUrl) {
  let u = stripEmoji(decodeEntitiesOnly(rawUrl).replace(/\s+/g, ' ').trim());
  if (u.startsWith('http://www.ruanyifeng.com/')) {
    u = u.replace(/^http:\/\//i, 'https://');
  }
  return u.startsWith('https://') ? u : '';
}

function hasBlockedKeyword(text, keywords) {
  if (!text) return false;
  return keywords.some((kw) => kw && text.includes(kw));
}

function parseViewsCount(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return 0;
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(num)) return 0;
  if (s.endsWith('M')) return Math.round(num * 1000000);
  if (s.endsWith('K')) return Math.round(num * 1000);
  return Math.round(num);
}

function cleanVersionNumber(rawVer) {
  if (!rawVer) return '';
  const s = String(rawVer).trim().replace(/^[a-z0-9_-]*@/i, '').replace(/^v+/i, '');
  return s;
}

function formatCompactStat(num) {
  if (typeof num !== 'number' || num <= 0) return '';
  if (num >= 100000000) return `${(num / 100000000).toFixed(1)}亿`;
  if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
  return num.toLocaleString();
}

function buildUpdateSummary(item, rawUpdateSummary) {
  const rawDirty = /<[a-z!/]|&lt;|&#/i.test(String(rawUpdateSummary || ''));
  if (!rawDirty && typeof item.updateSummary === 'string' && item.updateSummary.trim().length >= 8) {
    return cleanHtmlText(item.updateSummary).slice(0, 56);
  }
  const cleanSummary = cleanHtmlText(String(item.summary || ''));
  const cleanTitle = cleanHtmlText(String(item.title || ''));
  const firstClause = cleanSummary.split(/[。！？!?\n]/)[0]?.trim() || cleanSummary;
  if (firstClause && firstClause !== cleanTitle) {
    return firstClause.slice(0, 52);
  }
  const kp = Array.isArray(item.keyPoints) && item.keyPoints[0] ? cleanHtmlText(item.keyPoints[0]) : '';
  return (kp || cleanSummary || cleanTitle).slice(0, 52);
}

function summarizePostText(rawText) {
  const clean = stripEmoji(rawText.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim());
  const sentences = clean
    .split(/(?<=[。！？!?])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const first = sentences[0] || clean.slice(0, 48);
  const title = first.replace(/[。！？!?]+$/, '').slice(0, 44) || '频道动态速览';
  const summary = sentences.slice(0, 3).join('').slice(0, 140) || clean.slice(0, 140);
  const updateSource = (sentences[1] || sentences[0] || clean).replace(/[。！？!?]+$/, '');
  const updateSummary = updateSource.slice(0, 48) || '来自关注频道的热门科技动态';
  const keyPoints = sentences.slice(0, 3).map((s) => s.slice(0, 90));
  if (keyPoints.length < 2) {
    keyPoints.push('原文已保留外部来源跳转，可在底部点击前往原帖核对上下文。');
  }

  return {
    title,
    updateSummary,
    summary: summary || '来自关注科技频道的最新动态摘要。',
    keyPoints,
    background: '由公开频道动态自动提炼摘要与要点，不搬运长篇原文或广告内容。'
  };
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

function parseTelegramChannelHtml(html, channel, adKeywords, limit = 20, minViews = 2500) {
  if (!html) return { items: [], avatar: extractTelegramAvatar(null, channel.avatarUrl) };
  const resolvedAvatar = extractTelegramAvatar(html, channel.avatarUrl);

  const blocks = html.split('<div class="tgme_widget_message_wrap');
  const results = [];

  for (const block of blocks.slice(1)) {
    const postMatch = block.match(/data-post="([^"]+)"/);
    const timeMatch = block.match(/<time[^>]+datetime="([^"]+)"/);
    const viewsMatch = block.match(/tgme_widget_message_views">([^<]+)</);
    const textMatch = block.match(
      /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/
    );
    if (!postMatch || !textMatch) continue;

    const views = parseViewsCount(viewsMatch?.[1] || '0');
    if (views > 0 && views < minViews) continue;

    const postPath = postMatch[1];
    const postUrl = `https://t.me/${postPath}`;
    const plain = cleanHtmlText(textMatch[1]);
    if (plain.length < 24) continue;
    if (hasBlockedKeyword(plain, adKeywords)) continue;

    const { title, updateSummary, summary, keyPoints, background } = summarizePostText(plain);
    const publishedAt = timeMatch?.[1] || new Date().toISOString();

    results.push({
      id: `tg-${postPath.replace(/\//g, '-')}`,
      category: 'news',
      title,
      updateSummary,
      summary,
      keyPoints,
      background,
      sources: [
        {
          id: channel.id,
          name: channel.name,
          url: postUrl
        }
      ],
      ...(resolvedAvatar ? { sourceAvatar: resolvedAvatar } : {}),
      sourceType: 'telegram',
      popularityScore: views || minViews,
      publishedAt
    });
  }

  return { items: results.slice(-limit).reverse(), avatar: resolvedAvatar };
}

function parseRssFeedXml(xml, feedCfg, excludeKeywords, limit = 5, maxAgeHours = 96) {
  if (!xml) return [];
  const matches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const parsed = [];
  const avatar = isValidAvatar(feedCfg.avatarUrl) ? feedCfg.avatarUrl.trim() : undefined;
  const nowMs = Date.now();
  const maxAgeMs = maxAgeHours * 3600 * 1000;

  for (const block of matches) {
    if (parsed.length >= limit) break;
    const rawTitle = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(
      /<!\[CDATA\[([\s\S]*?)\]\]>/g,
      '$1'
    );
    const rawLink =
      block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] ||
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ||
      '';
    const rawDesc = (
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] ||
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ||
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ||
      ''
    ).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    const rawDate =
      block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ||
      block.match(/<published[^>]*>([\s\S]*?)<\/published>/i)?.[1] ||
      block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)?.[1] ||
      '';

    const title = cleanHtmlText(rawTitle).slice(0, 56);
    const url = normalizeSafeUrl(rawLink.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
    const plain = cleanHtmlText(rawDesc);
    if (!title || !url) continue;
    if (hasBlockedKeyword(`${title} ${plain}`, excludeKeywords)) continue;

    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const ts = Number.isNaN(parsedDate.getTime()) ? nowMs : parsedDate.getTime();
    if (nowMs - ts > maxAgeMs) continue;
    const publishedAt = new Date(ts).toISOString();

    const summary = plain.slice(0, 140) || `${feedCfg.name}热门科技动态：${title}`;
    const firstSentence = plain.split(/[。！？!?\n]/)[0]?.trim() || '';
    const updateSummary = (firstSentence && firstSentence !== title ? firstSentence : summary).slice(0, 48);

    parsed.push({
      id: `rss-${feedCfg.id}-${shortUrlHash(url)}`,
      category: 'news',
      title,
      updateSummary,
      summary,
      keyPoints: [
        plain.slice(0, 90) || title,
        `来自 ${feedCfg.name} 热门科技流摘要，点击底部「前往原帖」查看完整原文。`
      ],
      background: '已按时效性与热门降噪规则过滤低互动或促销杂讯，不搬运全文。',
      sources: [{ id: feedCfg.id, name: feedCfg.name, url }],
      ...(avatar ? { sourceAvatar: avatar } : {}),
      sourceType: 'rss',
      heatLabel: feedCfg.heatLabel || '软件精选',
      popularityScore: Math.max(100, 1000 - parsed.length * 120),
      publishedAt
    });
  }
  return parsed;
}

async function fetchHackerNewsItems(hnCfg, thresholds) {
  if (!hnCfg?.enabled) return [];
  const ids = await fetchJsonSafe('https://hacker-news.firebaseio.com/v0/topstories.json');
  if (!Array.isArray(ids) || ids.length === 0) return [];

  const limit = typeof hnCfg.limit === 'number' ? hnCfg.limit : 10;
  const minScore = typeof thresholds?.hnMinScore === 'number'
    ? thresholds.hnMinScore
    : typeof hnCfg.minScore === 'number'
      ? hnCfg.minScore
      : 100;
  const minComments = typeof thresholds?.hnMinComments === 'number' ? thresholds.hnMinComments : 25;
  const avatar = isValidAvatar(hnCfg.avatarUrl)
    ? hnCfg.avatarUrl.trim()
    : '/icons/sources/hn.svg';

  const candidates = ids.slice(0, 30);
  const rawStories = [];

  for (let i = 0; i < candidates.length; i += 8) {
    const chunk = candidates.slice(i, i + 8);
    const loaded = await Promise.all(
      chunk.map((id) => fetchJsonSafe(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {}, 6000))
    );
    for (const s of loaded) {
      if (
        s &&
        s.type === 'story' &&
        typeof s.title === 'string' &&
        Number(s.score || 0) >= minScore &&
        Number(s.descendants || 0) >= minComments
      ) {
        const targetUrl =
          typeof s.url === 'string' && s.url.startsWith('https://')
            ? s.url
            : `https://news.ycombinator.com/item?id=${s.id}`;
        rawStories.push({ ...s, targetUrl });
      }
    }
    if (rawStories.length >= limit) break;
  }

  const picked = rawStories.slice(0, limit);
  return Promise.all(
    picked.map(async (s) => {
      const zhTitle = (await translateEnToZhSafe(s.title)) || stripEmoji(s.title);
      const cleanOrig = stripEmoji(s.title);
      const publishedAt =
        typeof s.time === 'number' ? new Date(s.time * 1000).toISOString() : new Date().toISOString();
      const score = Number(s.score || 0);
      const comments = Number(s.descendants || 0);

      return {
        id: `hn-${s.id}`,
        category: 'news',
        title: zhTitle.slice(0, 60),
        updateSummary: `HN 高赞热议（${score} 赞 · ${comments} 评论）：${cleanOrig}`.slice(0, 52),
        summary: `Hacker News 热门讨论（${score} 赞 · ${comments} 条评论）：${zhTitle}。英文原标题：${cleanOrig}。`,
        keyPoints: [
          `社区热度：${score} 分，累计 ${comments} 条英文开发者讨论`,
          `英文原标题：${cleanOrig}`
        ],
        background: '已按 HN 高互动热度阈值过滤，仅保留高赞与高讨论技术议题并提供中文导读。',
        sources: [
          {
            id: 'src-hn',
            name: 'Hacker News 精选',
            url: s.targetUrl
          }
        ],
        sourceAvatar: avatar,
        sourceType: 'hn',
        heatLabel: `${score} 赞 · ${comments} 评`,
        popularityScore: score * 10 + comments * 5,
        publishedAt
      };
    })
  );
}

async function fetchAppinnHotItems(hrCfg, excludeKeywords) {
  if (!hrCfg?.enabled) return [];
  const data = await fetchJsonSafe(hrCfg.url || 'https://meta.appinn.net/top.json?period=weekly');
  const topics = data?.topic_list?.topics;
  if (!Array.isArray(topics)) return [];

  const limit = typeof hrCfg.limit === 'number' ? hrCfg.limit : 12;
  const avatar = isValidAvatar(hrCfg.avatarUrl) ? hrCfg.avatarUrl.trim() : '/icons/sources/appinn.png';
  const results = [];

  for (const t of topics) {
    if (results.length >= limit) break;
    if (!t || t.pinned || !t.id || !t.title) continue;
    const title = cleanHtmlText(t.title).slice(0, 64);
    if (!title || hasBlockedKeyword(title, excludeKeywords)) continue;

    const url = `https://meta.appinn.net/t/${t.slug || 'topic'}/${t.id}`;
    const views = Number(t.views || 0);
    const likes = Number(t.like_count || 0);
    const replies = Math.max(0, Number(t.posts_count || 1) - 1);
    const excerpt = cleanHtmlText(t.excerpt || '');
    const heatLabel = `${formatCompactStat(views) || views} 浏览 · ${likes} 赞`;
    const updateSummary = (
      excerpt && excerpt !== title ? excerpt : `小众软件社区热议（${replies} 条讨论 · ${views} 次浏览）`
    ).slice(0, 50);

    results.push({
      id: `appinn-hot-${t.id}`,
      category: 'news',
      title,
      updateSummary,
      summary: excerpt
        ? `小众软件热榜讨论（${heatLabel}）：${excerpt.slice(0, 120)}`
        : `小众软件社区本周热议话题「${title}」，共 ${replies} 条讨论、${views} 次浏览。`,
      keyPoints: [
        `社区热度：${views.toLocaleString()} 次浏览，${likes} 赞，${replies} 条回复`,
        '来源：小众软件论坛每周热榜，点击底部跳转原讨论帖。'
      ],
      background: '聚合小众软件论坛高互动软件推荐与工具讨论，过滤低质量水帖。',
      sources: [{ id: 'src-appinn-hot', name: hrCfg.name || '小众软件热榜', url }],
      sourceAvatar: avatar,
      sourceType: 'hotrank',
      heatLabel,
      popularityScore: views + likes * 30 + replies * 15,
      publishedAt: t.bumped_at || t.created_at || new Date().toISOString()
    });
  }
  return results;
}

async function fetchPojie52HotItems(hrCfg, excludeKeywords, existingItems) {
  if (!hrCfg?.enabled) return [];
  const minIntervalHours = typeof hrCfg.minIntervalHours === 'number' ? hrCfg.minIntervalHours : 4;
  const cached = (existingItems || []).filter((x) => String(x?.id || '').startsWith('pojie52-'));
  const latestCachedTs = cached.reduce(
    (max, it) => Math.max(max, Date.parse(it.publishedAt || '') || 0),
    0
  );
  if (cached.length >= 3 && latestCachedTs > 0 && Date.now() - latestCachedTs < minIntervalHours * 3600 * 1000) {
    console.log(`[sync-feed] 52pojie cooldown active (<${minIntervalHours}h), reusing ${cached.length} items`);
    return cached;
  }

  const data = await fetchJsonSafe(hrCfg.url || 'https://uapis.cn/api/v1/misc/hotboard?type=52pojie');
  const list = data?.list;
  if (!Array.isArray(list)) return cached;

  const limit = typeof hrCfg.limit === 'number' ? hrCfg.limit : 10;
  const avatar = isValidAvatar(hrCfg.avatarUrl) ? hrCfg.avatarUrl.trim() : '/icons/sources/52pojie.svg';
  const fallbackUrl = normalizeSafeUrl(hrCfg.fallbackPageUrl || 'https://www.52pojie.cn/forum.php?mod=guide&view=hot');
  const nowIso = new Date().toISOString();
  const results = [];

  for (const row of list) {
    if (results.length >= limit) break;
    const title = cleanHtmlText(row?.title || '').slice(0, 64);
    if (!title || hasBlockedKeyword(title, excludeKeywords)) continue;

    const rank = Number(row?.index || results.length + 1);
    const author = cleanHtmlText(row?.extra?.author || '');
    const rawUrl = normalizeSafeUrl(row?.url || '');
    const url = rawUrl || fallbackUrl;
    if (!url) continue;

    const heatLabel = `热榜 #${rank}`;
    results.push({
      id: `pojie52-${shortUrlHash(title)}`,
      category: 'news',
      title,
      updateSummary: `吾爱破解今日热榜第 ${rank} 位${author ? ` · 作者 ${author}` : ''} · 仅作标题跳转`,
      summary: `吾爱破解今日热榜（第 ${rank} 位${author ? ` · 作者 ${author}` : ''}）：${title}。本站仅保留标题与外链跳转，不抓取搬运原帖正文。`,
      keyPoints: [
        `热榜排名：今日第 ${rank} 位${author ? `（发帖人：${author}）` : ''}`,
        '仅索引标题与原站入口，点击底部「前往原帖」查看完整原帖。'
      ],
      background: '已按每 4 小时降频与合规词过滤，仅收录工具讨论标题并外链回原站。',
      sources: [{ id: 'src-52pojie', name: hrCfg.name || '吾爱破解今日热榜', url }],
      sourceAvatar: avatar,
      sourceType: 'hotrank',
      heatLabel,
      popularityScore: Math.max(400, 3200 - rank * 150),
      publishedAt: nowIso
    });
  }
  return results;
}

async function fetchV2exHotItems(hrCfg, excludeKeywords) {
  if (!hrCfg?.enabled) return [];
  const list = await fetchJsonSafe(hrCfg.url || 'https://www.v2ex.com/api/topics/hot.json');
  if (!Array.isArray(list)) return [];

  const limit = typeof hrCfg.limit === 'number' ? hrCfg.limit : 12;
  const excludeNodes = new Set(Array.isArray(hrCfg.excludeNodes) ? hrCfg.excludeNodes : []);
  const avatar = isValidAvatar(hrCfg.avatarUrl) ? hrCfg.avatarUrl.trim() : '/icons/sources/v2ex.png';
  const results = [];

  for (const t of list) {
    if (results.length >= limit) break;
    if (!t || !t.id || !t.title) continue;
    const nodeTitle = cleanHtmlText(t.node?.title || t.node?.name || '');
    if (nodeTitle && excludeNodes.has(nodeTitle)) continue;

    const title = cleanHtmlText(t.title).slice(0, 64);
    const plainContent = cleanHtmlText(t.content || t.content_rendered || '');
    if (!title || hasBlockedKeyword(`${title} ${plainContent}`, excludeKeywords)) continue;

    const url = normalizeSafeUrl(t.url || `https://www.v2ex.com/t/${t.id}`);
    if (!url) continue;

    const replies = Number(t.replies || 0);
    const heatLabel = `${replies} 回复${nodeTitle ? ` · ${nodeTitle}` : ''}`;
    const firstSentence = plainContent.split(/[。！？!?\n]/)[0]?.trim() || '';
    const updateSummary = (
      firstSentence && firstSentence !== title ? firstSentence : `V2EX「${nodeTitle || '技术'}」热议：${replies} 条开发者回复`
    ).slice(0, 50);

    results.push({
      id: `v2ex-hot-${t.id}`,
      category: 'news',
      title,
      updateSummary,
      summary: plainContent
        ? `V2EX 热议（${heatLabel}）：${plainContent.slice(0, 120)}`
        : `V2EX 今日热门话题「${title}」（${heatLabel}），点击前往原帖查看开发者讨论。`,
      keyPoints: [
        `节点与热度：${nodeTitle || '技术讨论'} · 累计 ${replies} 条回复`,
        plainContent ? plainContent.slice(0, 96) : '来自 V2EX 今日全站热门榜精选技术讨论。'
      ],
      background: '已过滤求职/问答/交易等生活水帖，保留开发工具与软件工程热门讨论。',
      sources: [{ id: 'src-v2ex-hot', name: hrCfg.name || 'V2EX 技术社区', url }],
      sourceAvatar: avatar,
      sourceType: 'hotrank',
      heatLabel,
      popularityScore: replies * 25 + 400,
      publishedAt:
        typeof t.created === 'number'
          ? new Date(t.created * 1000).toISOString()
          : new Date().toISOString()
    });
  }
  return results;
}

async function fetchGitHubTrendingItems(hrCfg, excludeKeywords) {
  if (!hrCfg?.enabled) return [];
  const html = await fetchTextSafe(hrCfg.url || 'https://github.com/trending?since=daily');
  if (!html) return [];

  const limit = typeof hrCfg.limit === 'number' ? hrCfg.limit : 12;
  const blocks = html.match(/<article class="Box-row"[\s\S]*?<\/article>/g) || [];
  const candidates = [];

  for (const block of blocks) {
    if (candidates.length >= limit) break;
    const ownerRepo = (block.match(/<h2[^>]*>[\s\S]*?href="\/([^"]+)"/i)?.[1] || '').trim();
    if (!ownerRepo || !ownerRepo.includes('/')) continue;

    const desc = cleanHtmlText(block.match(/<p class="col-9[^>]*>([\s\S]*?)<\/p>/i)?.[1] || '');
    const lang = cleanHtmlText(block.match(/<span[^>]*itemprop="programmingLanguage"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
    const todayRaw = (block.match(/([\d,]+)\s+stars\s+today/i)?.[1] || '0').replace(/,/g, '');
    const totalRaw = (block.match(/href="\/[^"]+\/stargazers"[^>]*>[\s\S]*?([\d,]+)\s*<\/a>/i)?.[1] || '0').replace(/,/g, '');
    const todayStars = Number.parseInt(todayRaw, 10) || 0;
    const totalStars = Number.parseInt(totalRaw, 10) || 0;

    if (hasBlockedKeyword(`${ownerRepo} ${desc}`, excludeKeywords)) continue;
    candidates.push({ ownerRepo, desc, lang, todayStars, totalStars, rank: candidates.length + 1 });
  }

  const nowIso = new Date().toISOString();
  return Promise.all(
    candidates.map(async (c) => {
      const zhDesc = c.desc ? (await translateEnToZhSafe(c.desc)) || c.desc : '';
      const heatLabel = `今日 +${c.todayStars.toLocaleString()} 星${c.totalStars > 0 ? ` · 总 ${formatCompactStat(c.totalStars) || c.totalStars}` : ''}`;
      const owner = c.ownerRepo.split('/')[0];

      return {
        id: `gh-trend-${c.ownerRepo.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase()}`,
        category: 'news',
        title: `${c.ownerRepo}${c.lang ? ` (${c.lang})` : ''}`,
        updateSummary: zhDesc
          ? `${heatLabel} · ${zhDesc}`.slice(0, 52)
          : `GitHub 今日趋势 #${c.rank}（${heatLabel}）`.slice(0, 52),
        summary: zhDesc
          ? `GitHub 今日热榜 #${c.rank}（${heatLabel}）：${zhDesc}`
          : `开源项目 ${c.ownerRepo} 登上 GitHub 今日趋势第 ${c.rank} 名（${heatLabel}）。`,
        keyPoints: [
          `趋势表现：今日新增 ${c.todayStars.toLocaleString()} 星标${c.totalStars > 0 ? `，累计 ${c.totalStars.toLocaleString()} 星标` : ''}`,
          c.desc ? `项目简介：${c.desc}` : '点击底部前往 GitHub 仓库查看源码与 Release。'
        ],
        background: '每日抓取 GitHub Trending 开源榜单，筛选值得关注的新锐工具与效率软件。',
        sources: [
          {
            id: 'src-gh-trending',
            name: hrCfg.name || 'GitHub 今日热榜',
            url: `https://github.com/${c.ownerRepo}`
          }
        ],
        sourceAvatar: `https://github.com/${owner}.png?size=64`,
        sourceType: 'hotrank',
        heatLabel,
        stars: c.totalStars || undefined,
        popularityScore: c.todayStars * 20 + Math.round(c.totalStars / 10),
        publishedAt: nowIso
      };
    })
  );
}

async function fetchSspaiHotItems(hrCfg, excludeKeywords) {
  if (!hrCfg?.enabled) return [];
  const data = await fetchJsonSafe(
    hrCfg.url ||
      'https://sspai.com/api/v1/article/tag/page/get?limit=15&offset=0&tag=%E7%83%AD%E9%97%A8%E6%96%87%E7%AB%A0&released=false'
  );
  const rows = data?.data;
  if (!Array.isArray(rows)) return [];

  const limit = typeof hrCfg.limit === 'number' ? hrCfg.limit : 8;
  const avatar = isValidAvatar(hrCfg.avatarUrl) ? hrCfg.avatarUrl.trim() : '/icons/sources/sspai.png';
  const results = [];

  for (const row of rows) {
    if (results.length >= limit) break;
    if (!row || !row.id || !row.title) continue;
    const title = cleanHtmlText(row.title).slice(0, 64);
    let summaryText = cleanHtmlText(row.summary || '')
      .replace(/^>?\s*下载少数派客户端[^\n>]*?(?:实用、好用的正版软件，少数派为你呈现)?\s*/g, '')
      .replace(/^>?\s*实用、好用的正版软件，少数派为你呈现\s*/g, '')
      .trim();
    if (!title || hasBlockedKeyword(`${title} ${summaryText}`, excludeKeywords)) continue;

    const likes = Number(row.like_count || 0);
    const comments = Number(row.comment_count || 0);
    const heatLabel = `${likes} 赞 · ${comments} 评`;
    const url = `https://sspai.com/post/${row.id}`;
    const publishedAt =
      typeof row.released_time === 'number' && row.released_time > 0
        ? new Date(row.released_time * 1000).toISOString()
        : new Date().toISOString();

    results.push({
      id: `sspai-hot-${row.id}`,
      category: 'news',
      title,
      updateSummary: (summaryText && summaryText.length >= 10
        ? summaryText
        : `少数派热门软件评测与效率技巧（${heatLabel}）`).slice(0, 50),
      summary: summaryText
        ? `少数派热门（${heatLabel}）：${summaryText.slice(0, 120)}`
        : `少数派高赞精选文章「${title}」（${heatLabel}）。`,
      keyPoints: [
        `互动热度：${likes} 赞 · ${comments} 条评论`,
        summaryText ? summaryText.slice(0, 96) : '来自少数派热门榜单精选效率软件与实用技巧。'
      ],
      background: '取自少数派热门榜单，聚焦正版工具评测与工作流实践。',
      sources: [{ id: 'src-sspai-hot', name: hrCfg.name || '少数派热门', url }],
      sourceAvatar: avatar,
      sourceType: 'hotrank',
      heatLabel,
      popularityScore: likes * 35 + comments * 20,
      publishedAt
    });
  }
  return results;
}

async function fetchProductHuntItems(phCfg, excludeKeywords) {
  if (!phCfg?.enabled) return [];
  const xml = await fetchTextSafe(phCfg.url || 'https://www.producthunt.com/feed');
  if (!xml) return [];

  const limit = typeof phCfg.limit === 'number' ? phCfg.limit : 8;
  const avatar = isValidAvatar(phCfg.avatarUrl)
    ? phCfg.avatarUrl.trim()
    : '/icons/sources/ph.png';
  const matches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const candidates = [];

  for (const block of matches) {
    if (candidates.length >= limit) break;
    const rawTitle = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(
      /<!\[CDATA\[([\s\S]*?)\]\]>/g,
      '$1'
    );
    const rawLink =
      block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] ||
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ||
      '';
    const rawDesc = (
      block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ||
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] ||
      ''
    ).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    const rawDate =
      block.match(/<published[^>]*>([\s\S]*?)<\/published>/i)?.[1] ||
      block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)?.[1] ||
      block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ||
      '';

    const origTitle = cleanHtmlText(rawTitle).slice(0, 64);
    const url = normalizeSafeUrl(rawLink);
    const plainDesc = cleanHtmlText(rawDesc).replace(/\s*Discussion\s*\|\s*Link\s*$/i, '').trim();
    if (!origTitle || !url) continue;
    if (hasBlockedKeyword(`${origTitle} ${plainDesc}`, excludeKeywords)) continue;

    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    candidates.push({ origTitle, plainDesc, url, publishedAt, rank: candidates.length });
  }

  return Promise.all(
    candidates.map(async (c) => {
      const zhTitle = (await translateEnToZhSafe(c.origTitle)) || c.origTitle;
      const zhDesc = c.plainDesc ? (await translateEnToZhSafe(c.plainDesc)) || c.plainDesc : '';
      return {
        id: `ph-${shortUrlHash(c.url)}`,
        category: 'news',
        title: `${zhTitle.slice(0, 56)}`,
        updateSummary: zhDesc ? zhDesc.slice(0, 48) : `Product Hunt 当日热门新品：${c.origTitle}`.slice(0, 48),
        summary: zhDesc
          ? `Product Hunt 每日新品精选：${zhDesc.slice(0, 120)}`
          : `Product Hunt 每日热门新品：${c.origTitle}，点击前往产品主页了解详情。`,
        keyPoints: [
          `产品名称：${c.origTitle}`,
          zhDesc ? `一句话介绍：${zhDesc.slice(0, 100)}` : '来自 Product Hunt 每日新工具榜单推荐。'
        ],
        background: '由 Product Hunt 每日榜单自动提取靠前热门产品并补充中文速览。',
        sources: [{ id: 'src-ph', name: 'Product Hunt 精选', url: c.url }],
        sourceAvatar: avatar,
        sourceType: 'ph',
        heatLabel: `今日榜单 #${c.rank + 1}`,
        popularityScore: Math.max(200, 1200 - c.rank * 100),
        publishedAt: c.publishedAt
      };
    })
  );
}

function buildCatalogReleaseItems(iosData, androidData, dockerData, defaultAvatars, thresholds) {
  const generated = [];
  const appMinStars = typeof thresholds?.appMinStars === 'number' ? thresholds.appMinStars : 50;
  const dockerMinPulls = typeof thresholds?.dockerMinPulls === 'number' ? thresholds.dockerMinPulls : 100000;

  // Popular + recently updated iOS apps (up to 18) sorted by stars desc -> date desc
  const iosPopular = [...(iosData?.items || [])]
    .filter((a) => a && a.name && a.latestVersion && (a.versionDate || a.updatedAt))
    .filter((a) => Number(a.stars || 0) >= appMinStars || a.featured)
    .sort((a, b) => {
      const starDiff = Number(b.stars || 0) - Number(a.stars || 0);
      if (starDiff !== 0) return starDiff;
      return String(b.versionDate || b.updatedAt).localeCompare(String(a.versionDate || a.updatedAt));
    })
    .slice(0, 18);

  for (const app of iosPopular) {
    const ch = app.channels?.[0];
    const ownerRepo = extractGitHubOwnerRepo(ch?.releaseUrl || ch?.url || '');
    const sourceUrl =
      (ch?.releaseUrl && ch.releaseUrl.startsWith('https://') && ch.releaseUrl) ||
      (ownerRepo ? `https://github.com/${ownerRepo}/releases` : undefined);
    const pubAt = app.versionDate || app.updatedAt;
    const cleanVer = cleanVersionNumber(app.latestVersion);
    const stars = typeof app.stars === 'number' ? app.stars : 0;
    const cleanAppSummary = stripEmoji(app.summary || '').slice(0, 40);

    generated.push({
      id: `rel-ios-${app.canonicalId}-${cleanVer || 'latest'}`,
      category: 'app',
      platform: 'ios',
      title: `${stripEmoji(app.name)}${cleanVer ? ` v${cleanVer}` : ''} 发布更新`,
      updateSummary: `${cleanVer ? `更新至 v${cleanVer} · ` : ''}${cleanAppSummary || 'GitHub 开源 iOS 应用同步新版本'}`,
      summary: `${stripEmoji(app.name)}（iOS）同步新版本${cleanVer ? ` v${cleanVer}` : ''}：${stripEmoji(app.summary || '').slice(0, 95)}`,
      keyPoints: [
        cleanVer ? `最新版本：v${cleanVer}` : 'GitHub 开源版本持续更新',
        stars > 0 ? `GitHub 热度：${stars.toLocaleString()} Stars` : `应用说明：${cleanAppSummary}`
      ],
      background: '按高星热度与发布时间自动追踪热门开源 iOS 应用动态。',
      sources: [
        {
          id: 'src-ios-catalog',
          name: ownerRepo ? `GitHub · ${ownerRepo}` : 'iOS 开源目录同步',
          ...(sourceUrl ? { url: sourceUrl } : {})
        }
      ],
      sourceAvatar: githubOrgAvatar(ownerRepo, defaultAvatars?.github),
      sourceType: 'release',
      ...(stars > 0 ? { stars } : {}),
      popularityScore: stars,
      publishedAt: pubAt,
      targetId: app.canonicalId.includes(':') ? app.canonicalId : `ios:${app.canonicalId}`
    });
  }

  // Popular + recently updated Android apps (up to 15) sorted by stars desc -> date desc
  const androidPopular = [...(androidData?.items || [])]
    .filter((a) => a && a.name && (a.versionDate || a.updatedAt))
    .filter((a) => Number(a.stars || 0) >= appMinStars)
    .sort((a, b) => {
      const starDiff = Number(b.stars || 0) - Number(a.stars || 0);
      if (starDiff !== 0) return starDiff;
      return String(b.versionDate || b.updatedAt).localeCompare(String(a.versionDate || a.updatedAt));
    })
    .slice(0, 15);

  for (const app of androidPopular) {
    const ch = app.channels?.[0];
    const cleanVer = cleanVersionNumber(app.latestVersion);
    const verLabel = cleanVer ? `v${cleanVer}` : '近期仓库更新';
    const releaseUrl = ch?.releaseUrl || ch?.url;
    const ownerRepo = extractGitHubOwnerRepo(releaseUrl || '');
    const stars = typeof app.stars === 'number' ? app.stars : 0;
    const cleanAppSummary = stripEmoji(app.summary || '').slice(0, 38);

    generated.push({
      id: `rel-android-${app.canonicalId}-${cleanVer || String(app.updatedAt).slice(0, 10)}`,
      category: 'app',
      platform: 'android',
      title: `${stripEmoji(app.name)} ${verLabel} 同步动态`,
      updateSummary: `${verLabel} · ${cleanAppSummary || '安卓高星开源项目维护更新'}`,
      summary: `${stripEmoji(app.name)}（安卓开源）保持活跃维护：${stripEmoji(app.summary || '').slice(0, 95)}`,
      keyPoints: [
        `版本与状态：${verLabel}`,
        stars > 0
          ? `GitHub 星标：${stars.toLocaleString()} Stars`
          : '开源项目直链发布，可在应用页查看历史或一键跳转 Release'
      ],
      background: '按高星热度阈值与最近发布自动追踪安卓高星开源应用。',
      sources: [
        {
          id: 'src-android-catalog',
          name: ownerRepo ? `GitHub · ${ownerRepo}` : 'Android GitHub Releases',
          ...(releaseUrl && releaseUrl.startsWith('https://') ? { url: releaseUrl } : {})
        }
      ],
      sourceAvatar: githubOrgAvatar(ownerRepo, defaultAvatars?.github),
      sourceType: 'release',
      ...(stars > 0 ? { stars } : {}),
      popularityScore: stars,
      publishedAt: app.versionDate || app.updatedAt,
      targetId: app.canonicalId
    });
  }

  // Popular + recently updated Docker containers (up to 18) sorted by dual-rank score
  const dockerScore = (d) =>
    Number(d.githubStars || 0) + (d.dockerPulls ? Math.log10(Number(d.dockerPulls) + 1) * 500 : 0);

  const dockerPopular = [...(dockerData?.items || [])]
    .filter((d) => d && d.name && d.updatedAt)
    .filter((d) => Number(d.githubStars || 0) >= 5000 || Number(d.dockerPulls || 0) >= dockerMinPulls)
    .sort((a, b) => {
      const diff = dockerScore(b) - dockerScore(a);
      if (diff !== 0) return diff;
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    })
    .slice(0, 18);

  for (const d of dockerPopular) {
    const cleanVer = cleanVersionNumber(d.latestVersion);
    const verStr = cleanVer ? ` v${cleanVer}` : '';
    const repoUrl = d.githubRepo || d.repoUrl;
    const guideSlug = Array.isArray(d.guideSlugs) && d.guideSlugs[0] ? d.guideSlugs[0] : undefined;
    const stars = typeof d.githubStars === 'number' ? d.githubStars : 0;
    const pulls = typeof d.dockerPulls === 'number' ? d.dockerPulls : 0;
    const popScore = Math.round(dockerScore(d));
    const statPart = [
      stars > 0 ? `${formatCompactStat(stars)} 星` : '',
      pulls > 0 ? `${formatCompactStat(pulls)} 拉取` : ''
    ]
      .filter(Boolean)
      .join(' · ');

    generated.push({
      id: `rel-docker-${d.id}-${String(d.updatedAt).slice(0, 10)}`,
      category: 'docker',
      title: `${stripEmoji(d.name)}${verStr} 容器项目动态`,
      updateSummary: `${verStr ? `${verStr.trim()} 镜像同步` : '镜像同步更新'}${statPart ? ` (${statPart})` : ''} · ${stripEmoji(d.summary).slice(0, 26)}`,
      summary: `${stripEmoji(d.summary)}（${stars > 0 ? `${stars.toLocaleString()} Stars` : '开源容器'}${pulls > 0 ? ` / ${pulls.toLocaleString()} 拉取` : ''}）`,
      keyPoints: [
        `镜像标识：${d.dockerImage || d.name}`,
        Array.isArray(d.pitfalls) && d.pitfalls[0]
          ? `避坑提醒：${stripEmoji(d.pitfalls[0])}`
          : '可在下方联动私服容器卡一键复制 AI 部署提示词或 Compose。'
      ],
      background: '按 GitHub 星标与 Docker Hub 拉取双榜热度追踪热门私服容器更新。',
      sources: [
        {
          id: 'src-docker-catalog',
          name: 'Docker Hub 官方生态',
          ...(repoUrl && repoUrl.startsWith('https://') ? { url: repoUrl } : {})
        }
      ],
      sourceAvatar: defaultAvatars?.dockerHub || '/icons/sources/docker.png',
      sourceType: 'dockerhub',
      ...(stars > 0 ? { stars } : {}),
      ...(pulls > 0 ? { pulls } : {}),
      popularityScore: popScore,
      publishedAt: d.updatedAt,
      targetId: d.canonicalId,
      ...(guideSlug ? { guideSlug } : {})
    });
  }

  return generated;
}

function buildAvatarLookup(cfg, liveTgAvatars) {
  const bySourceId = new Map();
  const bySourceName = new Map();

  for (const ch of cfg.telegramChannels || []) {
    const av = liveTgAvatars.get(ch.id) || ch.avatarUrl;
    if (isValidAvatar(av)) {
      if (ch.id) bySourceId.set(ch.id, av);
      if (ch.name) bySourceName.set(ch.name, av);
    }
  }
  for (const rss of cfg.rssFeeds || []) {
    if (isValidAvatar(rss.avatarUrl)) {
      if (rss.id) bySourceId.set(rss.id, rss.avatarUrl);
      if (rss.name) bySourceName.set(rss.name, rss.avatarUrl);
    }
  }
  for (const gh of cfg.githubReleaseFeeds || []) {
    const av = isValidAvatar(gh.avatarUrl) ? gh.avatarUrl : githubOrgAvatar(gh.ownerRepo, cfg.defaultAvatars?.github);
    if (gh.id) bySourceId.set(gh.id, av);
    if (gh.name) bySourceName.set(gh.name, av);
  }
  for (const hub of cfg.dockerHubFeeds || []) {
    const av = isValidAvatar(hub.avatarUrl) ? hub.avatarUrl : cfg.defaultAvatars?.dockerHub;
    if (isValidAvatar(av)) {
      if (hub.id) bySourceId.set(hub.id, av);
      if (hub.name) bySourceName.set(hub.name, av);
    }
  }
  for (const hr of Object.values(cfg.hotRankSources || {})) {
    if (isValidAvatar(hr?.avatarUrl)) {
      if (hr.name) bySourceName.set(hr.name, hr.avatarUrl);
    }
  }
  if (isValidAvatar(cfg.hnConfig?.avatarUrl)) {
    bySourceId.set('src-hn', cfg.hnConfig.avatarUrl);
    bySourceName.set('Hacker News 精选', cfg.hnConfig.avatarUrl);
  }
  if (isValidAvatar(cfg.productHuntConfig?.avatarUrl)) {
    bySourceId.set('src-ph', cfg.productHuntConfig.avatarUrl);
    bySourceName.set('Product Hunt 精选', cfg.productHuntConfig.avatarUrl);
  }

  return { bySourceId, bySourceName, defaultAvatars: cfg.defaultAvatars || {} };
}

function resolveFallbackAvatar(item, lookup) {
  // Configured local /icons/sources/* icons always supersede legacy remote favicons
  const src = item.sources?.[0];
  if (src?.id && lookup.bySourceId.has(src.id)) {
    const configured = lookup.bySourceId.get(src.id);
    if (configured.startsWith('/icons/')) return configured;
  }
  if (src?.name && lookup.bySourceName.has(src.name)) {
    const configured = lookup.bySourceName.get(src.name);
    if (configured.startsWith('/icons/')) return configured;
  }

  const existing = item.sourceAvatar || item.channelAvatar;
  if (isValidAvatar(existing)) return existing.trim();

  if (src?.id && lookup.bySourceId.has(src.id)) {
    return lookup.bySourceId.get(src.id);
  }
  if (src?.name && lookup.bySourceName.has(src.name)) {
    return lookup.bySourceName.get(src.name);
  }
  const ownerRepo = extractGitHubOwnerRepo(src?.url || '');
  if (ownerRepo) {
    return githubOrgAvatar(ownerRepo, lookup.defaultAvatars.github);
  }
  if (src?.name?.includes('GitHub') || item.sourceType === 'release' || item.category === 'app') {
    if (src?.name?.includes('Mihon')) return 'https://github.com/mihonapp.png?size=64';
    if (src?.name?.includes('Obtainium')) return 'https://github.com/ImranR98.png?size=64';
    if (src?.name?.includes('MetaCubeX')) return 'https://github.com/MetaCubeX.png?size=64';
    if (src?.name?.includes('LocalSend')) return 'https://github.com/localsend.png?size=64';
    return lookup.defaultAvatars.github || '/icons/sources/github.png';
  }
  if (item.sourceType === 'dockerhub' || item.category === 'docker') {
    return lookup.defaultAvatars.dockerHub || '/icons/sources/docker.png';
  }
  if (item.sourceType === 'hn') {
    return lookup.defaultAvatars.hn || '/icons/sources/hn.svg';
  }
  if (item.sourceType === 'ph') {
    return lookup.defaultAvatars.productHunt || '/icons/sources/ph.png';
  }
  if (src?.id === 'src-52pojie') {
    return lookup.defaultAvatars.pojie52 || '/icons/sources/52pojie.svg';
  }
  return lookup.defaultAvatars.github || '/icons/sources/github.png';
}

function resolveStrictCategory(rawItem) {
  const srcType = rawItem.sourceType;
  const tid = rawItem.targetId || rawItem.appId || '';
  if (
    srcType === 'telegram' ||
    srcType === 'rss' ||
    srcType === 'hn' ||
    srcType === 'ph' ||
    srcType === 'hotrank'
  ) {
    return { category: 'news', platform: undefined };
  }
  if (tid.startsWith('docker:') || srcType === 'dockerhub' || rawItem.category === 'docker') {
    return { category: 'docker', platform: undefined };
  }
  if (tid.startsWith('android:') || rawItem.platform === 'android') {
    return { category: 'app', platform: 'android' };
  }
  if (tid.startsWith('ios:') || rawItem.category === 'app') {
    return { category: 'app', platform: 'ios' };
  }
  return { category: 'news', platform: undefined };
}

function sanitizeFeedItem(item, lookup, metricsIndex) {
  if (!item || typeof item !== 'object') return null;
  const cleanSources = Array.isArray(item.sources)
    ? item.sources
        .map((s) => ({
          ...(s.id ? { id: s.id } : {}),
          name: stripEmoji(String(s.name || '外部来源')),
          ...(typeof s.url === 'string' && s.url.startsWith('https://') ? { url: s.url.trim() } : {})
        }))
        .filter((s) => s.name)
    : [];

  const { category, platform } = resolveStrictCategory(item);
  const tid = item.targetId || item.appId;
  const metaStat = tid ? metricsIndex?.get(tid) : undefined;
  const stars = typeof item.stars === 'number' ? item.stars : metaStat?.stars;
  const pulls = typeof item.pulls === 'number' ? item.pulls : metaStat?.pulls;
  const popularityScore =
    typeof item.popularityScore === 'number' ? item.popularityScore : metaStat?.popularityScore;

  const resolvedAvatar = resolveFallbackAvatar({ ...item, category, sources: cleanSources }, lookup);
  const next = {
    ...item,
    category,
    title: cleanHtmlText(String(item.title || '')),
    summary: cleanHtmlText(String(item.summary || '')),
    ...(item.detail ? { detail: cleanHtmlText(String(item.detail)) } : {}),
    ...(Array.isArray(item.keyPoints)
      ? { keyPoints: item.keyPoints.map((k) => cleanHtmlText(String(k))).filter(Boolean) }
      : {}),
    ...(item.background ? { background: cleanHtmlText(String(item.background)) } : {}),
    sources: cleanSources
  };
  if (typeof item.updateSummary === 'string' && item.updateSummary.trim()) {
    next.updateSummary = cleanHtmlText(item.updateSummary);
  }
  if (typeof item.heatLabel === 'string' && item.heatLabel.trim()) {
    next.heatLabel = cleanHtmlText(item.heatLabel);
  }
  if (platform) next.platform = platform;
  else delete next.platform;
  if (typeof stars === 'number' && stars > 0) next.stars = stars;
  if (typeof pulls === 'number' && pulls > 0) next.pulls = pulls;
  if (typeof popularityScore === 'number' && popularityScore > 0) next.popularityScore = popularityScore;
  next.updateSummary = buildUpdateSummary(next, item.updateSummary);
  delete next.channelAvatar;
  if (isValidAvatar(resolvedAvatar)) {
    next.sourceAvatar = resolvedAvatar;
  }
  return next;
}

function buildMetricsIndex(iosData, androidData, dockerData) {
  const index = new Map();
  for (const a of [...(iosData?.items || []), ...(androidData?.items || [])]) {
    if (!a?.canonicalId) continue;
    const stars = typeof a.stars === 'number' ? a.stars : 0;
    if (stars > 0) index.set(a.canonicalId, { stars, popularityScore: stars });
  }
  for (const d of dockerData?.items || []) {
    if (!d?.canonicalId) continue;
    const stars = typeof d.githubStars === 'number' ? d.githubStars : 0;
    const pulls = typeof d.dockerPulls === 'number' ? d.dockerPulls : 0;
    const pop = Math.round(stars + (pulls > 0 ? Math.log10(pulls + 1) * 500 : 0));
    index.set(d.canonicalId, {
      ...(stars > 0 ? { stars } : {}),
      ...(pulls > 0 ? { pulls } : {}),
      popularityScore: pop
    });
  }
  return index;
}

async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  if (!cfg) throw new Error('Missing sources.config.json');
  validateSourceAvatars(cfg);

  const feedLatestPath = path.join(DATA_DIR, 'feed', 'latest.json');
  const [existingFeed, iosData, androidData, dockerData] = await Promise.all([
    readJsonSafe(feedLatestPath, { archives: [], items: [] }),
    readJsonSafe(path.join(DATA_DIR, 'apps', 'ios.json'), { items: [] }),
    readJsonSafe(path.join(DATA_DIR, 'apps', 'android.json'), { items: [] }),
    readJsonSafe(path.join(DATA_DIR, 'apps', 'docker.json'), { items: [] })
  ]);

  const existingItems = Array.isArray(existingFeed?.items) ? existingFeed.items : [];
  const thresholds = cfg.popularityThresholds || {};
  const adKeywords = Array.isArray(cfg.adKeywords) ? cfg.adKeywords : [];
  const rssExclude = Array.isArray(thresholds.rssExcludeKeywords) ? thresholds.rssExcludeKeywords : [];
  const allExcludeKeywords = [...new Set([...adKeywords, ...rssExclude])];
  const maxFeedItems = typeof cfg.maxFeedItems === 'number' ? cfg.maxFeedItems : 100;
  const defaultTgLimit = typeof cfg.tgLimitPerChannel === 'number' ? cfg.tgLimitPerChannel : 20;
  const defaultRssLimit = Math.min(
    typeof cfg.rssLimitPerFeed === 'number' ? cfg.rssLimitPerFeed : 10,
    typeof thresholds.rssPerFeedPopularCap === 'number' ? thresholds.rssPerFeedPopularCap : 5
  );
  const tgMinViews = typeof thresholds.tgMinViews === 'number' ? thresholds.tgMinViews : 2500;
  const rssMaxAgeHours = typeof thresholds.rssMaxAgeHours === 'number' ? thresholds.rssMaxAgeHours : 96;

  const liveNews = [];
  const liveTgAvatars = new Map();

  // 1. Public Telegram channels filtered by popularity views threshold
  for (const ch of cfg.telegramChannels || []) {
    if (!ch.enabled || !ch.handle) continue;
    const chLimit = typeof ch.limit === 'number' ? ch.limit : defaultTgLimit;
    const chMinViews = typeof ch.minViews === 'number' ? ch.minViews : tgMinViews;
    const html = await fetchTextSafe(`https://t.me/s/${ch.handle}`);
    const { items, avatar } = parseTelegramChannelHtml(html, ch, adKeywords, chLimit, chMinViews);
    if (isValidAvatar(avatar)) liveTgAvatars.set(ch.id, avatar);
    liveNews.push(...items);
  }

  // 2. All configured RSS tech feeds (capped for quality, filtered by max age & noise keywords)
  const enabledRss = (cfg.rssFeeds || []).filter((r) => r.enabled && r.url);
  for (let i = 0; i < enabledRss.length; i += 5) {
    const chunk = enabledRss.slice(i, i + 5);
    const parsedGroups = await Promise.all(
      chunk.map(async (rss) => {
        const rssLimit = Math.min(
          typeof rss.limit === 'number' ? rss.limit : 10,
          defaultRssLimit
        );
        return parseRssFeedXml(await fetchTextSafe(rss.url), rss, allExcludeKeywords, rssLimit, rssMaxAgeHours);
      })
    );
    for (const g of parsedGroups) liveNews.push(...g);
  }

  // 3. Software hot rankings (小众软件热榜, 吾爱破解今日热榜, V2EX, GitHub Trending, 少数派热门, HN, PH)
  const hr = cfg.hotRankSources || {};
  const [appinnHotItems, pojie52HotItems, v2exHotItems, ghTrendItems, sspaiHotItems, hnItems, phItems] =
    await Promise.all([
      fetchAppinnHotItems(hr.appinnHot, allExcludeKeywords),
      fetchPojie52HotItems(hr.pojie52Hot, allExcludeKeywords, existingItems),
      fetchV2exHotItems(hr.v2exHot, allExcludeKeywords),
      fetchGitHubTrendingItems(hr.githubTrending, allExcludeKeywords),
      fetchSspaiHotItems(hr.sspaiHot, allExcludeKeywords),
      fetchHackerNewsItems(cfg.hnConfig, thresholds),
      fetchProductHuntItems(cfg.productHuntConfig, allExcludeKeywords)
    ]);
  liveNews.push(
    ...appinnHotItems,
    ...pojie52HotItems,
    ...v2exHotItems,
    ...ghTrendItems,
    ...sspaiHotItems,
    ...hnItems,
    ...phItems
  );

  // 4. Configured release/dockerhub feeds + popular catalog updates
  const metricsIndex = buildMetricsIndex(iosData, androidData, dockerData);

  for (const gh of cfg.githubReleaseFeeds || []) {
    if (!gh.enabled || !gh.ownerRepo) continue;
    const info = await fetchGitHubMetrics(gh.ownerRepo);
    if (info?.latestVersion && info?.releaseUrl) {
      const stat = gh.targetId ? metricsIndex.get(gh.targetId) : undefined;
      liveNews.push({
        id: `ghrel-${gh.id}-${cleanVersionNumber(info.latestVersion)}`,
        category: gh.category || 'app',
        ...(gh.platform ? { platform: gh.platform } : {}),
        title: `${gh.ownerRepo.split('/')[1]} v${cleanVersionNumber(info.latestVersion)} 发布更新`,
        updateSummary: `v${cleanVersionNumber(info.latestVersion)} 正式发布，点击查看变更日志或一键获取`,
        summary: `开源项目 ${gh.ownerRepo} 在 GitHub 发布新版本 v${cleanVersionNumber(info.latestVersion)}，可跳转官方 Release 页面核对变更日志。`,
        keyPoints: [`最新版本：v${cleanVersionNumber(info.latestVersion)}`, '来自 GitHub Releases 官方仓库动态。'],
        background: '由 GitHub Releases 配置化订阅源自动生成动态提示。',
        sources: [{ id: gh.id, name: gh.name, url: info.releaseUrl }],
        sourceAvatar: isValidAvatar(gh.avatarUrl)
          ? gh.avatarUrl
          : githubOrgAvatar(gh.ownerRepo, cfg.defaultAvatars?.github),
        sourceType: 'release',
        ...(typeof info.stars === 'number' ? { stars: info.stars } : stat?.stars ? { stars: stat.stars } : {}),
        popularityScore: typeof info.stars === 'number' ? info.stars : stat?.popularityScore || 1000,
        publishedAt: info.updatedAt || new Date().toISOString(),
        ...(gh.targetId ? { targetId: gh.targetId } : {}),
        ...(gh.guideSlug ? { guideSlug: gh.guideSlug } : {})
      });
    }
  }

  for (const hub of cfg.dockerHubFeeds || []) {
    if (!hub.enabled || !hub.dockerHubRepo) continue;
    const info = await fetchDockerHubMetrics(hub.dockerHubRepo);
    if (info?.updatedAt) {
      const stat = hub.targetId ? metricsIndex.get(hub.targetId) : undefined;
      const pulls = typeof info.pulls === 'number' ? info.pulls : stat?.pulls || 0;
      const stars = stat?.stars || 0;
      liveNews.push({
        id: `dhub-${hub.id}-${info.updatedAt.slice(0, 10)}`,
        category: 'docker',
        title: `${hub.dockerHubRepo} 容器镜像同步更新`,
        updateSummary: `官方镜像同步构建 · 累计拉取 ${formatCompactStat(pulls) || '活跃'}`,
        summary: `Docker Hub 仓库 ${hub.dockerHubRepo} 推送了最新镜像构建（当前累计拉取 ${pulls.toLocaleString()} 次）。`,
        keyPoints: [`累计拉取：${pulls.toLocaleString()} 次`, '建议结合只读目录挂载与反代安全使用。'],
        background: '由 Docker Hub 配置化订阅源监测镜像更新动态。',
        sources: [{ id: hub.id, name: hub.name, url: `https://hub.docker.com/r/${hub.dockerHubRepo}` }],
        sourceAvatar: isValidAvatar(hub.avatarUrl)
          ? hub.avatarUrl
          : cfg.defaultAvatars?.dockerHub || '/icons/sources/docker.png',
        sourceType: 'dockerhub',
        ...(stars > 0 ? { stars } : {}),
        ...(pulls > 0 ? { pulls } : {}),
        popularityScore: Math.round(stars + (pulls > 0 ? Math.log10(pulls + 1) * 500 : 0)),
        publishedAt: info.updatedAt,
        ...(hub.targetId ? { targetId: hub.targetId } : {}),
        ...(hub.guideSlug ? { guideSlug: hub.guideSlug } : {})
      });
    }
  }

  liveNews.push(...buildCatalogReleaseItems(iosData, androidData, dockerData, cfg.defaultAvatars, thresholds));

  const aiPolishedCount = await polishFeedWithGeminiIfConfigured(liveNews);
  if (aiPolishedCount > 0) {
    console.log(`[sync-feed] Gemini polished ${aiPolishedCount} items`);
  }

  const avatarLookup = buildAvatarLookup(cfg, liveTgAvatars);

  // Merge, backfill avatars & metrics, enforce strict categories, filter stale/retired sources
  const enabledRssIds = new Set((cfg.rssFeeds || []).filter((r) => r.enabled).map((r) => r.id));
  const enabledTgIds = new Set((cfg.telegramChannels || []).filter((c) => c.enabled).map((c) => c.id));
  const activeNewsSourceIds = new Set([
    'src-appinn-hot',
    'src-52pojie',
    'src-v2ex-hot',
    'src-gh-trending',
    'src-sspai-hot',
    'src-hn',
    'src-ph',
    ...enabledRssIds,
    ...enabledTgIds
  ]);

  const combined = [...liveNews, ...existingItems];
  const deduped = [];
  const seenKeys = new Set();
  const sharedFallbackUrls = new Set(['https://www.52pojie.cn/forum.php?mod=guide&view=hot']);

  for (const rawItem of combined) {
    const item = sanitizeFeedItem(rawItem, avatarLookup, metricsIndex);
    if (!item || !item.id || !item.title) continue;
    if (hasBlockedKeyword(`${item.title} ${item.summary}`, allExcludeKeywords)) continue;
    const urlKey = item.sources?.[0]?.url || '';
    const uniqueUrlKey = urlKey && !sharedFallbackUrls.has(urlKey) ? urlKey : '';
    const titleKey = item.title.trim().toLowerCase();
    if (
      seenKeys.has(item.id) ||
      (uniqueUrlKey && seenKeys.has(uniqueUrlKey)) ||
      seenKeys.has(titleKey)
    ) {
      continue;
    }
    seenKeys.add(item.id);
    if (uniqueUrlKey) seenKeys.add(uniqueUrlKey);
    seenKeys.add(titleKey);
    deduped.push(item);
  }

  // Ensure latest.json keeps all three categories balanced; purge retired pure-news sources from main feed
  const appBucket = deduped
    .filter((x) => x.category === 'app')
    .sort((a, b) => (b.popularityScore || 0) - (a.popularityScore || 0) || String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const dockerBucket = deduped
    .filter((x) => x.category === 'docker')
    .sort((a, b) => (b.popularityScore || 0) - (a.popularityScore || 0) || String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const newsPool = deduped.filter(
    (x) => x.category === 'news' && activeNewsSourceIds.has(x.sources?.[0]?.id || '')
  );

  // Interleave software hot-ranking sources so initial 20 items show diverse platforms
  const newsBySrc = new Map();
  for (const x of newsPool) {
    const sid = x.sources?.[0]?.id || 'other';
    if (!newsBySrc.has(sid)) newsBySrc.set(sid, []);
    newsBySrc.get(sid).push(x);
  }
  for (const list of newsBySrc.values()) {
    list.sort(
      (a, b) =>
        (b.popularityScore || 0) - (a.popularityScore || 0) ||
        String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
    );
  }

  const pickedApps = [
    ...appBucket.filter((x) => (x.platform || 'ios') === 'ios').slice(0, 15),
    ...appBucket.filter((x) => x.platform === 'android').slice(0, 15)
  ];
  const pickedDocker = dockerBucket.slice(0, 18);
  const pickedIds = new Set([...pickedApps, ...pickedDocker].map((x) => x.id));
  const newsQuota = Math.max(0, maxFeedItems - pickedApps.length - pickedDocker.length);
  const pickedNews = [];
  const srcQueues = [...newsBySrc.values()];
  const cursors = srcQueues.map(() => 0);
  while (pickedNews.length < newsQuota) {
    let addedInRound = false;
    for (let qi = 0; qi < srcQueues.length; qi += 1) {
      const queue = srcQueues[qi];
      while (cursors[qi] < queue.length && pickedIds.has(queue[cursors[qi]].id)) {
        cursors[qi] += 1;
      }
      if (cursors[qi] < queue.length && pickedNews.length < newsQuota) {
        const candidate = queue[cursors[qi]];
        cursors[qi] += 1;
        pickedIds.add(candidate.id);
        pickedNews.push(candidate);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
  }

  const latestItems = [...pickedNews, ...pickedApps, ...pickedDocker]
    .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')))
    .slice(0, maxFeedItems);

  const latestIdSet = new Set(latestItems.map((x) => x.id));
  const overflowItems = deduped.filter((x) => !latestIdSet.has(x.id));

  const archivesSet = new Set(Array.isArray(existingFeed?.archives) ? existingFeed.archives : []);
  const byMonthOverflow = new Map();
  for (const item of overflowItems) {
    const month = String(item.publishedAt || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    if (!byMonthOverflow.has(month)) byMonthOverflow.set(month, []);
    byMonthOverflow.get(month).push(item);
    archivesSet.add(month);
  }

  for (const month of archivesSet) {
    const archivePath = path.join(DATA_DIR, 'feed', 'archive', `${month}.json`);
    const prevArch = await readJsonSafe(archivePath, { version: 3, month, items: [] });
    const incoming = byMonthOverflow.get(month) || [];
    const prevMap = new Map();
    for (const raw of prevArch.items || []) {
      const cleaned = sanitizeFeedItem(raw, avatarLookup, metricsIndex);
      if (cleaned?.id) prevMap.set(cleaned.id, cleaned);
    }
    for (const it of incoming) {
      if (it?.id) prevMap.set(it.id, it);
    }
    const mergedMonth = [...prevMap.values()].sort((a, b) =>
      String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
    );
    await writeJsonPretty(archivePath, {
      version: 3,
      updatedAt: new Date().toISOString(),
      month,
      items: mergedMonth
    });
  }

  const sortedArchives = [...archivesSet].sort((a, b) => b.localeCompare(a));
  await writeJsonPretty(feedLatestPath, {
    version: 3,
    updatedAt: new Date().toISOString(),
    archives: sortedArchives,
    items: latestItems
  });

  const catCounts = { news: 0, app: 0, docker: 0 };
  for (const x of latestItems) catCounts[x.category] = (catCounts[x.category] || 0) + 1;
  console.log(
    `[sync-feed] wrote ${latestItems.length} feed items (news: ${catCounts.news}, app: ${catCounts.app}, docker: ${catCounts.docker}, overflow archived: ${overflowItems.length})`
  );
}

main().catch((err) => {
  console.error('[sync-feed] failed:', err);
  process.exit(1);
});
