'use strict';

// Справочные данные (категории/города) — сервер валидирует по ним входящие
// объявления, значения совпадают со списками в public/app.js.
// Плюс необязательные демо-объявления для локального теста (SEED_DEMO_DATA=true).

const CATEGORIES = ['realty', 'auto', 'job', 'service', 'electro', 'home', 'clothes', 'other'];

const CITIES = [
  'Подгорица', 'Никшич', 'Херцег-Нови', 'Бар', 'Бело-Поле', 'Беране', 'Будва',
  'Цетинье', 'Даниловград', 'Колашин', 'Котор', 'Мойковац', 'Плав', 'Плевля',
  'Плужине', 'Рожае', 'Шавник', 'Тиват', 'Улцинь', 'Жабляк', 'Андриевица',
  'Петньица', 'Гусинье', 'Тузи', 'Зета',
];

const DEMO_USERS = [
  { id: 'demo-1', name: 'Марко Йованович', username: 'marko_demo' },
  { id: 'demo-2', name: 'Ана Петрович', username: 'ana_demo' },
  { id: 'demo-3', name: 'Иван Радович', username: 'ivan_demo' },
];

const DAY = 86400000;

const DEMO_LISTINGS = [
  { title: 'Квартира с видом на море, 55м²', cat: 'realty', price: 650, city: 'Будва', desc: 'Сдаётся длительно, 1 спальня, мебель и техника есть, парковка во дворе.', sellerId: 'demo-1', createdAt: Date.now() - 1 * DAY },
  { title: 'Renault Clio 2016, дизель', cat: 'auto', price: 6900, city: 'Подгорица', desc: 'Один хозяин, вовремя проходил ТО, зимняя резина в комплекте.', sellerId: 'demo-2', createdAt: Date.now() - 2 * DAY },
  { title: 'Требуется официант в кафе', cat: 'job', price: 700, city: 'Котор', desc: 'Смены по графику, знание английского приветствуется, чаевые отдельно.', sellerId: 'demo-3', createdAt: Date.now() - 3 * DAY },
  { title: 'Услуги электрика, выезд по городу', cat: 'service', price: 25, city: 'Тиват', desc: 'Проводка, розетки, автоматы. Стаж 10 лет, гарантия на работу.', sellerId: 'demo-1', createdAt: Date.now() - 4 * DAY },
  { title: 'iPhone 13, 128GB', cat: 'electro', price: 430, city: 'Херцег-Нови', desc: 'Батарея 89%, комплект полный, царапин нет.', sellerId: 'demo-2', createdAt: Date.now() - 5 * DAY },
  { title: 'Диван угловой, б/у', cat: 'home', price: 180, city: 'Никшич', desc: 'Съезжаем, состояние хорошее, самовывоз.', sellerId: 'demo-3', createdAt: Date.now() - 6 * DAY },
];

function seedIfNeeded(db) {
  if (db.listListings().length > 0) return;
  for (const user of DEMO_USERS) db.upsertUser(user);
  for (const item of DEMO_LISTINGS) db.createListing(item, item.createdAt);
  console.log(`[seed] Загружено демо-объявлений: ${DEMO_LISTINGS.length}`);
}

module.exports = { CATEGORIES, CITIES, seedIfNeeded };
