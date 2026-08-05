'use strict';

// Проверка подлинности Telegram WebApp initData.
// Алгоритм из официальной документации Telegram:
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app

const crypto = require('crypto');

const MAX_AGE_SECONDS = 24 * 60 * 60; // initData старше суток считаем протухшим

function verifyInitData(initData, botToken) {
  if (!initData || typeof initData !== 'string') return { ok: false, reason: 'no initData' };
  if (!botToken) return { ok: false, reason: 'BOT_TOKEN not configured on server' };

  let params;
  try {
    params = new URLSearchParams(initData);
  } catch (e) {
    return { ok: false, reason: 'malformed initData' };
  }

  const hash = params.get('hash');
  if (!hash) return { ok: false, reason: 'missing hash' };
  params.delete('hash');

  const pairs = [];
  for (const [key, value] of params) pairs.push(`${key}=${value}`);
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'signature mismatch' };
  }

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE_SECONDS) {
    return { ok: false, reason: 'initData expired' };
  }

  const userRaw = params.get('user');
  if (!userRaw) return { ok: false, reason: 'no user field' };
  let user;
  try {
    user = JSON.parse(userRaw);
  } catch (e) {
    return { ok: false, reason: 'malformed user field' };
  }
  if (!user || !user.id) return { ok: false, reason: 'no user id' };

  return { ok: true, user, authDate };
}

module.exports = { verifyInitData };
