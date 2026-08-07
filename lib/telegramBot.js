'use strict';

// Приветствие бота на /start + поддержка диплинков на конкретное объявление
// (см. кнопку "Поделиться" в приложении). Работает через long polling —
// без вебхуков, без отдельного порта, можно запускать в том же процессе,
// что и HTTP-сервер (см. server.js), либо отдельным процессом (см. bot.js).

const db = require('./db');

let running = false;

async function tg(botToken, method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) console.error(`[bot] Ошибка ${method}:`, data.description);
  return data;
}

async function handleUpdate(botToken, webAppUrl, update) {
  const msg = update.message;
  if (!msg || !msg.text) return;

  if (msg.text.startsWith('/start')) {
    if (db.isBanned(String(msg.from.id))) {
      await tg(botToken, 'sendMessage', {
        chat_id: msg.chat.id,
        text: '🚫 Ваш аккаунт заблокирован за нарушение правил площадки kupi.me. Если считаете это ошибкой — напишите администратору.',
      });
      return;
    }

    const payload = msg.text.split(' ')[1] || '';
    let url = webAppUrl;
    if (payload.startsWith('listing_')) {
      const listingId = payload.slice('listing_'.length);
      if (/^[a-zA-Z0-9-]+$/.test(listingId)) url = `${webAppUrl}?listing=${encodeURIComponent(listingId)}`;
    }

    await tg(botToken, 'sendMessage', {
      chat_id: msg.chat.id,
      text: 'Добро пожаловать в kupi.me 👋\n\nЭто доска объявлений по всей Черногории: недвижимость, авто, работа, услуги и многое другое — прямо в Telegram.\n\nНажмите кнопку ниже, чтобы открыть приложение.',
      reply_markup: {
        inline_keyboard: [[{ text: '🛍️ Открыть kupi.me', web_app: { url } }]],
      },
    });
  }
}

// Запускает long polling в фоне (не блокирует вызывающий код — не await'ится).
function startPolling(botToken, webAppUrl) {
  if (running) return;
  if (!botToken || !webAppUrl) {
    console.warn('[bot] BOT_TOKEN или WEBAPP_URL не заданы — приветствие на /start отключено (Menu Button при этом продолжает работать).');
    return;
  }
  running = true;
  let offset = 0;
  (async () => {
    console.log('[bot] Long polling запущен, ждём /start...');
    while (true) {
      try {
        const data = await tg(botToken, 'getUpdates', { offset, timeout: 25 });
        if (data.ok) {
          for (const update of data.result) {
            offset = update.update_id + 1;
            await handleUpdate(botToken, webAppUrl, update);
          }
        }
      } catch (e) {
        console.error('[bot] Ошибка опроса:', e.message);
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  })();
}

module.exports = { startPolling };
