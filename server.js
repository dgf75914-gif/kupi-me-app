'use strict';

// HTTP-сервер и все API-маршруты. Без внешних зависимостей — только
// встроенные модули Node.js (>=18).

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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
const { verifyInitData } = require('./lib/telegramAuth');
const { CATEGORIES, CITIES, seedIfNeeded } = require('./lib/seed');
const { checkContent } = require('./lib/moderation');
const notify = require('./lib/notify');
const photoStore = require('./lib/photoStore');
const telegramBot = require('./lib/telegramBot');
const { translateText, SUPPORTED: TRANSLATE_LANGS } = require('./lib/translate');

const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const DEV_MODE = process.env.DEV_MODE === 'true';
const SEED_DEMO_DATA = process.env.SEED_DEMO_DATA === 'true';
const STORAGE_CHAT_ID = process.env.STORAGE_CHAT_ID || '';
const WEBAPP_URL = process.env.WEBAPP_URL || '';

if (!BOT_TOKEN && !DEV_MODE) {
  console.error('BOT_TOKEN не задан в .env. Без него сервер не сможет проверять подпись Telegram и откажется запускаться (кроме DEV_MODE=true для локальной разработки).');
  process.exit(1);
}
if (DEV_MODE) {
  console.warn('[server] DEV_MODE=true — проверка подписи Telegram ОТКЛЮЧЕНА. Никогда не используйте это на публичном сервере.');
}

notify.init(BOT_TOKEN);
photoStore.init(BOT_TOKEN, STORAGE_CHAT_ID);
console.log(`[server] Фото: ${photoStore.useTelegram() ? 'через Telegram (STORAGE_CHAT_ID задан)' : 'локальный диск data/uploads/'}.`);

const REPORT_REASONS = ['spam', 'prohibited', 'fraud', 'wrong_category', 'other'];

const DEV_USER = { id: 'dev-user', name: 'Тестовый пользователь', username: 'dev_tester' };

// Юзернеймы (без @, регистр не важен), которым доступна админ-панель.
// Можно переопределить через ADMIN_USERNAMES в .env (через запятую),
// не трогая код — сейчас по умолчанию заданы два аккаунта.
const ADMIN_USERNAMES = new Set(
  (process.env.ADMIN_USERNAMES || 'nikita352,D1mple_no_s1mple')
    .split(',')
    .map((s) => s.trim().replace(/^@/, '').toLowerCase())
    .filter(Boolean)
);

function isAdmin(user) {
  return !!(user && user.username && ADMIN_USERNAMES.has(user.username.toLowerCase()));
}

function logAdmin(admin, action, targetLabel) {
  db.logAdminAction({ adminId: admin.id, adminName: admin.name, action, targetLabel: targetLabel || '' });
}

const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

// Формат наших собственных ссылок на загруженные фото — генерируются только
// сервером (см. /api/uploads), поэтому строго проверяем их при валидации.
// /uploads/<uuid>.ext — локальный диск; /photo/<file_id> — Telegram-хранилище.
const PHOTO_URL_RE = /^\/(uploads\/[a-f0-9-]+\.(jpg|png|webp)|photo\/[A-Za-z0-9_-]{10,150})$/;
const CATEGORY_ID_RE = /^[a-z][a-z0-9-]{1,29}$/;
const MAX_PHOTOS = 6;
const DAILY_LISTING_LIMIT = 7;
const DAILY_REPORT_LIMIT = 20;
const DAILY_REVIEW_LIMIT = 10;
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

