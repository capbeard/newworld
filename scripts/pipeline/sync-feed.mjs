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
  readJsonSafe,
  stripEmoji,
  translateEnToZhSafe,
  writeJsonPretty
} from './lib.mjs';

function shortUrlHash(url) {
  return createHash('sha1').update(String(url || '')).digest('hex').slice(0, 12);
}

function isValidHttpsAvatar(url) {
  return typeof url === 'string' && url.trim().startsWith('https://');
}

function validateSourceAvatars(cfg) {
  const missing = [];
  for (const ch of cfg.telegramChannels || []) {
    if (ch.enabled && !isValidHttpsAvatar(ch.avatarUrl)) {
      missing.push(`telegramChannels:${ch.id || ch.handle}`);
    }
  }
  for (const rss of cfg.rssFeeds || []) {
    if (rss.enabled && !isValidHttpsAvatar(rss.avatarUrl)) {
      missing.push(`rssFeeds:${rss.id || rss.name}`);
    }
  }
  for (const gh of cfg.githubReleaseFeeds || []) {
    if (gh.enabled && !isValidHttpsAvatar(gh.avatarUrl)) {
      missing.push(`githubReleaseFeeds:${gh.id || gh.ownerRepo}`);
    }
  }
  for (const hub of cfg.dockerHubFeeds || []) {
    if (hub.enabled && !isValidHttpsAvatar(hub.avatarUrl)) {
      missing.push(`dockerHubFeeds:${hub.id || hub.dockerHubRepo}`);
    }
  }
  if (cfg.hnConfig?.enabled && !isValidHttpsAvatar(cfg.hnConfig.avatarUrl)) {
    missing.push('hnConfig');
  }
  if (cfg.productHuntConfig?.enabled && !isValidHttpsAvatar(cfg.productHuntConfig.avatarUrl)) {
    missing.push('productHuntConfig');
  }
  if (missing.length > 0) {
    throw new Error(`[sync-feed] Enabled sources missing required https:// avatarUrl: ${missing.join(', ')}`);
  }
}

function githubOrgAvatar(ownerRepo, fallbackUrl) {
  if (typeof ownerRepo === 'string' && ownerRepo.includes('/')) {
    const owner = ownerRepo.split('/')[0].trim();
    if (/^[A-Za-z0-9_.-]+$/.test(owner)) {
      return `https://github.com/${owner}.png?size=64`;
    }
  }
  return fallbackUrl || 'https://github.githubassets.com/favicons/favicon.png';
}

function decodeHtmlEntities(str) {
  return stripEmoji(
    String(str || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#x27;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function normalizeSafeUrl(rawUrl) {
  let u = decodeHtmlEntities(rawUrl).trim();
  if (u.startsWith('http://www.ruanyifeng.com/')) {
    u = u.replace(/^http:\/\//i, 'https://');
  }
  return u.startsWith('https://') ? u : '';
}

function hasAdKeyword(text, adKeywords) {
  if (!text) return false;
  return adKeywords.some((kw) => kw && text.includes(kw));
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
  const keyPoints = sentences.slice(0, 3).map((s) => s.slice(0, 90));
  if (keyPoints.length < 2) {
    keyPoints.push('原文已保留外部来源跳转，可在底部点击前往原帖核对上下文。');
  }

  return {
    title,
    summary: summary || '来自关注科技频道的最新动态摘要。',
    keyPoints,
    background: '由公开频道动态自动提炼摘要与要点，不搬运长篇原文或广告内容。'
  };
}

function extractTelegramAvatar(html, fallbackAvatar) {
  if (html) {
    const ogMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
    if (isValidHttpsAvatar(ogMatch?.[1])) return ogMatch[1].trim();
    const photoMatch = html.match(/tgme_page_photo_image[^>]*>\s*<img[^>]+src="([^"]+)"/i);
    if (isValidHttpsAvatar(photoMatch?.[1])) return photoMatch[1].trim();
  }
  return isValidHttpsAvatar(fallbackAvatar) ? fallbackAvatar.trim() : undefined;
}

function parseTelegramChannelHtml(html, channel, adKeywords, limit = 20) {
  if (!html) return { items: [], avatar: extractTelegramAvatar(null, channel.avatarUrl) };
  const resolvedAvatar = extractTelegramAvatar(html, channel.avatarUrl);

  const blocks = html.split('<div class="tgme_widget_message_wrap');
  const results = [];

  for (const block of blocks.slice(1)) {
    const postMatch = block.match(/data-post="([^"]+)"/);
    const timeMatch = block.match(/<time[^>]+datetime="([^"]+)"/);
    const textMatch = block.match(
      /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/
    );
    if (!postMatch || !textMatch) continue;

    const postPath = postMatch[1];
    const postUrl = `https://t.me/${postPath}`;
    const plain = decodeHtmlEntities(textMatch[1]);
    if (plain.length < 24) continue;
    if (hasAdKeyword(plain, adKeywords)) continue;

    const { title, summary, keyPoints, background } = summarizePostText(plain);
    const publishedAt = timeMatch?.[1] || new Date().toISOString();

    results.push({
      id: `tg-${postPath.replace(/\//g, '-')}`,
      category: 'news',
      title,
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
      ...(resolvedAvatar ? { sourceAvatar: resolvedAvatar, channelAvatar: resolvedAvatar } : {}),
      sourceType: 'telegram',
      publishedAt
    });
  }

  return { items: results.slice(-limit).reverse(), avatar: resolvedAvatar };
}

