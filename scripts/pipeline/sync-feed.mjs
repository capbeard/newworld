import path from 'node:path';
import {
  DATA_DIR,
  PIPELINE_DIR,
  fetchTextSafe,
  readJsonSafe,
  writeJsonPretty
} from './lib.mjs';

function decodeHtmlEntities(str) {
  return str
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function summarizePostText(rawText) {
  const clean = rawText.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  const sentences = clean
    .split(/(?<=[。！？!?])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const first = sentences[0] || clean.slice(0, 48);
  const title = first.replace(/[。！？!?]+$/, '').slice(0, 38) || '频道动态速览';
  const summary = sentences.slice(0, 3).join('').slice(0, 140) || clean.slice(0, 140);
  const keyPoints = sentences.slice(0, 3).map((s) => s.slice(0, 80));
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

function parseTelegramChannelHtml(html, channel, adKeywords) {
  if (!html) return [];
  const avatarMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
  const channelAvatar =
    avatarMatch?.[1] && avatarMatch[1].startsWith('https://') ? avatarMatch[1] : undefined;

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
    if (plain.length < 28) continue;
    if (adKeywords.some((kw) => plain.includes(kw))) continue;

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
      ...(channelAvatar ? { channelAvatar } : {}),
      sourceType: 'telegram',
      publishedAt
    });
  }

  return results.slice(-6).reverse();
}

async function main() {
  const cfg = await readJsonSafe(path.join(PIPELINE_DIR, 'sources.config.json'));
  if (!cfg) throw new Error('Missing sources.config.json');

  const feedLatestPath = path.join(DATA_DIR, 'feed', 'latest.json');
  const existingFeed = await readJsonSafe(feedLatestPath, { archives: [], items: [] });
  const existingItems = Array.isArray(existingFeed?.items) ? existingFeed.items : [];
  const adKeywords = Array.isArray(cfg.adKeywords) ? cfg.adKeywords : [];
  const maxFeedItems = typeof cfg.maxFeedItems === 'number' ? cfg.maxFeedItems : 30;

  const liveNews = [];
  for (const ch of cfg.telegramChannels || []) {
    if (!ch.enabled || !ch.handle) continue;
    const html = await fetchTextSafe(`https://t.me/s/${ch.handle}`);
    const parsed = parseTelegramChannelHtml(html, ch, adKeywords);
    liveNews.push(...parsed);
  }

  // Keep existing curated feed items cleanly when live TG preview fetch returns 0 items
  const combined = [...liveNews, ...existingItems];
  const deduped = [];
  const seenKeys = new Set();

  for (const item of combined) {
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
  if (overflowItems.length > 0) {
    const byMonth = new Map();
    for (const item of overflowItems) {
      const month = String(item.publishedAt || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(month)) continue;
      if (!byMonth.has(month)) byMonth.set(month, []);
      byMonth.get(month).push(item);
    }
    for (const [month, monthItems] of byMonth.entries()) {
      const archivePath = path.join(DATA_DIR, 'feed', 'archive', `${month}.json`);
      const prevArch = await readJsonSafe(archivePath, { version: 3, month, items: [] });
      const prevMap = new Map((prevArch.items || []).map((x) => [x.id, x]));
      for (const it of monthItems) prevMap.set(it.id, it);
      const mergedMonth = [...prevMap.values()].sort((a, b) =>
        String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
      );
      await writeJsonPretty(archivePath, {
        version: 3,
        updatedAt: new Date().toISOString(),
        month,
        items: mergedMonth
      });
      archivesSet.add(month);
    }
  }

  const sortedArchives = [...archivesSet].sort((a, b) => b.localeCompare(a));
  await writeJsonPretty(feedLatestPath, {
    version: 3,
    updatedAt: new Date().toISOString(),
    archives: sortedArchives,
    items: latestItems
  });

  console.log(
    `[sync-feed] wrote ${latestItems.length} feed items (live TG parsed: ${liveNews.length}, archives: ${sortedArchives.length})`
  );
}

main().catch((err) => {
  console.error('[sync-feed] failed:', err);
  process.exit(1);
});