function isSafeHttpUrl(str) {
  try {
    const u = new URL(str);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (e) {
    return false;
  }
}

function removePhotos(photos) {
  if (!Array.isArray(photos)) return;
  for (const url of photos) {
    const ref = String(url).split('/').pop();
    if (ref) photoStore.remove(ref);
  }
}

// ---------- Аутентификация ----------
function resolveUser(req) {
  const initData = req.headers['x-telegram-init-data'];
  if (initData) {
    const result = verifyInitData(initData, BOT_TOKEN);
    if (!result.ok) return { error: result.reason };
    const u = result.user;
    const uid = String(u.id);
    if (db.isBanned(uid)) return { banned: true };
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || 'Пользователь';
    const stored = db.upsertUser({ id: uid, name, username: u.username || '', photoUrl: u.photo_url || '' });
    return { user: stored };
  }
  if (DEV_MODE) {
    if (db.isBanned(DEV_USER.id)) return { banned: true };
    const stored = db.upsertUser(DEV_USER);
    return { user: stored };
  }
  return { error: 'no initData' };
}

// ---------- Утилиты ответа ----------
function sendJSON(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}
function sendError(res, status, message) {
  sendJSON(res, status, { error: true, message });
}

function readJSONBody(req, maxBytes) {
  const limit = maxBytes || 1_000_000;
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new Error('invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

// ---------- Автоперевод (кэшируется на объявлении, см. lib/db.js) ----------
async function localize(listing, lang) {
  if (!lang || !TRANSLATE_LANGS.includes(lang)) return { title: listing.title, desc: listing.desc };
  const cached = db.getCachedTranslation(listing.id, lang);
  if (cached) return cached;
  const [title, desc] = await Promise.all([
    translateText(listing.title, lang),
    listing.desc ? translateText(listing.desc, lang) : Promise.resolve(''),
  ]);
  const result = { title, desc };
  db.setCachedTranslation(listing.id, lang, result);
  return result;
}

async function localizeCategoryName(catId, name, lang) {
  if (!lang || !TRANSLATE_LANGS.includes(lang)) return name;
  const cached = db.getCategoryNameTranslation(catId, lang);
  if (cached) return cached;
  const translated = await translateText(name, lang);
  db.setCategoryNameTranslation(catId, lang, translated);
  return translated;
}

async function localizeNoticeText(noticeId, text, lang) {
  if (!lang || !TRANSLATE_LANGS.includes(lang)) return text;
  const cached = db.getNoticeTranslation(noticeId, lang);
  if (cached) return cached;
  const translated = await translateText(text, lang);
  db.setNoticeTranslation(noticeId, lang, translated);
  return translated;
}

// ---------- Сериализация объявлений ----------
async function toCard(listing, viewerId, lang) {
  const { title } = await localize(listing, lang);
  return {
    id: listing.id,
    title,
    cat: listing.cat,
    price: listing.price,
    city: listing.city,
    createdAt: listing.createdAt,
    photo: (listing.photos && listing.photos[0]) || null,
    promoted: !!listing.promoted,
    isMine: !!viewerId && listing.sellerId === viewerId,
    isFavorite: !!viewerId && db.isFavorite(viewerId, listing.id),
  };
}

async function toDetail(listing, viewer, lang) {
  const viewerId = viewer ? viewer.id : null;
  const seller = db.getUser(listing.sellerId) || { id: listing.sellerId, name: 'Продавец', username: '' };
  const isMine = !!viewerId && listing.sellerId === viewerId;
  const rating = db.getUserRating(listing.sellerId);
  const reviews = db.listReviewsForUser(listing.sellerId).map((r) => ({ id: r.id, authorId: r.authorId, author: r.author, rating: r.rating, text: r.text }));
  const { title, desc } = await localize(listing, lang);

  const out = {
    id: listing.id,
    title,
    cat: listing.cat,
    price: listing.price,
    city: listing.city,
    desc,
    photos: listing.photos || [],
    createdAt: listing.createdAt,
    views: listing.views || 0,
    promoted: !!listing.promoted,
    isMine,
    seller: { id: seller.id, name: seller.name, username: seller.username },
    rating,
    reviews,
  };

  if (isMine) {
    out.incomingRequests = db.listPurchasesForListing(listing.id)
      .filter((p) => p.buyerConfirmed)
      .map((p) => ({
        buyerId: p.buyerId,
        buyerName: p.buyerName,
        sellerConfirmed: p.sellerConfirmed,
        canReview: p.sellerConfirmed && !db.hasReviewed(listing.id, listing.sellerId, p.buyerId),
      }));
  } else if (viewerId) {
    const purchase = db.getPurchase(listing.id, viewerId);
    if (purchase) {
      out.purchase = {
        buyerConfirmed: purchase.buyerConfirmed,
        sellerConfirmed: purchase.sellerConfirmed,
        canReview: purchase.buyerConfirmed && purchase.sellerConfirmed && !db.hasReviewed(listing.id, viewerId, listing.sellerId),
      };
    }
  }

  const similarListings = db.listListings()
    .filter((l) => l.cat === listing.cat && l.id !== listing.id)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 4);
  out.similar = await Promise.all(similarListings.map((l) => toCard(l, viewerId, lang)));

  return out;
}

// ---------- Валидация объявления ----------
function allCategoryIds() {
  return new Set([...CATEGORIES, ...db.listCustomCategories().map((c) => c.id)]);
}

function validateListingInput(body) {
  const title = String(body.title || '').trim();
  const desc = String(body.desc || '').trim();
  const city = String(body.city || '').trim();
  const cat = String(body.cat || '').trim();
  const price = Number(body.price);

  if (title.length < 3 || title.length > 120) return { error: 'Заголовок должен быть от 3 до 120 символов' };
  if (desc.length > 3000) return { error: 'Описание слишком длинное' };
  if (!allCategoryIds().has(cat)) return { error: 'Неизвестная категория' };
  if (!CITIES.includes(city)) return { error: 'Неизвестный город' };
  if (!Number.isFinite(price) || price < 0 || price > 100000000) return { error: 'Некорректная цена' };

  let photos = [];
  if (body.photos !== undefined) {
    if (!Array.isArray(body.photos)) return { error: 'Некорректный список фото' };
    if (body.photos.length > MAX_PHOTOS) return { error: `Можно приложить не больше ${MAX_PHOTOS} фото` };
    for (const p of body.photos) {
      if (typeof p !== 'string' || !PHOTO_URL_RE.test(p)) return { error: 'Некорректная ссылка на фото' };
    }
    photos = body.photos;
  }

  return { value: { title, desc, city, cat, price: Math.round(price), photos } };
}

// ---------- Роутинг API ----------
async function handleApi(req, res, pathname, query) {
  const auth = resolveUser(req);
  if (auth.banned) {
    return sendJSON(res, 403, { error: true, banned: true, message: 'Ваш аккаунт заблокирован за нарушение правил площадки.' });
  }

  if (pathname === '/api/listings' && req.method === 'GET') {
    let items = db.listListings();
    if (query.get('city')) items = items.filter((l) => l.city === query.get('city'));
    if (query.get('cat')) items = items.filter((l) => l.cat === query.get('cat'));
    const q = (query.get('q') || '').trim().toLowerCase();
    if (q) items = items.filter((l) => l.title.toLowerCase().includes(q) || l.desc.toLowerCase().includes(q));
    const priceMin = query.get('priceMin') !== null ? Number(query.get('priceMin')) : null;
    const priceMax = query.get('priceMax') !== null ? Number(query.get('priceMax')) : null;
    if (priceMin !== null && Number.isFinite(priceMin)) items = items.filter((l) => l.price >= priceMin);
    if (priceMax !== null && Number.isFinite(priceMax)) items = items.filter((l) => l.price <= priceMax);

    const sort = query.get('sort') || 'default';
    items = items.slice();
    if (sort === 'price_asc') items.sort((a, b) => a.price - b.price);
    else if (sort === 'price_desc') items.sort((a, b) => b.price - a.price);
    else items.sort((a, b) => b.createdAt - a.createdAt); // newest / default
    items.sort((a, b) => (b.promoted === a.promoted) ? 0 : (b.promoted ? 1 : -1)); // продвинутые — наверх, порядок внутри групп сохраняется

    const total = items.length;
    const limit = Math.min(Math.max(parseInt(query.get('limit'), 10) || 20, 1), 50);
    const page = Math.max(parseInt(query.get('page'), 10) || 1, 1);
    const start = (page - 1) * limit;
    const pageItems = items.slice(start, start + limit);

    const viewerId = auth.user ? auth.user.id : null;
    const lang = query.get('lang');
    const cards = await Promise.all(pageItems.map((l) => toCard(l, viewerId, lang)));
    return sendJSON(res, 200, { items: cards, page, hasMore: start + pageItems.length < total, total });
  }

  const listingMatch = pathname.match(/^\/api\/listings\/([^/]+)$/);
  if (listingMatch && req.method === 'GET') {
    const listing = db.getListing(listingMatch[1]);
    if (!listing) return sendError(res, 404, 'Объявление не найдено');
    const viewerId = auth.user ? auth.user.id : null;
    if (listing.sellerId !== viewerId) db.recordView(listing.id, viewerId);
    return sendJSON(res, 200, await toDetail(listing, auth.user || null, query.get('lang')));
  }

  if (pathname === '/api/listings' && req.method === 'POST') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    if (db.isMuted(auth.user.id)) return sendError(res, 403, 'Администратор временно ограничил вам публикацию объявлений');
    if (!isAdmin(auth.user) && db.countListingsBySellerSince(auth.user.id, Date.now() - 86400000) >= DAILY_LISTING_LIMIT) {
      return sendError(res, 429, `Достигнут дневной лимит публикаций (${DAILY_LISTING_LIMIT} в сутки). Попробуйте позже.`);
    }
    const body = await readJSONBody(req);
    const validated = validateListingInput(body);
    if (validated.error) return sendError(res, 400, validated.error);

    const moderation = isAdmin(auth.user) ? { blocked: false } : checkContent(`${validated.value.title} ${validated.value.desc}`);
    if (moderation.blocked) {
      db.banUser(auth.user.id, `Автоблокировка: запрещённый контент в объявлении ("${validated.value.title}")`);
      console.warn(`[moderation] Заблокирован пользователь ${auth.user.id} (${auth.user.username || auth.user.name}) — совпадение: "${moderation.matched}"`);
      return sendJSON(res, 403, { error: true, banned: true, message: 'Объявление содержит запрещённый контент. Ваш аккаунт заблокирован.' });
    }

    const listing = db.createListing({ ...validated.value, sellerId: auth.user.id });
    return sendJSON(res, 201, await toDetail(listing, auth.user));
  }

  if (listingMatch && req.method === 'PATCH') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const existing = db.getListing(listingMatch[1]);
    if (!existing) return sendError(res, 404, 'Объявление не найдено');
    if (existing.sellerId !== auth.user.id) return sendError(res, 403, 'Можно редактировать только свои объявления');

    const body = await readJSONBody(req);
    const validated = validateListingInput(body);
    if (validated.error) return sendError(res, 400, validated.error);

    const moderation = isAdmin(auth.user) ? { blocked: false } : checkContent(`${validated.value.title} ${validated.value.desc}`);
    if (moderation.blocked) {
      db.banUser(auth.user.id, `Автоблокировка: запрещённый контент в объявлении ("${validated.value.title}")`);
      console.warn(`[moderation] Заблокирован пользователь ${auth.user.id} (${auth.user.username || auth.user.name}) — совпадение: "${moderation.matched}"`);
      return sendJSON(res, 403, { error: true, banned: true, message: 'Объявление содержит запрещённый контент. Ваш аккаунт заблокирован.' });
    }

    const removedPhotos = (existing.photos || []).filter((p) => !validated.value.photos.includes(p));
    const updated = db.updateListing(existing.id, validated.value);
    removePhotos(removedPhotos);
    return sendJSON(res, 200, await toDetail(updated, auth.user));
  }

  if (listingMatch && req.method === 'DELETE') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const listing = db.getListing(listingMatch[1]);
    if (!listing) return sendError(res, 404, 'Объявление не найдено');
    if (listing.sellerId !== auth.user.id) return sendError(res, 403, 'Можно удалять только свои объявления');
    const removed = db.deleteListing(listing.id);
    removePhotos(removed && removed.photos);
    return sendJSON(res, 200, { ok: true });
  }

  if (pathname === '/api/uploads' && req.method === 'POST') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    let body;
    try { body = await readJSONBody(req, 8_500_000); }
    catch (e) { return sendError(res, e.message === 'body too large' ? 413 : 400, e.message === 'body too large' ? 'Файл слишком большой' : 'Некорректные данные'); }

    const dataUrl = String(body.image || '');
    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return sendError(res, 400, 'Ожидалось изображение в формате JPEG, PNG или WebP');

    const mime = match[1] === 'jpg' ? 'jpeg' : match[1];
    let buffer;
    try { buffer = Buffer.from(match[2], 'base64'); } catch (e) { return sendError(res, 400, 'Не удалось декодировать изображение'); }
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) return sendError(res, 413, 'Фото слишком большое (максимум 6 МБ)');

    const isJpeg = buffer[0] === 0xFF && buffer[1] === 0xD8;
    const isPng = buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
    const isWebp = buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
    if ((mime === 'jpeg' && !isJpeg) || (mime === 'png' && !isPng) || (mime === 'webp' && !isWebp)) {
      return sendError(res, 400, 'Содержимое файла не соответствует заявленному формату');
    }

    const ext = mime === 'jpeg' ? 'jpg' : mime;
    let saved;
    try { saved = await photoStore.save(buffer, ext, `image/${mime}`); }
    catch (e) { console.error('[server] Не удалось сохранить фото:', e.message); return sendError(res, 500, 'Не удалось сохранить фото'); }

    return sendJSON(res, 201, { url: saved.url });
  }

  const favMatch = pathname.match(/^\/api\/favorites\/([^/]+)\/toggle$/);
  if (favMatch && req.method === 'POST') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const listing = db.getListing(favMatch[1]);
    if (!listing) return sendError(res, 404, 'Объявление не найдено');
    const isFavorite = db.toggleFavorite(auth.user.id, listing.id);
    return sendJSON(res, 200, { isFavorite });
  }

  if (pathname === '/api/favorites' && req.method === 'GET') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const ids = new Set(db.listFavoriteListingIds(auth.user.id));
    const favListings = db.listListings().filter((l) => ids.has(l.id));
    const items = await Promise.all(favListings.map((l) => toCard(l, auth.user.id, query.get('lang'))));
    return sendJSON(res, 200, { items });
  }

  if (pathname === '/api/profile' && req.method === 'GET') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const myListings = db.listListings().filter((l) => l.sellerId === auth.user.id).sort((a, b) => b.createdAt - a.createdAt);
    const favoritesCount = db.listFavoriteListingIds(auth.user.id).length;
    return sendJSON(res, 200, {
      name: auth.user.name,
      username: auth.user.username,
      isAdmin: isAdmin(auth.user),
      listingsCount: myListings.length,
      favoritesCount,
      myListings: myListings.map((l) => ({ id: l.id, title: l.title, price: l.price, city: l.city, cat: l.cat, photo: (l.photos && l.photos[0]) || null })),
      incomingRequests: db.listIncomingRequestsForSeller(auth.user.id),
    });
  }

  if (pathname === '/api/categories' && req.method === 'GET') {
    const lang = query.get('lang');
    const items = await Promise.all(db.listCustomCategories().map(async (c) => ({
      id: c.id, icon: c.icon, name: c.name, nameTranslated: await localizeCategoryName(c.id, c.name, lang),
    })));
    const overridesRaw = db.listCategoryOverrides();
    const overrides = {};
    for (const [catId, ov] of Object.entries(overridesRaw)) {
      overrides[catId] = { icon: ov.icon, name: ov.name, nameTranslated: await localizeCategoryName(catId, ov.name, lang) };
    }
    return sendJSON(res, 200, { items, overrides });
  }

  if (pathname === '/api/notices' && req.method === 'GET') {
    const lang = query.get('lang');
    const items = await Promise.all(db.listActiveNotices().map(async (n) => ({
      id: n.id, text: await localizeNoticeText(n.id, n.text, lang), scope: n.scope, categoryId: n.categoryId,
    })));
    return sendJSON(res, 200, { items });
  }

  if (pathname === '/api/ads' && req.method === 'GET') {
    return sendJSON(res, 200, { items: db.listAds().map((a) => ({ id: a.id, imageUrl: a.imageUrl, linkUrl: a.linkUrl })) });
  }

  if (pathname === '/api/reports' && req.method === 'POST') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    if (!isAdmin(auth.user) && db.countReportsBySince(auth.user.id, Date.now() - 86400000) >= DAILY_REPORT_LIMIT) {
      return sendError(res, 429, `Достигнут дневной лимит жалоб (${DAILY_REPORT_LIMIT} в сутки). Попробуйте позже.`);
    }
    const body = await readJSONBody(req);
    const listingId = String(body.listingId || '');
    const reason = String(body.reason || '');
    const comment = String(body.comment || '').trim().slice(0, 300);
    const listing = db.getListing(listingId);
    if (!listing) return sendError(res, 404, 'Объявление не найдено');
    if (listing.sellerId === auth.user.id) return sendError(res, 400, 'Нельзя пожаловаться на своё объявление');
    if (!REPORT_REASONS.includes(reason)) return sendError(res, 400, 'Некорректная причина жалобы');
    if (db.hasReported(listingId, auth.user.id)) return sendError(res, 409, 'Вы уже отправили жалобу на это объявление');
    db.addReport({ listingId, reporterId: auth.user.id, reporterName: auth.user.name, reason, comment });
    return sendJSON(res, 201, { ok: true });
  }

  // ---------- Админ-панель ----------
  if (pathname.startsWith('/api/admin/')) {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    if (!isAdmin(auth.user)) return sendError(res, 403, 'Доступ только для администраторов');

    if (pathname === '/api/admin/overview' && req.method === 'GET') {
      const listings = db.listListings();
      const allPurchases = listings.flatMap((l) => db.listPurchasesForListing(l.id));
      return sendJSON(res, 200, {
        listingsCount: listings.length,
        usersCount: db.listAllUsers().length,
        reviewsCount: db.listAllReviews().length,
        pendingDealsCount: allPurchases.filter((p) => p.buyerConfirmed && !p.sellerConfirmed).length,
        completedDealsCount: allPurchases.filter((p) => p.buyerConfirmed && p.sellerConfirmed).length,
        reportsCount: db.listAllReports().length,
        onlineCount: db.listOnlineUsers().length,
      });
    }

    if (pathname === '/api/admin/online' && req.method === 'GET') {
      const items = db.listOnlineUsers().map((u) => ({ id: u.id, name: u.name, username: u.username, lastSeenAt: u.lastSeenAt }));
      return sendJSON(res, 200, { items });
    }

    if (pathname === '/api/admin/listings' && req.method === 'GET') {
      const q = (query.get('q') || '').trim().toLowerCase();
      let items = db.listListings().slice().sort((a, b) => b.createdAt - a.createdAt);
      if (q) items = items.filter((l) => l.title.toLowerCase().includes(q) || l.desc.toLowerCase().includes(q));
      return sendJSON(res, 200, {
        items: items.slice(0, 300).map((l) => {
          const seller = db.getUser(l.sellerId);
          return {
            id: l.id, title: l.title, cat: l.cat, price: l.price, city: l.city, createdAt: l.createdAt,
            photo: (l.photos && l.photos[0]) || null,
            sellerId: l.sellerId,
            sellerName: seller ? seller.name : 'Неизвестно',
            sellerUsername: seller ? seller.username : '',
            promoted: !!l.promoted,
          };
        }),
      });
    }

    const promoteMatch = pathname.match(/^\/api\/admin\/listings\/([^/]+)\/promote$/);
    if (promoteMatch && req.method === 'POST') {
      const listing = db.setListingPromoted(promoteMatch[1], true);
      if (!listing) return sendError(res, 404, 'Объявление не найдено');
      logAdmin(auth.user, 'promote', listing.title);
      return sendJSON(res, 200, { ok: true });
    }

    const unpromoteMatch = pathname.match(/^\/api\/admin\/listings\/([^/]+)\/unpromote$/);
    if (unpromoteMatch && req.method === 'POST') {
      const listing = db.setListingPromoted(unpromoteMatch[1], false);
      if (!listing) return sendError(res, 404, 'Объявление не найдено');
      logAdmin(auth.user, 'unpromote', listing.title);
      return sendJSON(res, 200, { ok: true });
    }

    const adminListingMatch = pathname.match(/^\/api\/admin\/listings\/([^/]+)$/);
    if (adminListingMatch && req.method === 'DELETE') {
      const removed = db.deleteListing(adminListingMatch[1]);
      if (!removed) return sendError(res, 404, 'Объявление не найдено');
      removePhotos(removed.photos);
      logAdmin(auth.user, 'delete_listing', removed.title);
      return sendJSON(res, 200, { ok: true });
    }

    if (pathname === '/api/admin/reviews' && req.method === 'GET') {
      return sendJSON(res, 200, {
        items: db.listAllReviews().slice(0, 300).map((r) => {
          const listing = db.getListing(r.listingId);
          return {
            id: r.id, author: r.author, rating: r.rating, text: r.text, createdAt: r.createdAt,
            listingId: r.listingId,
            listingTitle: listing ? listing.title : '(объявление удалено)',
          };
        }),
      });
    }

    const adminReviewMatch = pathname.match(/^\/api\/admin\/reviews\/([^/]+)$/);
    if (adminReviewMatch && req.method === 'DELETE') {
      const review = db.getReview(adminReviewMatch[1]);
      const ok = db.deleteReview(adminReviewMatch[1]);
      if (!ok) return sendError(res, 404, 'Отзыв не найден');
      logAdmin(auth.user, 'delete_review', review ? `${review.author}: «${review.text.slice(0, 60)}»` : '');
      return sendJSON(res, 200, { ok: true });
    }

    if (pathname === '/api/admin/users' && req.method === 'GET') {
      const onlineIds = new Set(db.listOnlineUsers().map((u) => u.id));
      const items = db.listAllUsers()
        .map((u) => ({ id: u.id, name: u.name, username: u.username, listingsCount: db.countListingsBySeller(u.id), banned: db.isBanned(u.id), muted: db.isMuted(u.id), online: onlineIds.has(u.id) }))
        .sort((a, b) => (b.online - a.online) || (b.listingsCount - a.listingsCount))
        .slice(0, 300);
      return sendJSON(res, 200, { items });
    }

    const adminUserDetailMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (adminUserDetailMatch && req.method === 'GET') {
      const u = db.getUser(adminUserDetailMatch[1]);
      if (!u) return sendError(res, 404, 'Пользователь не найден');
      const listings = db.listListings().filter((l) => l.sellerId === u.id).sort((a, b) => b.createdAt - a.createdAt);
      return sendJSON(res, 200, {
        id: u.id, name: u.name, username: u.username, banned: db.isBanned(u.id), muted: db.isMuted(u.id),
        online: db.listOnlineUsers().some((o) => o.id === u.id),
        listings: listings.map((l) => ({ id: l.id, title: l.title, cat: l.cat, price: l.price, city: l.city, createdAt: l.createdAt, photo: (l.photos && l.photos[0]) || null })),
      });
    }

    if (pathname === '/api/admin/banned' && req.method === 'GET') {
      const items = db.listBannedUsers().map((b) => {
        const u = db.getUser(b.userId);
        return { userId: b.userId, reason: b.reason, bannedAt: b.bannedAt, name: u ? u.name : 'Неизвестно', username: u ? u.username : '' };
      }).sort((a, b) => b.bannedAt - a.bannedAt).slice(0, 300);
      return sendJSON(res, 200, { items });
    }

    if (pathname === '/api/admin/log' && req.method === 'GET') {
      return sendJSON(res, 200, { items: db.listAdminLog().slice(0, 200) });
    }

    if (pathname === '/api/admin/muted' && req.method === 'GET') {
      const items = db.listMutedUsers().map((m) => {
        const u = db.getUser(m.userId);
        return { userId: m.userId, reason: m.reason, mutedAt: m.mutedAt, name: u ? u.name : 'Неизвестно', username: u ? u.username : '' };
      }).sort((a, b) => b.mutedAt - a.mutedAt).slice(0, 300);
      return sendJSON(res, 200, { items });
    }

    const banMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/ban$/);
    if (banMatch && req.method === 'POST') {
      const targetId = banMatch[1];
      if (isAdmin({ id: targetId, username: (db.getUser(targetId) || {}).username })) {
        return sendError(res, 400, 'Нельзя заблокировать администратора');
      }
      const body = await readJSONBody(req).catch(() => ({}));
      db.banUser(targetId, String((body && body.reason) || 'Заблокирован администратором').slice(0, 300));
      const targetUser = db.getUser(targetId);
      logAdmin(auth.user, 'ban', targetUser ? targetUser.name : targetId);
      return sendJSON(res, 200, { ok: true });
    }

    const unbanMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/unban$/);
    if (unbanMatch && req.method === 'POST') {
      const targetUser = db.getUser(unbanMatch[1]);
      const ok = db.unbanUser(unbanMatch[1]);
      if (!ok) return sendError(res, 404, 'Пользователь не в блокировке');
      logAdmin(auth.user, 'unban', targetUser ? targetUser.name : unbanMatch[1]);
      return sendJSON(res, 200, { ok: true });
    }

    const muteMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/mute$/);
    if (muteMatch && req.method === 'POST') {
      const targetId = muteMatch[1];
      const body = await readJSONBody(req).catch(() => ({}));
      db.muteUser(targetId, String((body && body.reason) || 'Ограничен администратором').slice(0, 300));
      const targetUser = db.getUser(targetId);
      logAdmin(auth.user, 'mute', targetUser ? targetUser.name : targetId);
      return sendJSON(res, 200, { ok: true });
    }

    const unmuteMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/unmute$/);
    if (unmuteMatch && req.method === 'POST') {
      const targetUser = db.getUser(unmuteMatch[1]);
      const ok = db.unmuteUser(unmuteMatch[1]);
      if (!ok) return sendError(res, 404, 'Пользователь не ограничен');
      logAdmin(auth.user, 'unmute', targetUser ? targetUser.name : unmuteMatch[1]);
      return sendJSON(res, 200, { ok: true });
    }

    if (pathname === '/api/admin/categories' && req.method === 'POST') {
      const body = await readJSONBody(req);
      const id = String(body.id || '').trim().toLowerCase();
      const name = String(body.name || '').trim();
      const icon = String(body.icon || '').trim();
      if (!CATEGORY_ID_RE.test(id)) return sendError(res, 400, 'Идентификатор категории: строчные латинские буквы, цифры, дефис, 2-30 символов');
      if (CATEGORIES.includes(id) || db.getCustomCategory(id)) return sendError(res, 409, 'Такая категория уже существует');
      if (name.length < 2 || name.length > 40) return sendError(res, 400, 'Название категории должно быть от 2 до 40 символов');
      if (!icon || icon.length > 8) return sendError(res, 400, 'Укажите один эмодзи-значок для категории');
      const cat = db.createCustomCategory({ id, name, icon });
      return sendJSON(res, 201, cat);
    }

    const catMatch = pathname.match(/^\/api\/admin\/categories\/([^/]+)$/);
    if (catMatch && req.method === 'PATCH') {
      const catId = catMatch[1];
      const body = await readJSONBody(req);
      const name = String(body.name || '').trim();
      const icon = String(body.icon || '').trim();
      if (name.length < 2 || name.length > 40) return sendError(res, 400, 'Название категории должно быть от 2 до 40 символов');
      if (!icon || icon.length > 8) return sendError(res, 400, 'Укажите один эмодзи-значок для категории');
      if (db.getCustomCategory(catId)) {
        const cat = db.updateCustomCategory(catId, { name, icon });
        return sendJSON(res, 200, cat);
      }
      if (CATEGORIES.includes(catId)) {
        const override = db.setCategoryOverride(catId, { name, icon });
        return sendJSON(res, 200, { id: catId, ...override });
      }
      return sendError(res, 404, 'Категория не найдена');
    }

    if (catMatch && req.method === 'DELETE') {
      const catId = catMatch[1];
      if (db.getCustomCategory(catId)) {
        db.deleteCustomCategory(catId);
        return sendJSON(res, 200, { ok: true });
      }
      if (CATEGORIES.includes(catId)) {
        const ok = db.deleteCategoryOverride(catId);
        if (!ok) return sendError(res, 404, 'У этой категории нет изменений для сброса');
        return sendJSON(res, 200, { ok: true });
      }
      return sendError(res, 404, 'Категория не найдена');
    }

    if (pathname === '/api/admin/notices' && req.method === 'GET') {
      return sendJSON(res, 200, { items: db.listActiveNotices() });
    }

    if (pathname === '/api/admin/notices' && req.method === 'POST') {
      const body = await readJSONBody(req);
      const text = String(body.text || '').trim();
      const scope = String(body.scope || '');
      const categoryId = String(body.categoryId || '').trim().toLowerCase();
      const days = Number(body.days) || 0;
      if (!text || text.length > 300) return sendError(res, 400, 'Текст объявления обязателен и не должен превышать 300 символов');
      if (!['feed', 'category', 'both'].includes(scope)) return sendError(res, 400, 'Некорректная область показа');
      if (scope !== 'feed') {
        if (!CATEGORIES.includes(categoryId) && !db.getCustomCategory(categoryId)) return sendError(res, 400, 'Укажите существующую категорию');
      }
      if (days < 0 || days > 365) return sendError(res, 400, 'Срок должен быть от 0 (бессрочно) до 365 дней');
      const expiresAt = days > 0 ? Date.now() + days * 86400000 : null;
      const notice = db.createNotice({ text, scope, categoryId: scope !== 'feed' ? categoryId : null, expiresAt });
      return sendJSON(res, 201, notice);
    }

    const noticeMatch = pathname.match(/^\/api\/admin\/notices\/([^/]+)$/);
    if (noticeMatch && req.method === 'DELETE') {
      const ok = db.deleteNotice(noticeMatch[1]);
      if (!ok) return sendError(res, 404, 'Объявление не найдено');
      return sendJSON(res, 200, { ok: true });
    }

    if (pathname === '/api/admin/ads' && req.method === 'GET') {
      return sendJSON(res, 200, { items: db.listAds() });
    }

    if (pathname === '/api/admin/ads' && req.method === 'POST') {
      const body = await readJSONBody(req);
      const imageUrl = String(body.imageUrl || '');
      const linkUrl = String(body.linkUrl || '').trim();
      if (!PHOTO_URL_RE.test(imageUrl)) return sendError(res, 400, 'Сначала загрузите фото для баннера');
      if (!isSafeHttpUrl(linkUrl)) return sendError(res, 400, 'Ссылка должна начинаться с http:// или https://');
      const ad = db.createAd({ imageUrl, linkUrl });
      return sendJSON(res, 201, ad);
    }

    const adMatch = pathname.match(/^\/api\/admin\/ads\/([^/]+)$/);
    if (adMatch && req.method === 'DELETE') {
      const removed = db.deleteAd(adMatch[1]);
      if (!removed) return sendError(res, 404, 'Баннер не найден');
      removePhotos([removed.imageUrl]);
      return sendJSON(res, 200, { ok: true });
    }

    if (pathname === '/api/admin/reports' && req.method === 'GET') {
      const items = db.listAllReports().slice(0, 300).map((r) => {
        const listing = db.getListing(r.listingId);
        return {
          id: r.id, listingId: r.listingId,
          listingTitle: listing ? listing.title : '(объявление удалено)',
          listingExists: !!listing,
          reporterName: r.reporterName, reason: r.reason, comment: r.comment, createdAt: r.createdAt,
        };
      });
      return sendJSON(res, 200, { items });
    }

    const dismissReportMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)$/);
    if (dismissReportMatch && req.method === 'DELETE') {
      const ok = db.dismissReport(dismissReportMatch[1]);
      if (!ok) return sendError(res, 404, 'Жалоба не найдена');
      return sendJSON(res, 200, { ok: true });
    }

    return sendError(res, 404, 'Не найдено');
  }

  const buyerConfirmMatch = pathname.match(/^\/api\/purchases\/([^/]+)\/buyer-confirm$/);
  if (buyerConfirmMatch && req.method === 'POST') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const listing = db.getListing(buyerConfirmMatch[1]);
    if (!listing) return sendError(res, 404, 'Объявление не найдено');
    if (listing.sellerId === auth.user.id) return sendError(res, 400, 'Нельзя отметить покупку собственного объявления');
    const purchase = db.setBuyerConfirm(listing.id, auth.user.id, auth.user.name);
    notify.notify(listing.sellerId, `🛒 ${auth.user.name} отметил(а) покупку «${listing.title}».\nПодтвердите сделку в приложении, чтобы покупатель мог оставить отзыв.`);
    return sendJSON(res, 200, { buyerConfirmed: purchase.buyerConfirmed, sellerConfirmed: purchase.sellerConfirmed });
  }

  const sellerConfirmMatch = pathname.match(/^\/api\/purchases\/([^/]+)\/seller-confirm$/);
  if (sellerConfirmMatch && req.method === 'POST') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const listing = db.getListing(sellerConfirmMatch[1]);
    if (!listing) return sendError(res, 404, 'Объявление не найдено');
    if (listing.sellerId !== auth.user.id) return sendError(res, 403, 'Подтвердить сделку может только владелец объявления');
    const body = await readJSONBody(req);
    const buyerId = String(body.buyerId || '');
    if (!buyerId) return sendError(res, 400, 'Не указан покупатель');
    const purchase = db.getPurchase(listing.id, buyerId);
    if (!purchase || !purchase.buyerConfirmed) return sendError(res, 400, 'Покупатель ещё не отметил покупку');
    db.setSellerConfirm(listing.id, buyerId);
    notify.notify(buyerId, `✅ Продавец подтвердил сделку по «${listing.title}».\nТеперь вы можете оставить отзыв о продавце в приложении.`);
    return sendJSON(res, 200, { ok: true });
  }

  if (pathname === '/api/reviews' && req.method === 'POST') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    if (db.isMuted(auth.user.id)) return sendError(res, 403, 'Администратор временно ограничил вам публикацию отзывов');
    if (!isAdmin(auth.user) && db.countReviewsByAuthorSince(auth.user.id, Date.now() - 86400000) >= DAILY_REVIEW_LIMIT) {
      return sendError(res, 429, `Достигнут дневной лимит отзывов (${DAILY_REVIEW_LIMIT} в сутки). Попробуйте позже.`);
    }
    const body = await readJSONBody(req);
    const listingId = String(body.listingId || '');
    const rating = Number(body.rating);
    const text = String(body.text || '').trim();
    const listing = db.getListing(listingId);
    if (!listing) return sendError(res, 404, 'Объявление не найдено');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return sendError(res, 400, 'Оценка должна быть от 1 до 5');
    if (!text || text.length > 1000) return sendError(res, 400, 'Комментарий обязателен и не должен превышать 1000 символов');

    const isSeller = listing.sellerId === auth.user.id;
    let targetId, purchase;
    if (isSeller) {
      const buyerId = String(body.buyerId || '');
      if (!buyerId) return sendError(res, 400, 'Не указан покупатель');
      purchase = db.getPurchase(listingId, buyerId);
      targetId = buyerId;
    } else {
      purchase = db.getPurchase(listingId, auth.user.id);
      targetId = listing.sellerId;
    }
    if (targetId === auth.user.id) return sendError(res, 400, 'Нельзя оставить отзыв самому себе');
    if (!purchase || !purchase.buyerConfirmed || !purchase.sellerConfirmed) {
      return sendError(res, 403, 'Отзыв можно оставить только после подтверждения сделки обеими сторонами');
    }
    if (db.hasReviewed(listingId, auth.user.id, targetId)) return sendError(res, 409, 'Вы уже оставили отзыв по этой сделке');
    const review = db.addReview({ listingId, targetId, authorId: auth.user.id, author: auth.user.name, rating, text });
    const stars = '⭐'.repeat(rating);
    const aboutBuyer = isSeller ? ' о вас как о покупателе' : '';
    notify.notify(targetId, `${stars} Новый отзыв от ${auth.user.name} (${rating}/5)${aboutBuyer} по «${listing.title}»:\n«${text.slice(0, 200)}»`);
    return sendJSON(res, 201, { id: review.id });
  }

  const ownReviewMatch = pathname.match(/^\/api\/reviews\/([^/]+)$/);
  if (ownReviewMatch && req.method === 'DELETE') {
    if (!auth.user) return sendError(res, 401, 'Требуется вход через Telegram');
    const review = db.getReview(ownReviewMatch[1]);
    if (!review) return sendError(res, 404, 'Отзыв не найден');
    if (review.authorId !== auth.user.id) return sendError(res, 403, 'Можно удалить только свой отзыв');
    db.deleteReview(review.id);
    return sendJSON(res, 200, { ok: true });
  }

  return sendError(res, 404, 'Не найдено');
}

