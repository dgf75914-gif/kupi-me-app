'use strict';

// Приветствие бота на /start + поддержка диплинков на конкретное объявление
// (см. кнопку "Поделиться" в приложении) + публикация объявления прямо из
// сообщения, отправленного/пересланного боту (фото с подписью вида
// "Заголовок / Цена евро / Город"). Работает через long polling — без
// вебхуков, без отдельного порта, можно запускать в том же процессе, что и
// HTTP-сервер (см. server.js), либо отдельным процессом (см. bot.js).

const db = require('./db');
const photoStore = require('./photoStore');
const { checkContent } = require('./moderation');
const { CITIES } = require('./seed');

let running = false;
const MAX_PHOTOS = 6;
const MEDIA_GROUP_FLUSH_MS = 1500;
const mediaGroupBuffers = new Map(); // `${chatId}:${mediaGroupId}` -> { photos, caption, from, chatId, timer }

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

// Разбирает подпись к фото на заголовок / цену / город / описание.
// Цена — первая строка с числом (плюс «€»/«евро»/«eur» либо просто число).
// Город — первая строка, точно совпадающая с одним из городов Черногории.
// Заголовок — первая из оставшихся строк, остальное — описание.
function parseListingCaption(caption) {
  const lines = String(caption || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { title: '', price: null, city: '', desc: '' };

  const priceWithUnitRe = /(\d+(?:[.,]\d+)?)\s*(?:€|евро|eur)/i;
  const barePriceRe = /^\d+(?:[.,]\d+)?$/;
  let priceIdx = -1;
  let price = null;
  lines.forEach((line, i) => {
    if (price !== null) return;
    const m = line.match(priceWithUnitRe) || (barePriceRe.test(line) ? [line, line] : null);
    if (m) { price = Math.round(parseFloat(m[1].replace(',', '.'))); priceIdx = i; }
  });

  let cityIdx = -1;
  let city = '';
  lines.forEach((line, i) => {
    if (city || i === priceIdx) return;
    const found = CITIES.find((c) => c.toLowerCase() === line.toLowerCase());
    if (found) { city = found; cityIdx = i; }
  });

  let titleIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (i !== priceIdx && i !== cityIdx) { titleIdx = i; break; }
  }
  const title = titleIdx !== -1 ? lines[titleIdx] : '';
  const desc = lines.filter((_, i) => i !== priceIdx && i !== cityIdx && i !== titleIdx).join('\n');

  return {
    title: title.slice(0, 120),
    price: (price !== null && price > 0 && price <= 100000000) ? price : null,
    city,
    desc: desc.slice(0, 3000),
  };
}

