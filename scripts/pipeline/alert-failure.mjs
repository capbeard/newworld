import { fetchWithTimeout } from './lib.mjs';

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    console.log('[alert-failure] Skip Telegram failure alert: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured');
    return;
  }

  const runUrl = process.env.RUN_URL?.trim();
  const nowStr = new Date().toISOString();
  const lines = [
    'Polaris 数据管线执行告警',
    `时间：${nowStr}`,
    '状态：定时同步任务异常失败，请排查 GitHub Actions 日志。',
    ...(runUrl ? [`任务详情：${runUrl}`] : [])
  ];

  const res = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: lines.join('\n'),
      disable_web_page_preview: true
    })
  });

  if (!res.ok) {
    console.error(`[alert-failure] Telegram Bot API returned HTTP ${res.status}`);
    return;
  }
  console.log(`[alert-failure] Sent failure alert to ${chatId}`);
}

main().catch((err) => {
  console.error('[alert-failure] error:', err);
});