// ---------- Загруженные фото ----------
function serveUpload(req, res, pathname) {
  if (req.method !== 'GET') return sendError(res, 405, 'Method not allowed');
  const filename = pathname.slice('/uploads/'.length);
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) return sendError(res, 404, 'Not found');
  fs.readFile(path.join(photoStore.UPLOAD_DIR, filename), (err, data) => {
    if (err) return sendError(res, 404, 'Not found');
    const ext = path.extname(filename);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.end(data);
  });
}

// Прокси на Telegram-хранилище фото — токен бота никогда не попадает в браузер.
async function servePhoto(req, res, pathname) {
  if (req.method !== 'GET') return sendError(res, 405, 'Method not allowed');
  const fileId = pathname.slice('/photo/'.length);
  if (!/^[A-Za-z0-9_-]{10,150}$/.test(fileId)) return sendError(res, 404, 'Not found');
  try {
    const file = await photoStore.fetchBuffer(fileId);
    if (!file) return sendError(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': file.contentType, 'Cache-Control': 'public, max-age=3600' });
    res.end(file.buffer);
  } catch (e) {
    sendError(res, 404, 'Not found');
  }
}

// ---------- Превью для ссылок на объявления (Open Graph / Twitter Card) ----------
function escapeHtmlAttr(str) {
  return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function setMetaTag(html, id, attr, value) {
  const re = new RegExp(`(id="${id}"[^>]*\\s${attr}=")[^"]*(")`);
  return html.replace(re, `$1${escapeHtmlAttr(value)}$2`);
}

function serveIndexWithListingMeta(req, res, listingId) {
  const filePath = path.join(PUBLIC_DIR, 'index.html');
  fs.readFile(filePath, 'utf8', (err, html) => {
    if (err) return sendError(res, 404, 'Not found');
    const listing = db.getListing(listingId);
    if (listing) {
      const title = `${listing.title} — kupi.me`;
      const description = `${listing.price} € · ${listing.city}${listing.desc ? ' — ' + listing.desc : ''}`.slice(0, 200);
      const photoPath = (listing.photos && listing.photos[0]) || '';
      html = html.replace(/<title id="pageTitle">[^<]*<\/title>/, `<title id="pageTitle">${escapeHtmlAttr(title)}</title>`);
      html = setMetaTag(html, 'metaDescription', 'content', description);
      html = setMetaTag(html, 'ogType', 'content', 'product');
      html = setMetaTag(html, 'ogTitle', 'content', title);
      html = setMetaTag(html, 'ogDescription', 'content', description);
      if (photoPath) {
        html = setMetaTag(html, 'ogImage', 'content', `${WEBAPP_URL}${photoPath}`);
        html = setMetaTag(html, 'twitterCard', 'content', 'summary_large_image');
      }
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
}

// ---------- Статика ----------
function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safeRel);
  if (!filePath.startsWith(PUBLIC_DIR)) return sendError(res, 403, 'Forbidden');

  fs.readFile(filePath, (err, data) => {
    if (err) return sendError(res, 404, 'Not found');
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

// ---------- HTTP-сервер ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname, url.searchParams).catch((e) => {
      console.error('[server] Ошибка обработки запроса:', e);
      sendError(res, e.message === 'body too large' ? 413 : 400, e.message || 'Ошибка запроса');
    });
    return;
  }

  if (pathname.startsWith('/uploads/')) return serveUpload(req, res, pathname);
  if (pathname.startsWith('/photo/')) {
    return servePhoto(req, res, pathname).catch((e) => { console.error('[server] Ошибка отдачи фото:', e); sendError(res, 500, 'Ошибка'); });
  }

  if (req.method !== 'GET') return sendError(res, 405, 'Method not allowed');
  if (pathname === '/' && url.searchParams.get('listing')) {
    return serveIndexWithListingMeta(req, res, url.searchParams.get('listing'));
  }
  serveStatic(req, res, pathname);
});

(async () => {
  await db.init();
  if (SEED_DEMO_DATA) seedIfNeeded(db);
  telegramBot.startPolling(BOT_TOKEN, WEBAPP_URL);
  server.listen(PORT, () => {
    console.log(`[server] kupi.me запущен на порту ${PORT} (DEV_MODE=${DEV_MODE}, SEED_DEMO_DATA=${SEED_DEMO_DATA})`);
  });
})();