function parseRssFeedXml(xml, feedCfg, adKeywords, limit = 10) {
  if (!xml) return [];
  const matches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const parsed = [];
  const avatar = isValidHttpsAvatar(feedCfg.avatarUrl) ? feedCfg.avatarUrl.trim() : undefined;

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

    const title = decodeHtmlEntities(rawTitle).slice(0, 56);
    const url = normalizeSafeUrl(rawLink.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
    const plain = decodeHtmlEntities(rawDesc);
    if (!title || !url) continue;
    if (hasAdKeyword(`${title} ${plain}`, adKeywords)) continue;

    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const summary = plain.slice(0, 140) || `${feedCfg.name}最新科技动态：${title}`;
    parsed.push({
      id: `rss-${feedCfg.id}-${shortUrlHash(url)}`,
      category: 'news',
      title,
      summary,
      keyPoints: [
        plain.slice(0, 90) || title,
        `来自 ${feedCfg.name} RSS 订阅精选摘要，点击底部「前往原帖」查看完整内容。`
      ],
      background: '由配置化科技 RSS 源提取标题与简述，不搬运长篇原文。',
      sources: [{ id: feedCfg.id, name: feedCfg.name, url }],
      ...(avatar ? { sourceAvatar: avatar } : {}),
      sourceType: 'rss',
      publishedAt
    });
  }
  return parsed;
}

async function fetchHackerNewsItems(hnCfg) {
  if (!hnCfg?.enabled) return [];
  const ids = await fetchJsonSafe('https://hacker-news.firebaseio.com/v0/topstories.json');
  if (!Array.isArray(ids) || ids.length === 0) return [];

  const limit = typeof hnCfg.limit === 'number' ? hnCfg.limit : 10;
  const minScore = typeof hnCfg.minScore === 'number' ? hnCfg.minScore : 40;
  const avatar = isValidHttpsAvatar(hnCfg.avatarUrl)
    ? hnCfg.avatarUrl.trim()
    : 'https://news.ycombinator.com/y18.svg';

  const candidates = ids.slice(0, 26);
  const rawStories = [];

  for (let i = 0; i < candidates.length; i += 8) {
    const chunk = candidates.slice(i, i + 8);
    const loaded = await Promise.all(
      chunk.map((id) => fetchJsonSafe(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {}, 6000))
    );
    for (const s of loaded) {
      if (s && s.type === 'story' && typeof s.title === 'string' && (s.score || 0) >= minScore) {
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
        summary: `Hacker News 热门讨论（${score} 赞 · ${comments} 条评论）：${zhTitle}。英文原标题：${cleanOrig}。`,
        keyPoints: [
          `社区热度：${score} 分，累计 ${comments} 条英文开发者讨论`,
          `英文原标题：${cleanOrig}`
        ],
        background: '由 Hacker News Top Stories 自动筛选高热度技术议题并提供中文导读。',
        sources: [
          {
            id: 'src-hn',
            name: 'Hacker News 精选',
            url: s.targetUrl
          }
        ],
        sourceAvatar: avatar,
        sourceType: 'hn',
        publishedAt
      };
    })
  );
}

