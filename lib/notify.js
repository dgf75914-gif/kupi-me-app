'use strict';

// Отправка уведомлений пользователям через Telegram Bot API (sendMessage).
// Работает "по-лучшему-старанию": ошибки (пользователь не запускал бота,
// DEV_MODE-заглушка с нечисловым id и т.п.) просто логируются и не влияют
// на основной запрос.

let botToken = '';

function init(token) {
  botToken = token || '';
}

async function notify(userId, text) {
  if (!botToken) return;
  if (!/^\d+$/.test(String(userId))) return; // не настоящий Telegram id (например, dev-user)
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: userId, text, parse_mode: undefined }),
    });
    const data = await res.json();
    if (!data.ok) console.warn(`[notify] Не удалось отправить сообщение ${userId}:`, data.description);
  } catch (e) {
    console.warn(`[notify] Ошибка отправки сообщения ${userId}:`, e.message);
  }
}

module.exports = { init, notify };
