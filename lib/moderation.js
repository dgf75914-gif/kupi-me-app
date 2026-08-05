'use strict';

// Базовый автоматический фильтр контента: проверяет текст объявления на
// явные признаки запрещёнки (оружие, наркотики, поддельные документы,
// интим-услуги, кража данных). Это фильтр по ключевым словам, а не
// полноценная ML-модерация — админы (@nikita352, @D1mple_no_s1mple) могут
// разбанить пользователя в админ-панели, если сработало ложное срабатывание.

const BANNED_PHRASES = [
  // оружие
  'пистолет', 'автомат калашникова', 'калашников', 'ак-47', 'ak-47', 'ak47',
  'глушитель для оружия', 'боеприпасы', 'патроны для оружия', 'граната',
  'взрывчатка', 'firearm', 'handgun', 'assault rifle',
  // наркотики
  'героин', 'кокаин', 'амфетамин', 'метамфетамин', 'мефедрон', 'закладк',
  'героin', 'heroin', 'cocaine', 'methamphetamine', 'mdma',
  // поддельные документы
  'поддельный паспорт', 'купить диплом', 'фальшивые документы',
  'поддельные права', 'fake passport', 'fake id card',
  // интим-услуги
  'интим-услуги', 'интим услуги', 'секс за деньги', 'эскорт услуги',
  // кража данных
  'дамп карт', 'взлом аккаунтов', 'ворованные карты', 'stolen credit card',
  'credit card dump',
];

function normalize(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function checkContent(text) {
  const normalized = normalize(text);
  if (!normalized) return { blocked: false, matched: null };
  for (const phrase of BANNED_PHRASES) {
    const escaped = normalize(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<!\\p{L})${escaped}`, 'iu');
    if (re.test(normalized)) return { blocked: true, matched: phrase };
  }
  return { blocked: false, matched: null };
}

module.exports = { checkContent };
