'use strict';

// Необязательный файл. Самый простой способ подключить Mini App к боту —
// вообще без кода: задать постоянную Menu Button через @BotFather (см. README).
// Этот скрипт нужен только если вы хотите, чтобы на команду /start бот
// отвечал приветственным сообщением с кнопкой запуска приложения.
// Никаких библиотек — только встроенный fetch (Node.js 18+) и long polling.

const fs = require('fs');
const path = require('path');

(function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!(key in process.env)) process.env[key] = value;
  }
})();

const db = require('./lib/db');

const BOT_TOKEN = process.env.BOT_TOKEN;
const WEBAPP_URL = process.env.WEBAPP_URL; // например https://kupi-me.up.railway.app

if (!BOT_TOKEN) { console.error('Не задан BOT_TOKEN в .env'); process.exit(1); }
if (!WEBAPP_URL) { console.error('Не задан WEBAPP_URL в .env — укажите адрес, где задеплоено приложение'); process.exit(1); }

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function tg(method, payload) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) console.error(`[bot] Ошибка ${method}:`, data.description);
  return data;
}

async function handleUpdate(update) {
  const msg = update.message;
  if (!msg || !msg.text) return;

  if (msg.text.startsWith('/start')) {
    if (db.isBanned(String(msg.from.id))) {
      await tg('sendMessage', {
        chat_id: msg.chat.id,
        text: '🚫 Ваш аккаунт заблокирован за нарушение правил площадки kupi.me. Если считаете это ошибкой — напишите администратору.',
      });
      return;
    }

    // Поддержка диплинков вида https://t.me/<бот>?start=listing_<id> — открывают
    // конкретное объявление (используется кнопкой "Поделиться" в приложении).
    const payload = msg.text.split(' ')[1] || '';
    let webAppUrl = WEBAPP_URL;
    if (payload.startsWith('listing_')) {
      const listingId = payload.slice('listing_'.length);
      if (/^[a-zA-Z0-9-]+$/.test(listingId)) webAppUrl = `${WEBAPP_URL}?listing=${encodeURIComponent(listingId)}`;
    }

    await tg('sendMessage', {
      chat_id: msg.chat.id,
      text: 'Добро пожаловать в kupi.me 👋\n\nЭто доска объявлений по всей Черногории: недвижимость, авто, работа, услуги и многое другое — прямо в Telegram.\n\nНажмите кнопку ниже, чтобы открыть приложение.',
      reply_markup: {
        inline_keyboard: [[{ text: '🛍️ Открыть kupi.me', web_app: { url: webAppUrl } }]],
      },
    });
  }
}

let offset = 0;
async function pollLoop() {
  while (true) {
    try {
      const data = await tg('getUpdates', { offset, timeout: 25 });
      if (data.ok) {
        for (const update of data.result) {
          offset = update.update_id + 1;
          await handleUpdate(update);
        }
      }
    } catch (e) {
      console.error('[bot] Ошибка опроса:', e.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

(async () => {
  await db.init();
  console.log('[bot] Запущен, ждём /start...');
  pollLoop();
})();
