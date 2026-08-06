'use strict';

// Автоперевод текста объявлений (заголовок/описание) под язык, выбранный
// пользователем в настройках. Бесплатный API MyMemory — без ключей и без
// карты (до 50 000 слов/день при указании email). Результат кэшируется в
// самом объявлении (см. lib/db.js), поэтому реальный запрос к API уходит
// только один раз на пару (объявление, язык), дальше отдаётся из кэша.

const CONTACT_EMAIL = process.env.ADMIN_EMAIL || '';

// Наши языки интерфейса -> коды MyMemory. Черногорский (me) переводим через
// сербский — языки практически идентичны, а как отдельный целевой язык
// большинство бесплатных переводчиков "черногорский" не знают.
const LANG_MAP = { en: 'en', me: 'sr' };

async function translateText(text, targetLang) {
  const mmLang = LANG_MAP[targetLang];
  if (!mmLang || !text) return text;
  const params = new URLSearchParams({ q: text, langpair: `ru|${mmLang}` });
  if (CONTACT_EMAIL) params.set('de', CONTACT_EMAIL);
  try {
    const res = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`);
    const data = await res.json();
    const translated = data && data.responseData && data.responseData.translatedText;
    if (!translated || data.responseStatus >= 400) return text;
    return translated;
  } catch (e) {
    console.warn('[translate] Ошибка перевода:', e.message);
    return text;
  }
}

module.exports = { translateText, SUPPORTED: Object.keys(LANG_MAP) };
