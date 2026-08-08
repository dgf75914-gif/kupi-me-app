'use strict';

// Хранилище данных. По умолчанию — JSON-файл (data/store.json), удобно для
// локальной разработки, но стирается на хостингах без постоянного диска.
//
// Если заданы UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN (бесплатная
// база Upstash Redis, см. README) — все данные читаются/пишутся туда одним
// ключом через обычный fetch, без новых npm-зависимостей. В памяти процесса
// данные всё равно держатся как обычный объект (state), в Redis они просто
// синхронизируются в фоне — так что скорость работы не меняется.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const TMP_PATH = STORE_PATH + '.tmp';
const REDIS_KEY = 'kupime:store';

const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const useRedis = !!(UPSTASH_URL && UPSTASH_TOKEN);

const EMPTY_STATE = { listings: [], favorites: [], purchases: [], reviews: [], users: {}, bannedUsers: {}, mutedUsers: {}, reports: [], ads: [], categories: [], categoryOverrides: {}, notices: [], listingViews: {}, adminLog: [] };

let state = null;
let saveTimer = null;

async function init() {
  if (useRedis) {
    console.log('[db] Хранилище: Upstash Redis (данные переживают передеплой).');
    try {
      const res = await fetch(`${UPSTASH_URL}/get/${REDIS_KEY}`, { headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` } });
      const data = await res.json();
      state = data && data.result ? JSON.parse(data.result) : clone(EMPTY_STATE);
    } catch (e) {
      console.error('[db] Не удалось прочитать данные из Upstash, начинаю с пустого хранилища:', e.message);
      state = clone(EMPTY_STATE);
    }
  } else {
    console.log('[db] Хранилище: локальный файл data/store.json (не переживает передеплой без постоянного диска).');
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(STORE_PATH)) {
      try {
        state = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      } catch (e) {
        console.error('[db] Не удалось прочитать data/store.json, начинаю с пустого хранилища:', e.message);
        state = clone(EMPTY_STATE);
      }
    } else {
      state = clone(EMPTY_STATE);
    }
  }
  for (const key of Object.keys(EMPTY_STATE)) {
    if (!(key in state)) state[key] = clone(EMPTY_STATE[key]);
  }
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

async function persistNow() {
  const json = JSON.stringify(state);
  if (useRedis) {
    const res = await fetch(`${UPSTASH_URL}/set/${REDIS_KEY}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${UPSTASH_TOKEN}`, 'Content-Type': 'text/plain' },
      body: json,
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
  } else {
    fs.writeFileSync(TMP_PATH, json);
    fs.renameSync(TMP_PATH, STORE_PATH);
  }
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistNow().catch((e) => console.error('[db] Ошибка сохранения данных:', e.message));
  }, 50);
}

function id() {
  return crypto.randomUUID();
}

// ---------- Users ----------
function upsertUser(user) {
  state.users[user.id] = {
    id: user.id,
    name: user.name || 'Пользователь',
    username: user.username || '',
    photoUrl: user.photoUrl || '',
    lastSeenAt: Date.now(),
  };
  scheduleSave();
  return state.users[user.id];
}

function getUser(id) {
  return state.users[id] || null;
}

function listAllUsers() {
  return Object.values(state.users);
}

const ONLINE_WINDOW_MS = 5 * 60 * 1000;

function listOnlineUsers() {
  const cutoff = Date.now() - ONLINE_WINDOW_MS;
  return Object.values(state.users)
    .filter((u) => (u.lastSeenAt || 0) >= cutoff)
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

function countListingsBySeller(sellerId) {
  return state.listings.filter((l) => l.sellerId === sellerId).length;
}

function countListingsBySellerSince(sellerId, sinceMs) {
  return state.listings.filter((l) => l.sellerId === sellerId && l.createdAt >= sinceMs).length;
}

// ---------- Блокировки ----------
function banUser(userId, reason) {
  state.bannedUsers[userId] = { reason: reason || '', bannedAt: Date.now() };
  scheduleSave();
}

function unbanUser(userId) {
  const existed = userId in state.bannedUsers;
  delete state.bannedUsers[userId];
  if (existed) scheduleSave();
  return existed;
}

function isBanned(userId) {
  return !!state.bannedUsers[userId];
}

function listBannedUsers() {
  return Object.entries(state.bannedUsers).map(([userId, info]) => ({ userId, ...info }));
}

// ---------- Мут (запрет публикации объявлений и отзывов без полной блокировки) ----------
function muteUser(userId, reason) {
  state.mutedUsers[userId] = { reason: reason || '', mutedAt: Date.now() };
  scheduleSave();
}

function unmuteUser(userId) {
  const existed = userId in state.mutedUsers;
  delete state.mutedUsers[userId];
  if (existed) scheduleSave();
  return existed;
}

function isMuted(userId) {
  return !!state.mutedUsers[userId];
}

function listMutedUsers() {
  return Object.entries(state.mutedUsers).map(([userId, info]) => ({ userId, ...info }));
}

// ---------- Listings ----------
function listListings() {
  return state.listings;
}

function getListing(listingId) {
  return state.listings.find((l) => l.id === listingId) || null;
}

function createListing(data, createdAt) {
  const listing = {
    id: id(),
    title: data.title,
    cat: data.cat,
    price: data.price,
    city: data.city,
    desc: data.desc || '',
    photos: Array.isArray(data.photos) ? data.photos : [],
    sellerId: data.sellerId,
    views: 0,
    translations: {},
    createdAt: createdAt || Date.now(),
    promoted: false,
    promotedAt: null,
  };
  state.listings.push(listing);
  scheduleSave();
  return listing;
}

function setListingPromoted(listingId, promoted) {
  const listing = getListing(listingId);
  if (!listing) return null;
  listing.promoted = !!promoted;
  listing.promotedAt = promoted ? Date.now() : null;
  scheduleSave();
  return listing;
}

function updateListing(listingId, patch) {
  const listing = getListing(listingId);
  if (!listing) return null;
  listing.title = patch.title;
  listing.cat = patch.cat;
  listing.price = patch.price;
  listing.city = patch.city;
  listing.desc = patch.desc || '';
  listing.photos = Array.isArray(patch.photos) ? patch.photos : [];
  listing.translations = {}; // текст изменился — старый перевод больше не годится
  scheduleSave();
  return listing;
}

// ---------- Кэш автоперевода объявлений ----------
function getCachedTranslation(listingId, lang) {
  const listing = getListing(listingId);
  return (listing && listing.translations && listing.translations[lang]) || null;
}

function setCachedTranslation(listingId, lang, { title, desc }) {
  const listing = getListing(listingId);
  if (!listing) return;
  if (!listing.translations) listing.translations = {};
  listing.translations[lang] = { title, desc };
  scheduleSave();
}

function recordView(listingId, viewerId) {
  const listing = getListing(listingId);
  if (!listing || !viewerId) return;
  const seen = state.listingViews[listingId] || (state.listingViews[listingId] = []);
  if (seen.includes(viewerId)) return;
  seen.push(viewerId);
  listing.views = (listing.views || 0) + 1;
  scheduleSave();
}

function deleteListing(listingId) {
  const idx = state.listings.findIndex((l) => l.id === listingId);
  if (idx === -1) return null;
  const [removed] = state.listings.splice(idx, 1);
  state.favorites = state.favorites.filter((f) => f.listingId !== listingId);
  state.purchases = state.purchases.filter((p) => p.listingId !== listingId);
  state.reports = state.reports.filter((r) => r.listingId !== listingId);
  delete state.listingViews[listingId];
  // Отзывы НЕ удаляем — они формируют репутацию продавца и покупателя (см. getUserRating)
  // и не должны пропадать только из-за того, что конкретное объявление снято.
  scheduleSave();
  return removed;
}

// ---------- Favorites ----------
function isFavorite(userId, listingId) {
  return state.favorites.some((f) => f.userId === userId && f.listingId === listingId);
}

function toggleFavorite(userId, listingId) {
  const idx = state.favorites.findIndex((f) => f.userId === userId && f.listingId === listingId);
  if (idx === -1) {
    state.favorites.push({ userId, listingId });
    scheduleSave();
    return true;
  }
  state.favorites.splice(idx, 1);
  scheduleSave();
  return false;
}

function listFavoriteListingIds(userId) {
  return state.favorites.filter((f) => f.userId === userId).map((f) => f.listingId);
}

// ---------- Purchases (сделки) ----------
function getPurchase(listingId, buyerId) {
  return state.purchases.find((p) => p.listingId === listingId && p.buyerId === buyerId) || null;
}

function listPurchasesForListing(listingId) {
  return state.purchases.filter((p) => p.listingId === listingId);
}

function setBuyerConfirm(listingId, buyerId, buyerName) {
  let p = getPurchase(listingId, buyerId);
  if (!p) {
    p = { listingId, buyerId, buyerName, buyerConfirmed: true, sellerConfirmed: false, confirmedAt: null };
    state.purchases.push(p);
  } else {
    p.buyerConfirmed = true;
    p.buyerName = buyerName;
  }
  scheduleSave();
  return p;
}

function setSellerConfirm(listingId, buyerId) {
  const p = getPurchase(listingId, buyerId);
  if (!p) return null;
  p.sellerConfirmed = true;
  p.confirmedAt = Date.now();
  scheduleSave();
  return p;
}

function listIncomingRequestsForSeller(sellerId) {
  const mine = state.listings.filter((l) => l.sellerId === sellerId).map((l) => l.id);
  return state.purchases
    .filter((p) => mine.includes(p.listingId) && p.buyerConfirmed && !p.sellerConfirmed)
    .map((p) => ({
      listingId: p.listingId,
      listingTitle: (getListing(p.listingId) || {}).title || '',
      buyerId: p.buyerId,
      buyerName: p.buyerName,
    }));
}

// ---------- Reviews ----------
// Отзыв может идти в любую сторону сделки: покупатель -> продавец (как раньше)
// или продавец -> покупатель. targetId — тот, о ком отзыв. Для отзывов,
// созданных до появления покупательских отзывов, targetId ещё нет в данных —
// у них им всегда был продавец, поэтому используем reviewTargetId() как
// единую точку чтения с откатом на старое поле sellerId.
function reviewTargetId(r) {
  return r.targetId || r.sellerId;
}

function hasReviewed(listingId, authorId, targetId) {
  return state.reviews.some((r) => r.listingId === listingId && r.authorId === authorId && reviewTargetId(r) === targetId);
}

function countReviewsByAuthorSince(authorId, sinceMs) {
  return state.reviews.filter((r) => r.authorId === authorId && r.createdAt >= sinceMs).length;
}

function getReview(reviewId) {
  return state.reviews.find((r) => r.id === reviewId) || null;
}

function addReview(data) {
  const review = {
    id: id(),
    listingId: data.listingId,
    targetId: data.targetId,
    authorId: data.authorId,
    author: data.author,
    rating: data.rating,
    text: data.text,
    createdAt: Date.now(),
  };
  state.reviews.push(review);
  scheduleSave();
  return review;
}

function listReviewsForUser(userId) {
  return state.reviews
    .filter((r) => reviewTargetId(r) === userId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

function listAllReviews() {
  return state.reviews.slice().sort((a, b) => b.createdAt - a.createdAt);
}

function deleteReview(reviewId) {
  const idx = state.reviews.findIndex((r) => r.id === reviewId);
  if (idx === -1) return false;
  state.reviews.splice(idx, 1);
  scheduleSave();
  return true;
}

// ---------- Жалобы ----------
function hasReported(listingId, reporterId) {
  return state.reports.some((r) => r.listingId === listingId && r.reporterId === reporterId);
}

function countReportsBySince(reporterId, sinceMs) {
  return state.reports.filter((r) => r.reporterId === reporterId && r.createdAt >= sinceMs).length;
}

function addReport(data) {
  const report = {
    id: id(),
    listingId: data.listingId,
    reporterId: data.reporterId,
    reporterName: data.reporterName,
    reason: data.reason,
    comment: data.comment || '',
    createdAt: Date.now(),
  };
  state.reports.push(report);
  scheduleSave();
  return report;
}

function listAllReports() {
  return state.reports.slice().sort((a, b) => b.createdAt - a.createdAt);
}

function dismissReport(reportId) {
  const idx = state.reports.findIndex((r) => r.id === reportId);
  if (idx === -1) return false;
  state.reports.splice(idx, 1);
  scheduleSave();
  return true;
}

// ---------- Пользовательские категории (добавляются админами) ----------
function listCustomCategories() {
  return state.categories.slice().sort((a, b) => a.createdAt - b.createdAt);
}

function getCustomCategory(catId) {
  return state.categories.find((c) => c.id === catId) || null;
}

function createCustomCategory(data) {
  const cat = { id: data.id, name: data.name, icon: data.icon, createdAt: Date.now(), nameTranslations: {} };
  state.categories.push(cat);
  scheduleSave();
  return cat;
}

function updateCustomCategory(catId, data) {
  const cat = state.categories.find((c) => c.id === catId);
  if (!cat) return null;
  cat.name = data.name;
  cat.icon = data.icon;
  cat.nameTranslations = {};
  scheduleSave();
  return cat;
}

function deleteCustomCategory(catId) {
  const idx = state.categories.findIndex((c) => c.id === catId);
  if (idx === -1) return false;
  state.categories.splice(idx, 1);
  scheduleSave();
  return true;
}

// ---------- Переопределения базовых категорий (название/иконка) ----------
function getCategoryOverride(catId) {
  return state.categoryOverrides[catId] || null;
}

function listCategoryOverrides() {
  return state.categoryOverrides;
}

function setCategoryOverride(catId, data) {
  const override = { name: data.name, icon: data.icon, nameTranslations: {} };
  state.categoryOverrides[catId] = override;
  scheduleSave();
  return override;
}

function deleteCategoryOverride(catId) {
  const existed = catId in state.categoryOverrides;
  delete state.categoryOverrides[catId];
  if (existed) scheduleSave();
  return existed;
}

// ---------- Кэш переводов названий категорий (пользовательских и переопределённых) ----------
function getCategoryNameTranslation(catId, lang) {
  const custom = getCustomCategory(catId);
  if (custom) return (custom.nameTranslations && custom.nameTranslations[lang]) || null;
  const override = state.categoryOverrides[catId];
  if (override) return (override.nameTranslations && override.nameTranslations[lang]) || null;
  return null;
}

function setCategoryNameTranslation(catId, lang, name) {
  const custom = getCustomCategory(catId);
  if (custom) {
    custom.nameTranslations = custom.nameTranslations || {};
    custom.nameTranslations[lang] = name;
    scheduleSave();
    return;
  }
  const override = state.categoryOverrides[catId];
  if (override) {
    override.nameTranslations = override.nameTranslations || {};
    override.nameTranslations[lang] = name;
    scheduleSave();
  }
}

// ---------- Закреплённые объявления администрации ----------
function createNotice(data) {
  const notice = {
    id: id(),
    text: data.text,
    scope: data.scope,
    categoryId: data.categoryId || null,
    createdAt: Date.now(),
    expiresAt: data.expiresAt || null,
    textTranslations: {},
  };
  state.notices.push(notice);
  scheduleSave();
  return notice;
}

function getNoticeTranslation(noticeId, lang) {
  const notice = state.notices.find((n) => n.id === noticeId);
  return (notice && notice.textTranslations && notice.textTranslations[lang]) || null;
}

function setNoticeTranslation(noticeId, lang, text) {
  const notice = state.notices.find((n) => n.id === noticeId);
  if (!notice) return;
  notice.textTranslations = notice.textTranslations || {};
  notice.textTranslations[lang] = text;
  scheduleSave();
}

function listActiveNotices() {
  const now = Date.now();
  const before = state.notices.length;
  state.notices = state.notices.filter((n) => !n.expiresAt || n.expiresAt > now);
  if (state.notices.length !== before) scheduleSave();
  return state.notices.slice().sort((a, b) => b.createdAt - a.createdAt);
}

function deleteNotice(noticeId) {
  const idx = state.notices.findIndex((n) => n.id === noticeId);
  if (idx === -1) return false;
  state.notices.splice(idx, 1);
  scheduleSave();
  return true;
}

// ---------- Реклама ----------
function createAd(data) {
  const ad = { id: id(), imageUrl: data.imageUrl, linkUrl: data.linkUrl, createdAt: Date.now() };
  state.ads.push(ad);
  scheduleSave();
  return ad;
}

function listAds() {
  return state.ads.slice().sort((a, b) => b.createdAt - a.createdAt);
}

function getAd(adId) {
  return state.ads.find((a) => a.id === adId) || null;
}

function deleteAd(adId) {
  const idx = state.ads.findIndex((a) => a.id === adId);
  if (idx === -1) return null;
  const [removed] = state.ads.splice(idx, 1);
  scheduleSave();
  return removed;
}

function getUserRating(userId) {
  const reviews = listReviewsForUser(userId);
  if (reviews.length === 0) return null;
  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  return { avg: Math.round((sum / reviews.length) * 10) / 10, count: reviews.length };
}

// ---------- Журнал действий администраторов ----------
const ADMIN_LOG_LIMIT = 500;

function logAdminAction(data) {
  const entry = {
    id: id(),
    adminId: data.adminId,
    adminName: data.adminName,
    action: data.action,
    targetLabel: data.targetLabel || '',
    createdAt: Date.now(),
  };
  state.adminLog.unshift(entry);
  if (state.adminLog.length > ADMIN_LOG_LIMIT) state.adminLog.length = ADMIN_LOG_LIMIT;
  scheduleSave();
  return entry;
}

function listAdminLog() {
  return state.adminLog;
}

module.exports = {
  init,
  upsertUser,
  getUser,
  listAllUsers,
  listOnlineUsers,
  countListingsBySeller,
  countListingsBySellerSince,
  banUser,
  unbanUser,
  isBanned,
  listBannedUsers,
  muteUser,
  unmuteUser,
  isMuted,
  listMutedUsers,
  listListings,
  getListing,
  createListing,
  updateListing,
  setListingPromoted,
  recordView,
  getCachedTranslation,
  setCachedTranslation,
  deleteListing,
  isFavorite,
  toggleFavorite,
  listFavoriteListingIds,
  getPurchase,
  listPurchasesForListing,
  setBuyerConfirm,
  setSellerConfirm,
  listIncomingRequestsForSeller,
  hasReviewed,
  addReview,
  listReviewsForUser,
  listAllReviews,
  deleteReview,
  getReview,
  countReviewsByAuthorSince,
  hasReported,
  addReport,
  countReportsBySince,
  listAllReports,
  dismissReport,
  createAd,
  listAds,
  getAd,
  deleteAd,
  listCustomCategories,
  getCustomCategory,
  createCustomCategory,
  updateCustomCategory,
  deleteCustomCategory,
  getCategoryOverride,
  listCategoryOverrides,
  setCategoryOverride,
  deleteCategoryOverride,
  getCategoryNameTranslation,
  setCategoryNameTranslation,
  createNotice,
  listActiveNotices,
  deleteNotice,
  getNoticeTranslation,
  setNoticeTranslation,
  getUserRating,
  logAdminAction,
  listAdminLog,
};