async function processListingSubmission(botToken, webAppUrl, from, chatId, caption, fileIds) {
  const fromId = String(from.id);

  if (db.isBanned(fromId)) {
    await tg(botToken, 'sendMessage', { chat_id: chatId, text: '🚫 Ваш аккаунт заблокирован за нарушение правил площадки kupi.me.' });
    return;
  }
  if (db.isMuted(fromId)) {
    await tg(botToken, 'sendMessage', { chat_id: chatId, text: '🔇 Администратор временно ограничил вам публикацию объявлений.' });
    return;
  }

  const parsed = parseListingCaption(caption);
  const missing = [];
  if (!parsed.title || parsed.title.length < 3) missing.push('заголовок (первая строка подписи, от 3 символов)');
  if (!parsed.price) missing.push('цену (число + «евро» или «€», например «30 евро»)');
  if (!parsed.city) missing.push('город — ровно как в списке: ' + CITIES.join(', '));

  if (missing.length > 0) {
    await tg(botToken, 'sendMessage', {
      chat_id: chatId,
      text: `Не смог собрать из подписи объявление.\n\nНе хватает: ${missing.join('; ')}.\n\nОткройте приложение и разместите объявление там — так надёжнее.`,
      reply_markup: { inline_keyboard: [[{ text: '🛍️ Открыть kupi.me', web_app: { url: webAppUrl } }]] },
    });
    return;
  }

  const moderation = checkContent(`${parsed.title} ${parsed.desc}`);
  if (moderation.blocked) {
    db.banUser(fromId, `Автоблокировка: запрещённый контент в объявлении из бота ("${parsed.title}")`);
    console.warn(`[bot] Заблокирован пользователь ${fromId} (${from.username || from.first_name}) — совпадение: "${moderation.matched}"`);
    await tg(botToken, 'sendMessage', { chat_id: chatId, text: '🚫 Сообщение содержит запрещённый контент. Ваш аккаунт заблокирован.' });
    return;
  }

  const name = [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || from.username || 'Пользователь';
  db.upsertUser({ id: fromId, name, username: from.username || '' });

  const photos = [];
  try {
    for (const fileId of fileIds.slice(0, MAX_PHOTOS)) {
      const fileInfo = await tg(botToken, 'getFile', { file_id: fileId });
      if (!fileInfo.ok) continue;
      const fileRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${fileInfo.result.file_path}`);
      if (!fileRes.ok) continue;
      const buffer = Buffer.from(await fileRes.arrayBuffer());
      const saved = await photoStore.save(buffer, 'jpg', 'image/jpeg');
      photos.push(saved.url);
    }
  } catch (e) {
    console.error('[bot] Ошибка загрузки фото из сообщения:', e.message);
  }

  if (photos.length === 0) {
    await tg(botToken, 'sendMessage', { chat_id: chatId, text: 'Не получилось сохранить фото. Попробуйте ещё раз или разместите объявление в приложении.' });
    return;
  }

  const listing = db.createListing({ title: parsed.title, desc: parsed.desc, cat: 'other', price: parsed.price, city: parsed.city, photos, sellerId: fromId });

  await tg(botToken, 'sendMessage', {
    chat_id: chatId,
    text: `✅ Объявление опубликовано: «${parsed.title}», ${parsed.price} € — ${parsed.city}.\n\nКатегория поставлена «Разное» — откройте объявление и поправьте, если нужна другая.`,
    reply_markup: { inline_keyboard: [[{ text: '📄 Открыть объявление', web_app: { url: `${webAppUrl}?listing=${encodeURIComponent(listing.id)}` } }]] },
  });
}

async function handlePhotoMessage(botToken, webAppUrl, msg) {
  const sizes = msg.photo || [];
  const largest = sizes[sizes.length - 1];
  if (!largest) return;
  const chatId = msg.chat.id;

  if (msg.media_group_id) {
    const key = `${chatId}:${msg.media_group_id}`;
    let buf = mediaGroupBuffers.get(key);
    if (!buf) {
      buf = { photos: [], caption: '', from: msg.from, chatId, timer: null };
      mediaGroupBuffers.set(key, buf);
    }
    buf.photos.push(largest.file_id);
    if (msg.caption) buf.caption = msg.caption;
    clearTimeout(buf.timer);
    buf.timer = setTimeout(() => {
      mediaGroupBuffers.delete(key);
      processListingSubmission(botToken, webAppUrl, buf.from, buf.chatId, buf.caption, buf.photos)
        .catch((e) => console.error('[bot] Ошибка обработки альбома:', e.message));
    }, MEDIA_GROUP_FLUSH_MS);
    return;
  }

  await processListingSubmission(botToken, webAppUrl, msg.from, chatId, msg.caption || '', [largest.file_id]);
}

async function handleUpdate(botToken, webAppUrl, update) {
  const msg = update.message;
  if (!msg) return;

  if (msg.photo && msg.photo.length > 0) {
    await handlePhotoMessage(botToken, webAppUrl, msg);
    return;
  }

  if (!msg.text) return;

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
      text: 'Добро пожаловать в kupi.me 👋\n\nЭто доска объявлений по всей Черногории: недвижимость, авто, работа, услуги и многое другое — прямо в Telegram.\n\nНажмите кнопку ниже, чтобы открыть приложение.\n\nА ещё можно просто прислать сюда фото с подписью — заголовок, цена и город, каждое с новой строки — и я сам опубликую объявление.',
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