async function fetchProductHuntItems(phCfg, adKeywords) {
  if (!phCfg?.enabled) return [];
  const xml = await fetchTextSafe(phCfg.url || 'https://www.producthunt.com/feed');
  if (!xml) return [];

  const limit = typeof phCfg.limit === 'number' ? phCfg.limit : 8;
  const avatar = isValidHttpsAvatar(phCfg.avatarUrl)
    ? phCfg.avatarUrl.trim()
    : 'https://ph-static.imgix.net/ph-favicon-brand-500.ico';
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

    const origTitle = decodeHtmlEntities(rawTitle).slice(0, 64);
    const url = normalizeSafeUrl(rawLink);
    const plainDesc = decodeHtmlEntities(rawDesc).replace(/\s*Discussion\s*\|\s*Link\s*$/i, '').trim();
    if (!origTitle || !url) continue;
    if (hasAdKeyword(`${origTitle} ${plainDesc}`, adKeywords)) continue;

    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    candidates.push({ origTitle, plainDesc, url, publishedAt });
  }

  return Promise.all(
    candidates.map(async (c) => {
      const zhTitle = (await translateEnToZhSafe(c.origTitle)) || c.origTitle;
      const zhDesc = c.plainDesc ? (await translateEnToZhSafe(c.plainDesc)) || c.plainDesc : '';
      return {
        id: `ph-${shortUrlHash(c.url)}`,
        category: 'news',
        title: `${zhTitle.slice(0, 56)}`,
        summary: zhDesc
          ? `Product Hunt 每日新品精选：${zhDesc.slice(0, 120)}`
          : `Product Hunt 每日热门新品：${c.origTitle}，点击前往产品主页了解详情。`,
        keyPoints: [
          `产品名称：${c.origTitle}`,
          zhDesc ? `一句话介绍：${zhDesc.slice(0, 100)}` : '来自 Product Hunt 每日新工具榜单推荐。'
        ],
        background: '由 Product Hunt 每日榜单自动提取并补充中文速览，点击底部前往产品原帖。',
        sources: [{ id: 'src-ph', name: 'Product Hunt 精选', url: c.url }],
        sourceAvatar: avatar,
        sourceType: 'ph',
        publishedAt: c.publishedAt
      };
    })
  );
}

