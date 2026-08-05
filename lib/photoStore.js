'use strict';

// Хранилище фото. По умолчанию — локальный диск (data/uploads/), не
// переживает передеплой на хостингах без постоянного диска.
//
// Если задан STORAGE_CHAT_ID (id приватного Telegram-канала/чата, куда бот
// добавлен админом — см. README) — фото отправляются самому боту через
// Bot API (sendPhoto) и хранятся в Telegram бесплатно и без лимитов.
// Публично отдаются через собственный прокси-эндпоинт сервера (/photo/:id),
// чтобы токен бота не попадал в браузер пользователя.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, '..', 'data', 'uploads');

let botToken = '';
let storageChatId = '';
const resolveCache = new Map(); // fileId -> { url, resolvedAt }
const RESOLVE_TTL_MS = 30 * 60 * 1000;

function init(token, chatId) {
  botToken = token || '';
  storageChatId = chatId || '';
  if (!useTelegram()) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function useTelegram() {
  return !!(botToken && storageChatId);
}

// ---------- Локальный диск (по умолчанию) ----------
function saveLocal(buffer, ext) {
  const filename = `${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
  return { ref: filename, url: `/uploads/${filename}` };
}

function readLocal(filename) {
  return fs.readFileSync(path.join(UPLOAD_DIR, filename));
}

function deleteLocal(filename) {
  fs.unlink(path.join(UPLOAD_DIR, filename), () => {});
}

// ---------- Telegram-хранилище ----------
async function saveTelegram(buffer, ext, mime) {
  const form = new FormData();
  form.append('chat_id', storageChatId);
  form.append('photo', new Blob([buffer], { type: mime }), `photo.${ext}`);
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, { method: 'POST', body: form });
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || 'Telegram upload failed');
  const sizes = data.result.photo || [];
  const largest = sizes[sizes.length - 1];
  if (!largest) throw new Error('Telegram did not return a photo');
  return { ref: largest.file_id, url: `/photo/${largest.file_id}` };
}

async function resolveTelegramUrl(fileId) {
  const cached = resolveCache.get(fileId);
  if (cached && Date.now() - cached.resolvedAt < RESOLVE_TTL_MS) return cached.url;
  const res = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || 'Telegram getFile failed');
  const url = `https://api.telegram.org/file/bot${botToken}/${data.result.file_path}`;
  resolveCache.set(fileId, { url, resolvedAt: Date.now() });
  return url;
}

// ---------- Публичное API ----------
// Сохраняет фото, возвращает { ref, url }. ref — то, что хранится у нас в
// данных (имя файла или Telegram file_id), url — то, что отдаётся клиенту.
async function save(buffer, ext, mime) {
  return useTelegram() ? saveTelegram(buffer, ext, mime) : saveLocal(buffer, ext);
}

// Отдаёт { buffer, contentType } для прокси-эндпоинта /photo/:ref, либо null
// если это чисто локальный режим (тогда используется обычная раздача статики).
async function fetchBuffer(ref) {
  if (!useTelegram()) return null;
  const url = await resolveTelegramUrl(ref);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Telegram file fetch failed');
  const contentType = res.headers.get('content-type') || 'image/jpeg';
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, contentType };
}

function remove(ref) {
  // В Telegram-режиме сообщения с фото намеренно не удаляются — хранение
  // там бесплатное и без лимитов, а track message_id только ради удаления
  // усложнило бы код без реальной пользы.
  if (!useTelegram()) deleteLocal(ref);
}

module.exports = { init, useTelegram, save, fetchBuffer, readLocal, remove, UPLOAD_DIR };
