'use strict';

// Необязательный отдельный процесс. По умолчанию приветствие на /start уже
// встроено прямо в server.js (работает в том же процессе, что и сайт —
// удобно для бесплатных хостингов, где нельзя держать второй процесс).
// Этот файл нужен только если вы предпочитаете запускать бота отдельно
// (например, на хостинге, который это поддерживает бесплатно).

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
const { startPolling } = require('./lib/telegramBot');

const BOT_TOKEN = process.env.BOT_TOKEN;
const WEBAPP_URL = process.env.WEBAPP_URL; // например https://kupi-me-app-1.onrender.com

if (!BOT_TOKEN) { console.error('Не задан BOT_TOKEN в .env'); process.exit(1); }
if (!WEBAPP_URL) { console.error('Не задан WEBAPP_URL в .env — укажите адрес, где задеплоено приложение'); process.exit(1); }

(async () => {
  await db.init();
  startPolling(BOT_TOKEN, WEBAPP_URL);
})();