function buildCatalogReleaseItems(iosData, androidData, dockerData, defaultAvatars) {
  const generated = [];

  // Top 12 newest iOS updates from full catalog
  const iosSorted = [...(iosData?.items || [])]
    .filter((a) => a && a.name && a.latestVersion && (a.versionDate || a.updatedAt))
    .sort((a, b) => String(b.versionDate || b.updatedAt).localeCompare(String(a.versionDate || a.updatedAt)))
    .slice(0, 12);

  for (const app of iosSorted) {
    const ch = app.channels?.[0];
    const ownerRepo = extractGitHubOwnerRepo(ch?.releaseUrl || ch?.url || '');
    const sourceUrl =
      (ch?.releaseUrl && ch.releaseUrl.startsWith('https://') && ch.releaseUrl) ||
      (ownerRepo ? `https://github.com/${ownerRepo}/releases` : undefined);
    const pubAt = app.versionDate || app.updatedAt;
    generated.push({
      id: `rel-ios-${app.canonicalId}-${app.latestVersion}`,
      category: 'app',
      platform: 'ios',
      title: `${stripEmoji(app.name)} v${app.latestVersion} 发布更新`,
      summary: `${stripEmoji(app.name)}（iOS）同步新版本 v${app.latestVersion}：${stripEmoji(app.summary || '').slice(0, 95)}`,
      keyPoints: [
        `最新版本：v${app.latestVersion}`,
        `应用说明：${stripEmoji(app.summary || '前往应用页核对渠道与版本信息。').slice(0, 90)}`
      ],
      background: '根据应用目录公开上游版本时间戳自动生成更新动态，可在下方直接联动前往应用页获取。',
      sources: [
        {
          id: 'src-ios-catalog',
          name: ownerRepo ? `GitHub · ${ownerRepo}` : 'iOS 开源目录同步',
          ...(sourceUrl ? { url: sourceUrl } : {})
        }
      ],
      sourceAvatar: githubOrgAvatar(ownerRepo, defaultAvatars?.github),
      sourceType: 'release',
      publishedAt: pubAt,
      targetId: app.canonicalId.includes(':') ? app.canonicalId : `ios:${app.canonicalId}`
    });
  }

  // Top 10 newest Android updates from full catalog
  const androidSorted = [...(androidData?.items || [])]
    .filter((a) => a && a.name && (a.versionDate || a.updatedAt))
    .sort((a, b) => String(b.versionDate || b.updatedAt).localeCompare(String(a.versionDate || a.updatedAt)))
    .slice(0, 10);

  for (const app of androidSorted) {
    const ch = app.channels?.[0];
    const verLabel = app.latestVersion ? `v${app.latestVersion}` : '近期仓库更新';
    const releaseUrl = ch?.releaseUrl || ch?.url;
    const ownerRepo = extractGitHubOwnerRepo(releaseUrl || '');
    generated.push({
      id: `rel-android-${app.canonicalId}-${app.latestVersion || String(app.updatedAt).slice(0, 10)}`,
      category: 'app',
      platform: 'android',
      title: `${stripEmoji(app.name)} ${verLabel} 同步动态`,
      summary: `${stripEmoji(app.name)}（安卓开源）保持活跃维护：${stripEmoji(app.summary || '').slice(0, 95)}`,
      keyPoints: [
        `版本与状态：${verLabel}`,
        typeof app.stars === 'number'
          ? `GitHub 星标：${app.stars.toLocaleString()} Stars`
          : '开源项目直链发布，可在应用页查看历史或一键跳转 Release'
      ],
      background: '根据安卓高星开源目录自动追踪最新 Release 与仓库活跃度。',
      sources: [
        {
          id: 'src-android-catalog',
          name: ownerRepo ? `GitHub · ${ownerRepo}` : 'Android GitHub Releases',
          ...(releaseUrl && releaseUrl.startsWith('https://') ? { url: releaseUrl } : {})
        }
      ],
      sourceAvatar: githubOrgAvatar(ownerRepo, defaultAvatars?.github),
      sourceType: 'release',
      publishedAt: app.versionDate || app.updatedAt,
      targetId: app.canonicalId
    });
  }

  // Top 12 newest Docker updates from full catalog
  const dockerSorted = [...(dockerData?.items || [])]
    .filter((d) => d && d.name && d.updatedAt)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .slice(0, 12);

  for (const d of dockerSorted) {
    const verStr = d.latestVersion ? ` v${d.latestVersion}` : '';
    const repoUrl = d.githubRepo || d.repoUrl;
    const guideSlug = Array.isArray(d.guideSlugs) && d.guideSlugs[0] ? d.guideSlugs[0] : undefined;
    generated.push({
      id: `rel-docker-${d.id}-${String(d.updatedAt).slice(0, 10)}`,
      category: 'docker',
      title: `${stripEmoji(d.name)}${verStr} 容器项目动态`,
      summary: `${stripEmoji(d.summary)}（${typeof d.githubStars === 'number' ? `${d.githubStars.toLocaleString()} Stars` : '开源容器'}${typeof d.dockerPulls === 'number' ? ` / ${d.dockerPulls.toLocaleString()} 拉取` : ''}）`,
      keyPoints: [
        `镜像标识：${d.dockerImage || d.name}`,
        Array.isArray(d.pitfalls) && d.pitfalls[0]
          ? `避坑提醒：${stripEmoji(d.pitfalls[0])}`
          : '可在下方联动私服容器卡一键复制 AI 部署提示词或 Compose。'
      ],
      background: '由私服双榜容器目录自动追踪上游镜像与仓库活跃度。',
      sources: [
        {
          id: 'src-docker-catalog',
          name: 'Docker Hub 官方生态',
          ...(repoUrl && repoUrl.startsWith('https://') ? { url: repoUrl } : {})
        }
      ],
      sourceAvatar: defaultAvatars?.dockerHub || 'https://github.com/docker.png?size=64',
      sourceType: 'dockerhub',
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
    if (isValidHttpsAvatar(av)) {
      if (ch.id) bySourceId.set(ch.id, av);
      if (ch.name) bySourceName.set(ch.name, av);
    }
  }
  for (const rss of cfg.rssFeeds || []) {
    if (isValidHttpsAvatar(rss.avatarUrl)) {
      if (rss.id) bySourceId.set(rss.id, rss.avatarUrl);
      if (rss.name) bySourceName.set(rss.name, rss.avatarUrl);
    }
  }
  for (const gh of cfg.githubReleaseFeeds || []) {
    const av = isValidHttpsAvatar(gh.avatarUrl) ? gh.avatarUrl : githubOrgAvatar(gh.ownerRepo, cfg.defaultAvatars?.github);
    if (gh.id) bySourceId.set(gh.id, av);
    if (gh.name) bySourceName.set(gh.name, av);
  }
  for (const hub of cfg.dockerHubFeeds || []) {
    const av = isValidHttpsAvatar(hub.avatarUrl) ? hub.avatarUrl : cfg.defaultAvatars?.dockerHub;
    if (isValidHttpsAvatar(av)) {
      if (hub.id) bySourceId.set(hub.id, av);
      if (hub.name) bySourceName.set(hub.name, av);
    }
  }
  if (isValidHttpsAvatar(cfg.hnConfig?.avatarUrl)) {
    bySourceId.set('src-hn', cfg.hnConfig.avatarUrl);
    bySourceName.set('Hacker News 精选', cfg.hnConfig.avatarUrl);
  }
  if (isValidHttpsAvatar(cfg.productHuntConfig?.avatarUrl)) {
    bySourceId.set('src-ph', cfg.productHuntConfig.avatarUrl);
    bySourceName.set('Product Hunt 精选', cfg.productHuntConfig.avatarUrl);
  }

  return { bySourceId, bySourceName, defaultAvatars: cfg.defaultAvatars || {} };
}

function resolveFallbackAvatar(item, lookup) {
  const existing = item.sourceAvatar || item.channelAvatar;
  if (isValidHttpsAvatar(existing)) return existing.trim();

  const src = item.sources?.[0];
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
    return lookup.defaultAvatars.github || 'https://github.githubassets.com/favicons/favicon.png';
  }
  if (item.sourceType === 'dockerhub' || item.category === 'docker') {
    return lookup.defaultAvatars.dockerHub || 'https://github.com/docker.png?size=64';
  }
  if (item.sourceType === 'hn') {
    return lookup.defaultAvatars.hn || 'https://news.ycombinator.com/y18.svg';
  }
  if (item.sourceType === 'ph') {
    return lookup.defaultAvatars.productHunt || 'https://ph-static.imgix.net/ph-favicon-brand-500.ico';
  }
  return lookup.defaultAvatars.github || 'https://github.githubassets.com/favicons/favicon.png';
}

function sanitizeFeedItem(item, lookup) {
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

  const resolvedAvatar = resolveFallbackAvatar({ ...item, sources: cleanSources }, lookup);
  const next = {
    ...item,
    title: stripEmoji(String(item.title || '')),
    summary: stripEmoji(String(item.summary || '')),
    ...(item.detail ? { detail: stripEmoji(String(item.detail)) } : {}),
    ...(Array.isArray(item.keyPoints)
      ? { keyPoints: item.keyPoints.map((k) => stripEmoji(String(k))).filter(Boolean) }
      : {}),
    ...(item.background ? { background: stripEmoji(String(item.background)) } : {}),
    sources: cleanSources
  };
  if (isValidHttpsAvatar(resolvedAvatar)) {
    next.sourceAvatar = resolvedAvatar;
    if (next.sourceType === 'telegram') next.channelAvatar = resolvedAvatar;
  }
  return next;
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
  const adKeywords = Array.isArray(cfg.adKeywords) ? cfg.adKeywords : [];
  const maxFeedItems = typeof cfg.maxFeedItems === 'number' ? cfg.maxFeedItems : 100;
  const defaultTgLimit = typeof cfg.tgLimitPerChannel === 'number' ? cfg.tgLimitPerChannel : 20;
  const defaultRssLimit = typeof cfg.rssLimitPerFeed === 'number' ? cfg.rssLimitPerFeed : 10;

  const liveNews = [];
  const liveTgAvatars = new Map();

  // 1. Public Telegram channels (configurable per-channel limit, default 20)
  for (const ch of cfg.telegramChannels || []) {
    if (!ch.enabled || !ch.handle) continue;
    const chLimit = typeof ch.limit === 'number' ? ch.limit : defaultTgLimit;
    const html = await fetchTextSafe(`https://t.me/s/${ch.handle}`);
    const { items, avatar } = parseTelegramChannelHtml(html, ch, adKeywords, chLimit);
    if (isValidHttpsAvatar(avatar)) liveTgAvatars.set(ch.id, avatar);
    liveNews.push(...items);
  }

  // 2. All configured RSS tech feeds (concurrently in chunks of 5, configurable per-feed limit, default 10)
  const enabledRss = (cfg.rssFeeds || []).filter((r) => r.enabled && r.url);
  for (let i = 0; i < enabledRss.length; i += 5) {
    const chunk = enabledRss.slice(i, i + 5);
    const parsedGroups = await Promise.all(
      chunk.map(async (rss) => {
        const rssLimit = typeof rss.limit === 'number' ? rss.limit : defaultRssLimit;
        return parseRssFeedXml(await fetchTextSafe(rss.url), rss, adKeywords, rssLimit);
      })
    );
    for (const g of parsedGroups) liveNews.push(...g);
  }

  // 3. Hacker News & Product Hunt curated Chinese summaries
  const [hnItems, phItems] = await Promise.all([
    fetchHackerNewsItems(cfg.hnConfig),
    fetchProductHuntItems(cfg.productHuntConfig, adKeywords)
  ]);
  liveNews.push(...hnItems, ...phItems);

  // 4. Configured release/dockerhub feeds + full catalog release updates
  for (const gh of cfg.githubReleaseFeeds || []) {
    if (!gh.enabled || !gh.ownerRepo) continue;
    const info = await fetchGitHubMetrics(gh.ownerRepo);
    if (info?.latestVersion && info?.releaseUrl) {
      liveNews.push({
        id: `ghrel-${gh.id}-${info.latestVersion}`,
        category: gh.category || 'app',
        ...(gh.platform ? { platform: gh.platform } : {}),
        title: `${gh.ownerRepo.split('/')[1]} v${info.latestVersion} 发布更新`,
        summary: `开源项目 ${gh.ownerRepo} 在 GitHub 发布新版本 v${info.latestVersion}，可跳转官方 Release 页面核对变更日志。`,
        keyPoints: [`最新版本：v${info.latestVersion}`, '来自 GitHub Releases 官方仓库动态。'],
        background: '由 GitHub Releases 配置化订阅源自动生成动态提示。',
        sources: [{ id: gh.id, name: gh.name, url: info.releaseUrl }],
        sourceAvatar: isValidHttpsAvatar(gh.avatarUrl)
          ? gh.avatarUrl
          : githubOrgAvatar(gh.ownerRepo, cfg.defaultAvatars?.github),
        sourceType: 'release',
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
      liveNews.push({
        id: `dhub-${hub.id}-${info.updatedAt.slice(0, 10)}`,
        category: 'docker',
        title: `${hub.dockerHubRepo} 容器镜像同步更新`,
        summary: `Docker Hub 仓库 ${hub.dockerHubRepo} 推送了最新镜像构建（当前累计拉取 ${(info.pulls || 0).toLocaleString()} 次）。`,
        keyPoints: [`累计拉取：${(info.pulls || 0).toLocaleString()} 次`, '建议结合只读目录挂载与反代安全使用。'],
        background: '由 Docker Hub 配置化订阅源监测镜像更新动态。',
        sources: [{ id: hub.id, name: hub.name, url: `https://hub.docker.com/r/${hub.dockerHubRepo}` }],
        sourceAvatar: isValidHttpsAvatar(hub.avatarUrl)
          ? hub.avatarUrl
          : cfg.defaultAvatars?.dockerHub || 'https://github.com/docker.png?size=64',
        sourceType: 'dockerhub',
        publishedAt: info.updatedAt,
        ...(hub.targetId ? { targetId: hub.targetId } : {}),
        ...(hub.guideSlug ? { guideSlug: hub.guideSlug } : {})
      });
    }
  }

  liveNews.push(...buildCatalogReleaseItems(iosData, androidData, dockerData, cfg.defaultAvatars));

  const avatarLookup = buildAvatarLookup(cfg, liveTgAvatars);

  // Merge, backfill avatars, sanitize emojis, deduplicate by id/url/title
  const combined = [...liveNews, ...existingItems];
  const deduped = [];
  const seenKeys = new Set();

  for (const rawItem of combined) {
    const item = sanitizeFeedItem(rawItem, avatarLookup);
    if (!item || !item.id || !item.title) continue;
    const urlKey = item.sources?.[0]?.url || '';
    const titleKey = item.title.trim().toLowerCase();
    if (seenKeys.has(item.id) || (urlKey && seenKeys.has(urlKey)) || seenKeys.has(titleKey)) {
      continue;
    }
    seenKeys.add(item.id);
    if (urlKey) seenKeys.add(urlKey);
    seenKeys.add(titleKey);
    deduped.push(item);
  }

  deduped.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  const latestItems = deduped.slice(0, maxFeedItems);
  const overflowItems = deduped.slice(maxFeedItems);

  const archivesSet = new Set(Array.isArray(existingFeed?.archives) ? existingFeed.archives : []);
  const byMonthOverflow = new Map();
  for (const item of overflowItems) {
    const month = String(item.publishedAt || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    if (!byMonthOverflow.has(month)) byMonthOverflow.set(month, []);
    byMonthOverflow.get(month).push(item);
    archivesSet.add(month);
  }

  // Ensure ALL archive months (overflow + existing) have backfilled sourceAvatar
  for (const month of archivesSet) {
    const archivePath = path.join(DATA_DIR, 'feed', 'archive', `${month}.json`);
    const prevArch = await readJsonSafe(archivePath, { version: 3, month, items: [] });
    const incoming = byMonthOverflow.get(month) || [];
    const prevMap = new Map();
    for (const raw of prevArch.items || []) {
      const cleaned = sanitizeFeedItem(raw, avatarLookup);
      if (cleaned?.id) prevMap.set(cleaned.id, cleaned);
    }
    for (const it of incoming) {
      if (it?.id) prevMap.set(it.id, it);
    }
    const mergedMonth = [...prevMap.values()].sort((a, b) =>
      String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
    );
    const shouldWrite = incoming.length > 0 || (prevArch.items || []).some((x) => !x.sourceAvatar);
    if (shouldWrite) {
      await writeJsonPretty(archivePath, {
        version: 3,
        updatedAt: new Date().toISOString(),
        month,
        items: mergedMonth
      });
    }
  }

  const sortedArchives = [...archivesSet].sort((a, b) => b.localeCompare(a));
  await writeJsonPretty(feedLatestPath, {
    version: 3,
    updatedAt: new Date().toISOString(),
    archives: sortedArchives,
    items: latestItems
  });

  const missingAv = latestItems.filter((x) => !isValidHttpsAvatar(x.sourceAvatar)).length;
  console.log(
    `[sync-feed] wrote ${latestItems.length} feed items (live fetched: ${liveNews.length}, overflow archived: ${overflowItems.length}, missing sourceAvatar: ${missingAv})`
  );
}

main().catch((err) => {
  console.error('[sync-feed] failed:', err);
  process.exit(1);
});
