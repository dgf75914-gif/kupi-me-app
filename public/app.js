(function () {
  "use strict";

  window.addEventListener('error', function (e) {
    try { showToast('Error: ' + (e.message || 'something went wrong')); } catch (_) {}
  });

  // ---------- Telegram WebApp bootstrap ----------
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) { try { tg.ready(); tg.expand(); } catch (e) {} }
  function haptic(style) {
    if (tg && tg.HapticFeedback) { try { tg.HapticFeedback.impactOccurred(style || 'light'); } catch (e) {} }
  }
  const isInsideTelegram = !!(tg && tg.initData);
  const MY_USER_ID = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && String(tg.initDataUnsafe.user.id)) || null;

  // ---------- API ----------
  async function api(method, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (tg && tg.initData) headers['X-Telegram-Init-Data'] = tg.initData;
    let res;
    try {
      res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch (e) {
      throw new Error(t('toastNoServerConn'));
    }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (data && data.banned) { try { showBannedOverlay(data.message); } catch (_) {} }
    if (!res.ok) {
      const rawMsg = (data && data.message) || (data && data.error) || ('Request error (' + res.status + ')');
      const err = new Error(translateServerMessage(rawMsg));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // ---------- Static reference data ----------
  const CATEGORIES = [
    { id: 'realty', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 11l9-7 9 7"/><path d="M5 10v9h14v-9"/><path d="M10 19v-6h4v6"/></svg>' },
    { id: 'auto', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 16V11l2-4h12l2 4v5"/><path d="M4 16h16v3H4z"/><circle cx="7.5" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/></svg>' },
    { id: 'job', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' },
    { id: 'service', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14.7 6.3a3 3 0 1 1-4.2 4.2L4 17v3h3l6.5-6.5"/><path d="M16 4l1 3 3 1-2 2-3-1z"/></svg>' },
    { id: 'electro', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="11" rx="2"/><path d="M9 20h6M12 15v5"/></svg>' },
    { id: 'home', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 18v-5a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v5"/><path d="M4 18h16M5 18v2M19 18v2"/></svg>' },
    { id: 'clothes', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 4l4 2 4-2 3 3-2 3-2-1v11H7V9L5 10 3 7z"/></svg>' },
    { id: 'other', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 10h8M8 14h5"/></svg>' }
  ];
  const CITIES = ['Подгорица', 'Никшич', 'Херцег-Нови', 'Бар', 'Бело-Поле', 'Беране', 'Будва', 'Цетинье', 'Даниловград', 'Колашин', 'Котор', 'Мойковац', 'Плав', 'Плевля', 'Плужине', 'Рожае', 'Шавник', 'Тиват', 'Улцинь', 'Жабляк', 'Андриевица', 'Петньица', 'Гусинье', 'Тузи', 'Зета'];
  const CAT_EMOJI = { realty: '🏠', auto: '🚗', job: '💼', service: '🛠️', electro: '📱', home: '🛋️', clothes: '👕', other: '📦' };
  const ICON_PIN = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-6-5.686-6-10a6 6 0 1 1 12 0c0 4.314-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>';
  const ICON_CLOCK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>';
  const ICON_EYE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  const CITY_LATIN = { 'Подгорица': 'Podgorica', 'Никшич': 'Nikšić', 'Херцег-Нови': 'Herceg Novi', 'Бар': 'Bar', 'Бело-Поле': 'Bijelo Polje', 'Беране': 'Berane', 'Будва': 'Budva', 'Цетинье': 'Cetinje', 'Даниловград': 'Danilovgrad', 'Колашин': 'Kolašin', 'Котор': 'Kotor', 'Мойковац': 'Mojkovac', 'Плав': 'Plav', 'Плевля': 'Pljevlja', 'Плужине': 'Plužine', 'Рожае': 'Rožaje', 'Шавник': 'Šavnik', 'Тиват': 'Tivat', 'Улцинь': 'Ulcinj', 'Жабляк': 'Žabljak', 'Андриевица': 'Andrijevica', 'Петньица': 'Petnjica', 'Гусинье': 'Gusinje', 'Тузи': 'Tuzi', 'Зета': 'Zeta' };

  // ---------- i18n ----------
  const I18N = {
    ru: {
      allMontenegro: 'Вся Черногория', searchPh: 'Найти велосипед, квартиру, работу…',
      tabFeed: 'Лента', tabCategories: 'Категории', tabFav: 'Избранное', tabProfile: 'Профиль',
      catRealty: 'Недвижимость', catAuto: 'Авто', catJob: 'Работа', catService: 'Услуги', catElectro: 'Электроника', catHome: 'Мебель и дом', catClothes: 'Одежда', catOther: 'Разное',
      chipAll: 'Все',
      feedEmptyH: 'Ничего не найдено', feedEmptyP: 'Попробуйте другой город, категорию<br>или измените запрос поиска.',
      categoriesTitle: 'Категории', catCount: (n) => `${n} объявлений`,
      addTitle: 'Новое объявление', fieldPhotos: 'Фото (до 6 шт.)', photoAdd: 'Добавить',
      fieldTitle: 'Заголовок', fieldTitlePh: 'Например: Renault Clio 2016',
      fieldCat: 'Категория', fieldPrice: 'Цена, €', fieldCity: 'Город',
      fieldDesc: 'Описание', fieldDescPh: 'Опишите состояние, детали, условия встречи…',
      submitAdd: 'Опубликовать объявление',
      favTitle: 'Избранное', favEmptyH: 'Пока пусто', favEmptyP: 'Нажмите на сердечко на карточке,<br>чтобы сохранить объявление сюда.',
      favGuestP: 'Откройте приложение в Telegram, чтобы видеть избранное.',
      guestName: 'Гость', guestSub: 'Откройте приложение через Telegram, чтобы видеть профиль', telegramUser: 'Пользователь Telegram',
      settingsEntry: 'Настройки', adminEntry: 'Админ-панель',
      statListings: 'Объявлений', statFav: 'В избранном',
      requestsTitle: 'Заявки на подтверждение покупки', confirmBtn: 'Подтвердить',
      myListingsTitle: 'Мои объявления', myEmptyH: 'Вы ещё ничего не публиковали', myEmptyP: 'Нажмите «+» внизу, чтобы разместить<br>первое объявление.',
      contactBtn: 'Написать продавцу', deleteListingBtn: 'Удалить объявление',
      dealStatusTitle: 'Статус сделки', dealRequestsTitle: 'Заявки на покупку',
      noRequestsYet: 'Пока никто не отмечал покупку этого объявления.',
      dealConfirmedTitle: 'Покупка подтверждена обеими сторонами', dealConfirmedSub: 'Теперь вы можете оставить отзыв о продавце.',
      dealWaitSellerTitle: 'Ожидает подтверждения продавца', dealWaitSellerSub: 'Вы отметили покупку. Как только продавец подтвердит сделку у себя в приложении — отзыв станет доступен.',
      dealNotConfirmedTitle: 'Сделка ещё не подтверждена', dealNotConfirmedSub: 'Если вы купили этот товар или услугу — отметьте покупку. После подтверждения продавцом вы сможете оставить отзыв.',
      iBoughtBtn: 'Я купил(а) это',
      dealConfirmedRow: 'Сделка подтверждена ✓', dealWaitingRow: 'Отметил(а) покупку — ждёт подтверждения',
      reviewsTitle: 'Отзывы о продавце', reviewsEmptyP: 'Пока нет отзывов об этом продавце.',
      reviewLockedP: 'Оставить отзыв можно только после подтверждения покупки обеими сторонами.',
      addReviewBtn: 'Оставить отзыв', yourRating: 'Ваша оценка', fieldComment: 'Комментарий',
      reviewTextPh: 'Расскажите о сделке с этим продавцом…', submitReview: 'Отправить отзыв',
      reviewBuyerTextPh: 'Расскажите о сделке с этим покупателем…',
      noReviewsYet: 'У вас пока нет отзывов', noReviewsOther: 'Пока нет отзывов',
      respondsInDay: 'Отвечает в течение дня', seller: 'Продавец',
      chooseCityTitle: 'Выберите город', sortFilterTitle: 'Сортировка и цена', sortLabel: 'Сортировать',
      fromPh: 'От', toPh: 'До', applyFiltersBtn: 'Показать объявления', resetFiltersBtn: 'Сбросить фильтры',
      sortDefault: 'По умолчанию', sortNewest: 'Сначала новые', sortPriceAsc: 'Цена: сначала дешевле', sortPriceDesc: 'Цена: сначала дороже',
      adminTitle: 'Админ-панель', admStatListings: 'Объявлений', admStatUsers: 'Пользователей', admStatReviews: 'Отзывов', admStatPending: 'Сделок ждут подтверждения',
      admTabListings: 'Объявления', admTabReviews: 'Отзывы', admTabUsers: 'Пользователи', admTabBanned: 'Заблокированные',
      admSearchPh: 'Поиск по объявлениям…',
      admListingsEmptyH: 'Ничего не найдено', admListingsEmptyP: 'Объявлений пока нет или ни одно не подходит под поиск.',
      admReviewsEmptyH: 'Отзывов пока нет', admReviewsEmptyP: 'Здесь появятся все отзывы для модерации.',
      admUsersEmptyH: 'Пользователей пока нет', admUsersEmptyP: 'Здесь появятся все, кто открывал приложение.',
      admBannedEmptyH: 'Заблокированных нет', admBannedEmptyP: 'Пользователи, заблокированные автомодерацией или вручную, появятся здесь.',
      admSellerLabel: 'Продавец', admAboutListing: 'Об объявлении', admUnbanBtn: 'Разблокировать', admListingsCount: (n) => `${n} объявл.`, admNoUsername: 'без username',
      settingsTitle: 'Настройки', languageTitle: 'Язык', themeTitle: 'Тема', themeLight: 'Светлая', themeDark: 'Тёмная',
      banTitle: 'Доступ заблокирован', banText: 'Ваш аккаунт заблокирован за нарушение правил площадки.',
      toastNeedTelegramFav: 'Войдите через Telegram, чтобы сохранять избранное',
      toastFillRequired: 'Заполните заголовок, цену и город',
      toastListingPublished: 'Объявление опубликовано', toastListingDeleted: 'Объявление удалено',
      toastDraftRestored: 'Черновик восстановлен',
      toastFromGtTo: '«От» больше «До» — проверьте цифры',
      toastFiltersApplied: 'Фильтры применены', toastFiltersReset: 'Фильтры сброшены',
      toastNeedTelegramAdd: 'Открой приложение через Telegram, чтобы публиковать объявления',
      toastNeedStars: 'Поставьте оценку в звёздах', toastNeedComment: 'Напишите короткий комментарий',
      toastThanksReview: 'Спасибо за отзыв!', toastDealConfirmed: 'Сделка подтверждена', toastBuyerConfirmed: 'Вы подтвердили покупку — ждём продавца',
      toastNoServerConn: 'Нет связи с сервером. Проверьте подключение.',
      toastNoSellerContact: 'Продавец не указал контакт в Telegram',
      toastPhotoLimit: 'Можно приложить не больше 6 фото', toastPhotoBad: 'Не удалось загрузить фото', toastPhotoUploading: 'Дождитесь загрузки фото',
      toastListingDeletedAdmin: 'Объявление удалено', toastReviewDeleted: 'Отзыв удалён', toastUserUnbanned: 'Пользователь разблокирован',
      confirmDeleteListing: 'Удалить это объявление?', confirmDeleteReview: 'Удалить этот отзыв?', confirmUnban: 'Разблокировать этого пользователя?',
      topSeller: 'Топ продавец', editBtn: 'Редактировать', shareBtn: 'Поделиться', reportBtn: 'Пожаловаться',
      badgePromoted: 'Продвинуто', admPromoteBtn: 'Продвинуть', admUnpromoteBtn: 'Снять продвижение',
      confirmPromote: 'Продвинуть это объявление? Оно поднимется в топ ленты и будет выделено.', confirmUnpromote: 'Снять продвижение с этого объявления?',
      toastPromoted: 'Объявление продвинуто', toastUnpromoted: 'Продвижение снято',
      logActionPromote: 'продвинул(а) объявление', logActionUnpromote: 'снял(а) продвижение с объявления',
      similarTitle: 'Похожие объявления', adTag: 'Реклама', loadingMore: 'Загрузка…',
      editTitle: 'Редактировать объявление', submitEdit: 'Сохранить изменения',
      reportSheetTitle: 'Пожаловаться на объявление', reportCommentLabel: 'Комментарий (необязательно)', reportCommentPh: 'Опишите проблему подробнее…', submitReportBtn: 'Отправить жалобу',
      reportReasonSpam: 'Спам или реклама', reportReasonProhibited: 'Запрещённый товар/услуга', reportReasonFraud: 'Похоже на мошенничество', reportReasonWrongCategory: 'Неверная категория', reportReasonOther: 'Другое',
      admTabReports: 'Жалобы', admTabAds: 'Реклама', admStatReports: 'Жалоб', admStatOnline: 'Сейчас онлайн', admOnlineTag: 'онлайн',
      admReportsEmptyH: 'Жалоб нет', admReportsEmptyP: 'Жалобы пользователей на объявления появятся здесь.',
      admReporterLabel: 'От', admReasonLabel: 'Причина', admDismissBtn: 'Отклонить',
      admAdsEmptyH: 'Баннеров нет', admAdsEmptyP: 'Добавьте первый рекламный баннер выше.',
      adLinkLabel: 'Ссылка при клике', adLinkPh: 'https://…', adAddBtn: 'Добавить баннер',
      toastListingUpdated: 'Изменения сохранены', toastReportSent: 'Жалоба отправлена', toastPickReason: 'Выберите причину жалобы',
      toastReportDismissed: 'Жалоба отклонена', toastAdAdded: 'Баннер добавлен', toastAdDeleted: 'Баннер удалён',
      toastAdNeedPhoto: 'Сначала загрузите фото баннера', toastAdNeedLink: 'Укажите ссылку',
      toastLinkCopied: 'Ссылка скопирована', confirmDeleteAd: 'Удалить этот баннер?',
      admTabCats: 'Категории', catIdLabel: 'Идентификатор (латиница)', catIdPh: 'sport',
      catNameLabel: 'Название', catNamePh: 'Спорт и отдых', catIconLabel: 'Эмодзи-значок', catAddBtn: 'Добавить категорию',
      toastCatAdded: 'Категория добавлена', toastCatDeleted: 'Категория удалена', toastCatNeedFields: 'Заполните все поля',
      confirmDeleteCat: 'Удалить эту категорию?',
      admEditBtn: 'Изменить', catSaveBtn: 'Сохранить', catCancelBtn: 'Отмена', toastCatSaved: 'Категория сохранена',
      admResetCatBtn: 'Сбросить', confirmResetCat: 'Сбросить эту категорию к исходному виду?', toastCatReset: 'Категория сброшена',
      admBanBtn: 'Заблокировать', admMuteBtn: 'Мут', admUnmuteBtn: 'Размутить', admBackToList: 'Назад к списку',
      admTabMuted: 'Замученные', admMutedEmptyH: 'Замученных нет', admMutedEmptyP: 'Пользователи, которым ограничили публикацию, появятся здесь.',
      admTabLog: 'Журнал', admLogEmptyH: 'Журнал пуст', admLogEmptyP: 'Здесь появятся действия администраторов: блокировки, муты, удаления.',
      logActionBan: 'заблокировал(а)', logActionUnban: 'разблокировал(а)', logActionMute: 'замутил(а)', logActionUnmute: 'размутил(а)', logActionDeleteListing: 'удалил(а) объявление', logActionDeleteReview: 'удалил(а) отзыв',
      reviewBuyerBtn: 'Оставить отзыв о покупателе', buyerReviewedRow: 'Отзыв о покупателе оставлен',
      toastUserBanned: 'Пользователь заблокирован', toastUserMuted: 'Пользователь в муте', toastUserUnmuted: 'Мут снят',
      confirmBanUser: 'Заблокировать этого пользователя?', confirmMuteUser: 'Ограничить публикации этого пользователя (мут)?', confirmUnmuteUser: 'Снять мут с этого пользователя?',
      admUserListingsTitle: 'Объявления пользователя', admUserNoListings: 'У пользователя пока нет объявлений',
      admTabNotices: 'Объявления сайта', noticeTextLabel: 'Текст объявления', noticeTextPh: 'Например: с 1 сентября действуют новые правила размещения объявлений…',
      noticeScopeLabel: 'Где показывать', noticeScopeFeed: 'В общей ленте', noticeScopeCategory: 'В категории', noticeScopeBoth: 'И в ленте, и в категории',
      noticeCategoryLabel: 'Категория', noticeDaysLabel: 'Срок показа, дней (0 — бессрочно)', noticeAddBtn: 'Опубликовать объявление',
      admNoticesEmptyH: 'Объявлений нет', admNoticesEmptyP: 'Здесь появятся закреплённые объявления администрации.',
      toastNoticeAdded: 'Объявление опубликовано', toastNoticeDeleted: 'Объявление удалено', toastNoticeNeedFields: 'Заполните текст объявления',
      confirmDeleteNotice: 'Удалить это объявление?',
    },
    en: {
      allMontenegro: 'All Montenegro', searchPh: 'Search bikes, apartments, jobs…',
      tabFeed: 'Feed', tabCategories: 'Categories', tabFav: 'Favorites', tabProfile: 'Profile',
      catRealty: 'Real Estate', catAuto: 'Cars', catJob: 'Jobs', catService: 'Services', catElectro: 'Electronics', catHome: 'Furniture & Home', catClothes: 'Clothing', catOther: 'Other',
      chipAll: 'All',
      feedEmptyH: 'Nothing found', feedEmptyP: 'Try another city, category<br>or change your search.',
      categoriesTitle: 'Categories', catCount: (n) => `${n} listings`,
      addTitle: 'New listing', fieldPhotos: 'Photos (up to 6)', photoAdd: 'Add',
      fieldTitle: 'Title', fieldTitlePh: 'e.g. Renault Clio 2016',
      fieldCat: 'Category', fieldPrice: 'Price, €', fieldCity: 'City',
      fieldDesc: 'Description', fieldDescPh: 'Describe the condition, details, meeting terms…',
      submitAdd: 'Publish listing',
      favTitle: 'Favorites', favEmptyH: 'Empty for now', favEmptyP: 'Tap the heart on a listing<br>to save it here.',
      favGuestP: 'Open the app via Telegram to see your favorites.',
      guestName: 'Guest', guestSub: 'Open the app via Telegram to see your profile', telegramUser: 'Telegram user',
      settingsEntry: 'Settings', adminEntry: 'Admin panel',
      statListings: 'Listings', statFav: 'Favorited',
      requestsTitle: 'Purchase confirmation requests', confirmBtn: 'Confirm',
      myListingsTitle: 'My listings', myEmptyH: "You haven't published anything yet", myEmptyP: 'Tap "+" below to publish<br>your first listing.',
      contactBtn: 'Message seller', deleteListingBtn: 'Delete listing',
      dealStatusTitle: 'Deal status', dealRequestsTitle: 'Purchase requests',
      noRequestsYet: 'No one has marked a purchase of this listing yet.',
      dealConfirmedTitle: 'Purchase confirmed by both sides', dealConfirmedSub: 'You can now leave a review for the seller.',
      dealWaitSellerTitle: 'Waiting for seller confirmation', dealWaitSellerSub: "You marked the purchase. Once the seller confirms it in their app, the review will be available.",
      dealNotConfirmedTitle: 'Deal not confirmed yet', dealNotConfirmedSub: "If you bought this item or service — mark the purchase. Once the seller confirms, you'll be able to leave a review.",
      iBoughtBtn: 'I bought this',
      dealConfirmedRow: 'Deal confirmed ✓', dealWaitingRow: 'Marked purchase — awaiting confirmation',
      reviewsTitle: 'Seller reviews', reviewsEmptyP: 'No reviews for this seller yet.',
      reviewLockedP: 'You can leave a review only after both sides confirm the purchase.',
      addReviewBtn: 'Leave a review', yourRating: 'Your rating', fieldComment: 'Comment',
      reviewTextPh: 'Tell us about your deal with this seller…', submitReview: 'Submit review',
      reviewBuyerTextPh: 'Tell us about your deal with this buyer…',
      noReviewsYet: "You don't have reviews yet", noReviewsOther: 'No reviews yet',
      respondsInDay: 'Usually responds within a day', seller: 'Seller',
      chooseCityTitle: 'Choose a city', sortFilterTitle: 'Sort & price', sortLabel: 'Sort by',
      fromPh: 'From', toPh: 'To', applyFiltersBtn: 'Show listings', resetFiltersBtn: 'Reset filters',
      sortDefault: 'Default', sortNewest: 'Newest first', sortPriceAsc: 'Price: low to high', sortPriceDesc: 'Price: high to low',
      adminTitle: 'Admin panel', admStatListings: 'Listings', admStatUsers: 'Users', admStatReviews: 'Reviews', admStatPending: 'Deals awaiting confirmation',
      admTabListings: 'Listings', admTabReviews: 'Reviews', admTabUsers: 'Users', admTabBanned: 'Banned',
      admSearchPh: 'Search listings…',
      admListingsEmptyH: 'Nothing found', admListingsEmptyP: "There are no listings yet, or none match your search.",
      admReviewsEmptyH: 'No reviews yet', admReviewsEmptyP: 'All reviews for moderation will appear here.',
      admUsersEmptyH: 'No users yet', admUsersEmptyP: 'Everyone who opened the app will appear here.',
      admBannedEmptyH: 'No one is banned', admBannedEmptyP: 'Users banned by auto-moderation or manually will appear here.',
      admSellerLabel: 'Seller', admAboutListing: 'About listing', admUnbanBtn: 'Unban', admListingsCount: (n) => `${n} listing(s)`, admNoUsername: 'no username',
      settingsTitle: 'Settings', languageTitle: 'Language', themeTitle: 'Theme', themeLight: 'Light', themeDark: 'Dark',
      banTitle: 'Access blocked', banText: 'Your account has been blocked for violating platform rules.',
      toastNeedTelegramFav: 'Sign in via Telegram to save favorites',
      toastFillRequired: 'Fill in the title, price and city',
      toastListingPublished: 'Listing published', toastListingDeleted: 'Listing deleted',
      toastDraftRestored: 'Draft restored',
      toastFromGtTo: '"From" is greater than "To" — check the numbers',
      toastFiltersApplied: 'Filters applied', toastFiltersReset: 'Filters reset',
      toastNeedTelegramAdd: 'Open the app via Telegram to publish listings',
      toastNeedStars: 'Please give a star rating', toastNeedComment: 'Write a short comment',
      toastThanksReview: 'Thanks for your review!', toastDealConfirmed: 'Deal confirmed', toastBuyerConfirmed: 'You confirmed the purchase — waiting for the seller',
      toastNoServerConn: 'No connection to the server. Check your connection.',
      toastNoSellerContact: "The seller hasn't provided a Telegram contact",
      toastPhotoLimit: 'You can attach up to 6 photos', toastPhotoBad: 'Failed to upload photo', toastPhotoUploading: 'Please wait for photos to finish uploading',
      toastListingDeletedAdmin: 'Listing deleted', toastReviewDeleted: 'Review deleted', toastUserUnbanned: 'User unbanned',
      confirmDeleteListing: 'Delete this listing?', confirmDeleteReview: 'Delete this review?', confirmUnban: 'Unban this user?',
      topSeller: 'Top seller', editBtn: 'Edit', shareBtn: 'Share', reportBtn: 'Report',
      badgePromoted: 'Promoted', admPromoteBtn: 'Promote', admUnpromoteBtn: 'Unpromote',
      confirmPromote: 'Promote this listing? It will move to the top of the feed and be highlighted.', confirmUnpromote: 'Remove promotion from this listing?',
      toastPromoted: 'Listing promoted', toastUnpromoted: 'Promotion removed',
      logActionPromote: 'promoted listing', logActionUnpromote: 'removed promotion from listing',
      similarTitle: 'Similar listings', adTag: 'Ad', loadingMore: 'Loading…',
      editTitle: 'Edit listing', submitEdit: 'Save changes',
      reportSheetTitle: 'Report this listing', reportCommentLabel: 'Comment (optional)', reportCommentPh: 'Describe the issue in more detail…', submitReportBtn: 'Send report',
      reportReasonSpam: 'Spam or advertising', reportReasonProhibited: 'Prohibited item/service', reportReasonFraud: 'Looks like fraud', reportReasonWrongCategory: 'Wrong category', reportReasonOther: 'Other',
      admTabReports: 'Reports', admTabAds: 'Ads', admStatReports: 'Reports', admStatOnline: 'Online now', admOnlineTag: 'online',
      admReportsEmptyH: 'No reports', admReportsEmptyP: "Users' reports on listings will appear here.",
      admReporterLabel: 'From', admReasonLabel: 'Reason', admDismissBtn: 'Dismiss',
      admAdsEmptyH: 'No banners', admAdsEmptyP: 'Add your first ad banner above.',
      adLinkLabel: 'Link on click', adLinkPh: 'https://…', adAddBtn: 'Add banner',
      toastListingUpdated: 'Changes saved', toastReportSent: 'Report sent', toastPickReason: 'Pick a reason for the report',
      toastReportDismissed: 'Report dismissed', toastAdAdded: 'Banner added', toastAdDeleted: 'Banner deleted',
      toastAdNeedPhoto: 'Upload a banner photo first', toastAdNeedLink: 'Enter a link',
      toastLinkCopied: 'Link copied', confirmDeleteAd: 'Delete this banner?',
      admTabCats: 'Categories', catIdLabel: 'ID (Latin letters)', catIdPh: 'sport',
      catNameLabel: 'Name', catNamePh: 'Sports & recreation', catIconLabel: 'Emoji icon', catAddBtn: 'Add category',
      toastCatAdded: 'Category added', toastCatDeleted: 'Category deleted', toastCatNeedFields: 'Fill in all fields',
      confirmDeleteCat: 'Delete this category?',
      admEditBtn: 'Edit', catSaveBtn: 'Save', catCancelBtn: 'Cancel', toastCatSaved: 'Category saved',
      admResetCatBtn: 'Reset', confirmResetCat: 'Reset this category to its default look?', toastCatReset: 'Category reset',
      admBanBtn: 'Ban', admMuteBtn: 'Mute', admUnmuteBtn: 'Unmute', admBackToList: 'Back to list',
      admTabMuted: 'Muted', admMutedEmptyH: 'No muted users', admMutedEmptyP: 'Users restricted from posting will show up here.',
      admTabLog: 'Log', admLogEmptyH: 'Log is empty', admLogEmptyP: 'Admin actions — bans, mutes, deletions — will show up here.',
      logActionBan: 'banned', logActionUnban: 'unbanned', logActionMute: 'muted', logActionUnmute: 'unmuted', logActionDeleteListing: 'deleted listing', logActionDeleteReview: 'deleted review',
      reviewBuyerBtn: 'Review the buyer', buyerReviewedRow: 'Buyer review submitted',
      toastUserBanned: 'User banned', toastUserMuted: 'User muted', toastUserUnmuted: 'User unmuted',
      confirmBanUser: 'Ban this user?', confirmMuteUser: 'Restrict this user from posting (mute)?', confirmUnmuteUser: 'Unmute this user?',
      admUserListingsTitle: "User's listings", admUserNoListings: "This user hasn't posted any listings yet",
      admTabNotices: 'Site notices', noticeTextLabel: 'Notice text', noticeTextPh: 'E.g.: new listing rules take effect September 1…',
      noticeScopeLabel: 'Where to show', noticeScopeFeed: 'In the main feed', noticeScopeCategory: 'In a category', noticeScopeBoth: 'In both feed and category',
      noticeCategoryLabel: 'Category', noticeDaysLabel: 'Show for, days (0 = forever)', noticeAddBtn: 'Publish notice',
      admNoticesEmptyH: 'No notices', admNoticesEmptyP: 'Pinned admin notices will appear here.',
      toastNoticeAdded: 'Notice published', toastNoticeDeleted: 'Notice deleted', toastNoticeNeedFields: 'Enter the notice text',
      confirmDeleteNotice: 'Delete this notice?',
    },
    me: {
      allMontenegro: 'Cijela Crna Gora', searchPh: 'Pretraži bicikl, stan, posao…',
      tabFeed: 'Početna', tabCategories: 'Kategorije', tabFav: 'Omiljeno', tabProfile: 'Profil',
      catRealty: 'Nekretnine', catAuto: 'Auto', catJob: 'Posao', catService: 'Usluge', catElectro: 'Elektronika', catHome: 'Namještaj i dom', catClothes: 'Odjeća', catOther: 'Razno',
      chipAll: 'Sve',
      feedEmptyH: 'Ništa nije pronađeno', feedEmptyP: 'Probajte drugi grad, kategoriju<br>ili izmijenite pretragu.',
      categoriesTitle: 'Kategorije', catCount: (n) => `${n} oglasa`,
      addTitle: 'Novi oglas', fieldPhotos: 'Fotografije (do 6 kom.)', photoAdd: 'Dodaj',
      fieldTitle: 'Naslov', fieldTitlePh: 'Npr. Renault Clio 2016',
      fieldCat: 'Kategorija', fieldPrice: 'Cijena, €', fieldCity: 'Grad',
      fieldDesc: 'Opis', fieldDescPh: 'Opišite stanje, detalje, uslove sastanka…',
      submitAdd: 'Objavi oglas',
      favTitle: 'Omiljeno', favEmptyH: 'Trenutno prazno', favEmptyP: 'Kliknite na srce na oglasu<br>da ga sačuvate ovdje.',
      favGuestP: 'Otvorite aplikaciju putem Telegrama da vidite omiljeno.',
      guestName: 'Gost', guestSub: 'Otvorite aplikaciju putem Telegrama da vidite profil', telegramUser: 'Telegram korisnik',
      settingsEntry: 'Podešavanja', adminEntry: 'Admin panel',
      statListings: 'Oglasa', statFav: 'U omiljenom',
      requestsTitle: 'Zahtjevi za potvrdu kupovine', confirmBtn: 'Potvrdi',
      myListingsTitle: 'Moji oglasi', myEmptyH: 'Još niste objavili nijedan oglas', myEmptyP: 'Kliknite na „+" dolje da objavite<br>svoj prvi oglas.',
      contactBtn: 'Piši prodavcu', deleteListingBtn: 'Obriši oglas',
      dealStatusTitle: 'Status transakcije', dealRequestsTitle: 'Zahtjevi za kupovinu',
      noRequestsYet: 'Još niko nije označio kupovinu ovog oglasa.',
      dealConfirmedTitle: 'Kupovinu su potvrdile obje strane', dealConfirmedSub: 'Sada možete ostaviti recenziju prodavcu.',
      dealWaitSellerTitle: 'Čeka se potvrda prodavca', dealWaitSellerSub: 'Označili ste kupovinu. Čim prodavac potvrdi transakciju u svojoj aplikaciji, recenzija će biti dostupna.',
      dealNotConfirmedTitle: 'Transakcija još nije potvrđena', dealNotConfirmedSub: 'Ako ste kupili ovaj proizvod ili uslugu — označite kupovinu. Nakon potvrde prodavca moći ćete ostaviti recenziju.',
      iBoughtBtn: 'Ja sam ovo kupio(la)',
      dealConfirmedRow: 'Transakcija potvrđena ✓', dealWaitingRow: 'Označena kupovina — čeka se potvrda',
      reviewsTitle: 'Recenzije prodavca', reviewsEmptyP: 'Još nema recenzija o ovom prodavcu.',
      reviewLockedP: 'Recenziju možete ostaviti tek nakon što obje strane potvrde kupovinu.',
      addReviewBtn: 'Ostavi recenziju', yourRating: 'Vaša ocjena', fieldComment: 'Komentar',
      reviewTextPh: 'Opišite iskustvo sa ovim prodavcem…', submitReview: 'Pošalji recenziju',
      reviewBuyerTextPh: 'Opišite iskustvo sa ovim kupcem…',
      noReviewsYet: 'Još nemate recenzija', noReviewsOther: 'Još nema recenzija',
      respondsInDay: 'Obično odgovara u toku dana', seller: 'Prodavac',
      chooseCityTitle: 'Izaberite grad', sortFilterTitle: 'Sortiranje i cijena', sortLabel: 'Sortiraj',
      fromPh: 'Od', toPh: 'Do', applyFiltersBtn: 'Prikaži oglase', resetFiltersBtn: 'Poništi filtere',
      sortDefault: 'Podrazumijevano', sortNewest: 'Prvo najnovije', sortPriceAsc: 'Cijena: prvo jeftinije', sortPriceDesc: 'Cijena: prvo skuplje',
      adminTitle: 'Admin panel', admStatListings: 'Oglasa', admStatUsers: 'Korisnika', admStatReviews: 'Recenzija', admStatPending: 'Transakcija čeka potvrdu',
      admTabListings: 'Oglasi', admTabReviews: 'Recenzije', admTabUsers: 'Korisnici', admTabBanned: 'Blokirani',
      admSearchPh: 'Pretraga oglasa…',
      admListingsEmptyH: 'Ništa nije pronađeno', admListingsEmptyP: 'Trenutno nema oglasa ili nijedan ne odgovara pretrazi.',
      admReviewsEmptyH: 'Još nema recenzija', admReviewsEmptyP: 'Ovdje će se pojaviti sve recenzije za moderaciju.',
      admUsersEmptyH: 'Još nema korisnika', admUsersEmptyP: 'Ovdje će se pojaviti svi koji su otvorili aplikaciju.',
      admBannedEmptyH: 'Nema blokiranih', admBannedEmptyP: 'Korisnici blokirani automatskom moderacijom ili ručno pojaviće se ovdje.',
      admSellerLabel: 'Prodavac', admAboutListing: 'O oglasu', admUnbanBtn: 'Odblokiraj', admListingsCount: (n) => `${n} oglasa`, admNoUsername: 'bez username-a',
      settingsTitle: 'Podešavanja', languageTitle: 'Jezik', themeTitle: 'Tema', themeLight: 'Svijetla', themeDark: 'Tamna',
      banTitle: 'Pristup blokiran', banText: 'Vaš nalog je blokiran zbog kršenja pravila platforme.',
      toastNeedTelegramFav: 'Prijavite se putem Telegrama da sačuvate omiljeno',
      toastFillRequired: 'Popunite naslov, cijenu i grad',
      toastListingPublished: 'Oglas objavljen', toastListingDeleted: 'Oglas obrisan',
      toastDraftRestored: 'Nacrt vraćen',
      toastFromGtTo: '„Od" je veće od „Do" — provjerite brojeve',
      toastFiltersApplied: 'Filteri primijenjeni', toastFiltersReset: 'Filteri poništeni',
      toastNeedTelegramAdd: 'Otvorite aplikaciju putem Telegrama da objavljujete oglase',
      toastNeedStars: 'Postavite ocjenu u zvjezdicama', toastNeedComment: 'Napišite kratak komentar',
      toastThanksReview: 'Hvala na recenziji!', toastDealConfirmed: 'Transakcija potvrđena', toastBuyerConfirmed: 'Potvrdili ste kupovinu — čekamo prodavca',
      toastNoServerConn: 'Nema veze sa serverom. Provjerite konekciju.',
      toastNoSellerContact: 'Prodavac nije naveo kontakt na Telegramu',
      toastPhotoLimit: 'Možete priložiti najviše 6 fotografija', toastPhotoBad: 'Nije uspjelo učitavanje fotografije', toastPhotoUploading: 'Sačekajte da se fotografije učitaju',
      toastListingDeletedAdmin: 'Oglas obrisan', toastReviewDeleted: 'Recenzija obrisana', toastUserUnbanned: 'Korisnik odblokiran',
      confirmDeleteListing: 'Obrisati ovaj oglas?', confirmDeleteReview: 'Obrisati ovu recenziju?', confirmUnban: 'Odblokirati ovog korisnika?',
      topSeller: 'Top prodavac', editBtn: 'Izmijeni', shareBtn: 'Podijeli', reportBtn: 'Prijavi',
      badgePromoted: 'Izdvojeno', admPromoteBtn: 'Izdvoji', admUnpromoteBtn: 'Ukini izdvajanje',
      confirmPromote: 'Izdvojiti ovaj oglas? Prikazaće se na vrhu liste i biće istaknut.', confirmUnpromote: 'Ukinuti izdvajanje ovog oglasa?',
      toastPromoted: 'Oglas izdvojen', toastUnpromoted: 'Izdvajanje ukinuto',
      logActionPromote: 'izdvojio/la oglas', logActionUnpromote: 'ukinuo/la izdvajanje oglasa',
      similarTitle: 'Slični oglasi', adTag: 'Oglas', loadingMore: 'Učitavanje…',
      editTitle: 'Izmijeni oglas', submitEdit: 'Sačuvaj izmjene',
      reportSheetTitle: 'Prijavi ovaj oglas', reportCommentLabel: 'Komentar (opciono)', reportCommentPh: 'Detaljnije opišite problem…', submitReportBtn: 'Pošalji prijavu',
      reportReasonSpam: 'Spam ili reklama', reportReasonProhibited: 'Zabranjen proizvod/usluga', reportReasonFraud: 'Izgleda kao prevara', reportReasonWrongCategory: 'Pogrešna kategorija', reportReasonOther: 'Drugo',
      admTabReports: 'Prijave', admTabAds: 'Oglašavanje', admStatReports: 'Prijava', admStatOnline: 'Trenutno online', admOnlineTag: 'online',
      admReportsEmptyH: 'Nema prijava', admReportsEmptyP: 'Prijave korisnika na oglase pojaviće se ovdje.',
      admReporterLabel: 'Od', admReasonLabel: 'Razlog', admDismissBtn: 'Odbaci',
      admAdsEmptyH: 'Nema banera', admAdsEmptyP: 'Dodajte prvi reklamni baner iznad.',
      adLinkLabel: 'Link na klik', adLinkPh: 'https://…', adAddBtn: 'Dodaj baner',
      toastListingUpdated: 'Izmjene sačuvane', toastReportSent: 'Prijava poslata', toastPickReason: 'Izaberite razlog prijave',
      toastReportDismissed: 'Prijava odbačena', toastAdAdded: 'Baner dodat', toastAdDeleted: 'Baner obrisan',
      toastAdNeedPhoto: 'Prvo otpremite fotografiju banera', toastAdNeedLink: 'Unesite link',
      toastLinkCopied: 'Link kopiran', confirmDeleteAd: 'Obrisati ovaj baner?',
      admTabCats: 'Kategorije', catIdLabel: 'ID (latinica)', catIdPh: 'sport',
      catNameLabel: 'Naziv', catNamePh: 'Sport i rekreacija', catIconLabel: 'Emoji ikonica', catAddBtn: 'Dodaj kategoriju',
      toastCatAdded: 'Kategorija dodata', toastCatDeleted: 'Kategorija obrisana', toastCatNeedFields: 'Popunite sva polja',
      confirmDeleteCat: 'Obrisati ovu kategoriju?',
      admEditBtn: 'Izmijeni', catSaveBtn: 'Sačuvaj', catCancelBtn: 'Otkaži', toastCatSaved: 'Kategorija sačuvana',
      admResetCatBtn: 'Resetuj', confirmResetCat: 'Vratiti ovu kategoriju na osnovni izgled?', toastCatReset: 'Kategorija resetovana',
      admBanBtn: 'Blokiraj', admMuteBtn: 'Mut', admUnmuteBtn: 'Skini mut', admBackToList: 'Nazad na listu',
      admTabMuted: 'Mutirani', admMutedEmptyH: 'Nema mutiranih', admMutedEmptyP: 'Korisnici kojima je ograničeno objavljivanje pojaviće se ovdje.',
      admTabLog: 'Dnevnik', admLogEmptyH: 'Dnevnik je prazan', admLogEmptyP: 'Ovdje će se pojaviti akcije administratora: blokade, mutovi, brisanja.',
      logActionBan: 'blokirao/la je', logActionUnban: 'odblokirao/la je', logActionMute: 'mutirao/la je', logActionUnmute: 'skinuo/la mut', logActionDeleteListing: 'obrisao/la oglas', logActionDeleteReview: 'obrisao/la recenziju',
      reviewBuyerBtn: 'Ostavi recenziju kupcu', buyerReviewedRow: 'Recenzija kupcu je poslata',
      toastUserBanned: 'Korisnik blokiran', toastUserMuted: 'Korisnik je u mutu', toastUserUnmuted: 'Mut skinut',
      confirmBanUser: 'Blokirati ovog korisnika?', confirmMuteUser: 'Ograničiti objavljivanje ovom korisniku (mut)?', confirmUnmuteUser: 'Skinuti mut ovom korisniku?',
      admUserListingsTitle: 'Oglasi korisnika', admUserNoListings: 'Korisnik još nema oglasa',
      admTabNotices: 'Obavještenja sajta', noticeTextLabel: 'Tekst obavještenja', noticeTextPh: 'Npr.: od 1. septembra važe nova pravila oglašavanja…',
      noticeScopeLabel: 'Gdje prikazati', noticeScopeFeed: 'U opštoj lenti', noticeScopeCategory: 'U kategoriji', noticeScopeBoth: 'I u lenti i u kategoriji',
      noticeCategoryLabel: 'Kategorija', noticeDaysLabel: 'Trajanje, dana (0 — trajno)', noticeAddBtn: 'Objavi obavještenje',
      admNoticesEmptyH: 'Nema obavještenja', admNoticesEmptyP: 'Ovdje će se prikazati zakačena obavještenja administracije.',
      toastNoticeAdded: 'Obavještenje objavljeno', toastNoticeDeleted: 'Obavještenje obrisano', toastNoticeNeedFields: 'Unesite tekst obavještenja',
      confirmDeleteNotice: 'Obrisati ovo obavještenje?',
    },
  };

  const SERVER_MSG_MAP = {
    'Требуется вход через Telegram': { en: 'Sign-in via Telegram required', me: 'Potrebna prijava putem Telegrama' },
    'Объявление не найдено': { en: 'Listing not found', me: 'Oglas nije pronađen' },
    'Можно удалять только свои объявления': { en: 'You can only delete your own listings', me: 'Možete brisati samo svoje oglase' },
    'Заголовок должен быть от 3 до 120 символов': { en: 'Title must be 3–120 characters', me: 'Naslov mora imati 3–120 karaktera' },
    'Описание слишком длинное': { en: 'Description is too long', me: 'Opis je predug' },
    'Неизвестная категория': { en: 'Unknown category', me: 'Nepoznata kategorija' },
    'Неизвестный город': { en: 'Unknown city', me: 'Nepoznat grad' },
    'Некорректная цена': { en: 'Invalid price', me: 'Neispravna cijena' },
    'Нельзя отметить покупку собственного объявления': { en: "You can't mark a purchase of your own listing", me: 'Ne možete označiti kupovinu sopstvenog oglasa' },
    'Подтвердить сделку может только владелец объявления': { en: 'Only the listing owner can confirm the deal', me: 'Samo vlasnik oglasa može potvrditi transakciju' },
    'Не указан покупатель': { en: 'Buyer not specified', me: 'Kupac nije naveden' },
    'Покупатель ещё не отметил покупку': { en: "The buyer hasn't marked the purchase yet", me: 'Kupac još nije označio kupovinu' },
    'Нельзя оставить отзыв самому себе': { en: "You can't review yourself", me: 'Ne možete ostaviti recenziju sami sebi' },
    'Оценка должна быть от 1 до 5': { en: 'Rating must be from 1 to 5', me: 'Ocjena mora biti od 1 do 5' },
    'Комментарий обязателен и не должен превышать 1000 символов': { en: 'Comment is required and must be under 1000 characters', me: 'Komentar je obavezan i ne smije imati više od 1000 karaktera' },
    'Достигнут дневной лимит публикаций (7 в сутки). Попробуйте позже.': { en: 'Daily posting limit reached (7 per day). Try again later.', me: 'Dostignut je dnevni limit objava (7 dnevno). Pokušajte kasnije.' },
    'Достигнут дневной лимит жалоб (20 в сутки). Попробуйте позже.': { en: 'Daily report limit reached (20 per day). Try again later.', me: 'Dostignut je dnevni limit prijava (20 dnevno). Pokušajte kasnije.' },
    'Достигнут дневной лимит отзывов (10 в сутки). Попробуйте позже.': { en: 'Daily review limit reached (10 per day). Try again later.', me: 'Dostignut je dnevni limit recenzija (10 dnevno). Pokušajte kasnije.' },
    'Можно удалить только свой отзыв': { en: 'You can only delete your own review', me: 'Možete obrisati samo svoju recenziju' },
    'Отзыв можно оставить только после подтверждения сделки обеими сторонами': { en: 'You can review only after both sides confirm the deal', me: 'Recenziju možete ostaviti tek nakon što obje strane potvrde transakciju' },
    'Вы уже оставили отзыв по этой сделке': { en: 'You already reviewed this deal', me: 'Već ste ostavili recenziju za ovu transakciju' },
    'Ваш аккаунт заблокирован за нарушение правил площадки.': { en: 'Your account is blocked for violating platform rules.', me: 'Vaš nalog je blokiran zbog kršenja pravila platforme.' },
    'Объявление содержит запрещённый контент. Ваш аккаунт заблокирован.': { en: 'The listing contains prohibited content. Your account has been blocked.', me: 'Oglas sadrži zabranjeni sadržaj. Vaš nalog je blokiran.' },
    'Некорректная ссылка на фото': { en: 'Invalid photo link', me: 'Neispravan link fotografije' },
    'Ожидалось изображение в формате JPEG, PNG или WebP': { en: 'Expected a JPEG, PNG or WebP image', me: 'Očekivana je slika u JPEG, PNG ili WebP formatu' },
    'Файл слишком большой': { en: 'File is too large', me: 'Fajl je prevelik' },
    'Фото слишком большое (максимум 6 МБ)': { en: 'Photo is too large (max 6 MB)', me: 'Fotografija je prevelika (maks. 6 MB)' },
    'Содержимое файла не соответствует заявленному формату': { en: "File content doesn't match the declared format", me: 'Sadržaj fajla ne odgovara navedenom formatu' },
    'Можно приложить не больше 6 фото': { en: 'You can attach up to 6 photos', me: 'Možete priložiti najviše 6 fotografija' },
    'Можно редактировать только свои объявления': { en: 'You can only edit your own listings', me: 'Možete uređivati samo svoje oglase' },
    'Нельзя пожаловаться на своё объявление': { en: "You can't report your own listing", me: 'Ne možete prijaviti sopstveni oglas' },
    'Некорректная причина жалобы': { en: 'Invalid report reason', me: 'Neispravan razlog prijave' },
    'Вы уже отправили жалобу на это объявление': { en: 'You already reported this listing', me: 'Već ste prijavili ovaj oglas' },
    'Сначала загрузите фото для баннера': { en: 'Upload a banner photo first', me: 'Prvo otpremite fotografiju banera' },
    'Ссылка должна начинаться с http:// или https://': { en: 'The link must start with http:// or https://', me: 'Link mora počinjati sa http:// ili https://' },
    'Баннер не найден': { en: 'Banner not found', me: 'Baner nije pronađen' },
    'Жалоба не найдена': { en: 'Report not found', me: 'Prijava nije pronađena' },
    'Пользователь не в блокировке': { en: 'User is not banned', me: 'Korisnik nije blokiran' },
    'Идентификатор категории: строчные латинские буквы, цифры, дефис, 2-30 символов': { en: 'Category ID: lowercase Latin letters, digits, hyphen, 2-30 characters', me: 'ID kategorije: mala latinična slova, brojevi, crtica, 2-30 karaktera' },
    'Такая категория уже существует': { en: 'This category already exists', me: 'Ova kategorija već postoji' },
    'Название категории должно быть от 2 до 40 символов': { en: 'Category name must be 2-40 characters', me: 'Naziv kategorije mora imati 2-40 karaktera' },
    'Укажите один эмодзи-значок для категории': { en: 'Provide a single emoji icon for the category', me: 'Unesite jednu emoji ikonicu za kategoriju' },
    'Категория не найдена': { en: 'Category not found', me: 'Kategorija nije pronađena' },
  };

  const LANG_STORAGE_KEY = 'kupime_lang';
  const THEME_STORAGE_KEY = 'kupime_theme';
  let currentLang = localStorage.getItem(LANG_STORAGE_KEY) || (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.language_code === 'en' ? 'en' : 'ru');
  if (!I18N[currentLang]) currentLang = 'ru';

  function t(key) {
    const v = (I18N[currentLang] && I18N[currentLang][key] !== undefined) ? I18N[currentLang][key] : I18N.ru[key];
    return v === undefined ? key : v;
  }
  function tf(key, ...args) {
    const fn = (I18N[currentLang] && I18N[currentLang][key]) || I18N.ru[key];
    return typeof fn === 'function' ? fn(...args) : key;
  }
  let CUSTOM_CATEGORIES = [];
  let CATEGORY_OVERRIDES = {};
  function allCategories() {
    return [
      ...CATEGORIES.map((c) => {
        const ov = CATEGORY_OVERRIDES[c.id];
        return ov ? { id: c.id, icon: ov.icon, custom: true } : { ...c, custom: false };
      }),
      ...CUSTOM_CATEGORIES.map((c) => ({ ...c, custom: true })),
    ];
  }
  function catNameRaw(id) {
    const ov = CATEGORY_OVERRIDES[id];
    if (ov) return ov.name;
    const custom = CUSTOM_CATEGORIES.find((c) => c.id === id);
    if (custom) return custom.name;
    return t('cat' + id.charAt(0).toUpperCase() + id.slice(1));
  }
  function catName(id) {
    const ov = CATEGORY_OVERRIDES[id];
    if (ov) return escapeHtml(ov.nameTranslated || ov.name);
    const custom = CUSTOM_CATEGORIES.find((c) => c.id === id);
    if (custom) return escapeHtml(custom.nameTranslated || custom.name);
    return t('cat' + id.charAt(0).toUpperCase() + id.slice(1));
  }
  function catIconRaw(id) {
    const ov = CATEGORY_OVERRIDES[id];
    if (ov) return ov.icon;
    if (CAT_EMOJI[id]) return CAT_EMOJI[id];
    const custom = CUSTOM_CATEGORIES.find((c) => c.id === id);
    return custom ? custom.icon : '📦';
  }
  function catIconEmoji(id) { return escapeHtml(catIconRaw(id)); }
  function isBuiltInCat(id) { return CATEGORIES.some((c) => c.id === id); }
  async function fetchCustomCategories() {
    try {
      const data = await api('GET', `/api/categories?lang=${currentLang}`);
      CUSTOM_CATEGORIES = data.items || [];
      CATEGORY_OVERRIDES = data.overrides || {};
    } catch (e) { CUSTOM_CATEGORIES = []; CATEGORY_OVERRIDES = {}; }
  }
  function cityLabel(city) {
    if (!city) return t('allMontenegro');
    if (currentLang === 'ru') return city;
    return CITY_LATIN[city] || city;
  }
  function translateServerMessage(msg) {
    const entry = SERVER_MSG_MAP[msg];
    if (!entry) return msg;
    return entry[currentLang] || msg;
  }
  function applyStaticTranslations() {
    document.documentElement.setAttribute('lang', currentLang === 'ru' ? 'ru' : (currentLang === 'me' ? 'sr' : 'en'));
    document.querySelectorAll('[data-i18n]').forEach(el => { el.innerHTML = t(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.getAttribute('data-i18n-ph')); });
  }

  let bannedShown = false;
  function showBannedOverlay(rawMsg) {
    if (bannedShown) return;
    bannedShown = true;
    const overlay = document.getElementById('banOverlay');
    const textEl = document.getElementById('banText');
    if (textEl) textEl.textContent = translateServerMessage(rawMsg) || t('banText');
    if (overlay) overlay.style.display = 'flex';
  }

  // ---------- Theme ----------
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const light = document.getElementById('themeLightOpt');
    const dark = document.getElementById('themeDarkOpt');
    if (light) light.classList.toggle('active', theme === 'light');
    if (dark) dark.classList.toggle('active', theme === 'dark');
  }
  function initTheme() {
    let theme = localStorage.getItem(THEME_STORAGE_KEY);
    if (!theme) theme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    applyTheme(theme);
  }
  function setTheme(theme) {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    applyTheme(theme);
    haptic('light');
  }

  // ---------- Filters state ----------
  let activeCity = null;
  let activeCat = null;
  let searchQuery = '';
  let sortMode = 'default';
  let priceMin = null;
  let priceMax = null;
  let searchDebounce = null;

  function fmtPrice(p) { return '€' + Number(p).toLocaleString('ru-RU'); }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function declineWord(n, one, few, many) {
    const m100 = n % 100, m10 = n % 10;
    if (m100 >= 11 && m100 <= 14) return many;
    if (m10 === 1) return one;
    if (m10 >= 2 && m10 <= 4) return few;
    return many;
  }
  function formatRelativeTime(ts) {
    const days = Math.floor((Date.now() - ts) / 86400000);
    if (currentLang === 'ru') {
      if (days <= 0) return 'сегодня';
      if (days === 1) return 'вчера';
      if (days < 7) return days + ' ' + declineWord(days, 'день', 'дня', 'дней') + ' назад';
      const weeks = Math.floor(days / 7);
      if (weeks < 5) return weeks + ' ' + declineWord(weeks, 'неделю', 'недели', 'недель') + ' назад';
      return new Date(ts).toLocaleDateString('ru-RU');
    }
    if (currentLang === 'me') {
      if (days <= 0) return 'danas';
      if (days === 1) return 'juče';
      if (days < 7) return days + ' d.';
      const weeks = Math.floor(days / 7);
      if (weeks < 5) return weeks + ' ned.';
      return new Date(ts).toLocaleDateString('sr-Latn');
    }
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return days + 'd ago';
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return weeks + 'w ago';
    return new Date(ts).toLocaleDateString('en-GB');
  }
  function starsHTML(rating) {
    let out = '';
    for (let i = 1; i <= 5; i++) {
      out += `<svg viewBox="0 0 24 24" width="13" height="13" fill="${i <= Math.round(rating) ? 'var(--gold)' : 'none'}" stroke="var(--gold)" stroke-width="1.5"><path d="M12 3l2.8 5.9 6.4.8-4.7 4.5 1.2 6.4L12 17.8 6.3 20.6l1.2-6.4L2.8 9.7l6.4-.8z"/></svg>`;
    }
    return out;
  }

  // ---------- Card rendering ----------
  function cardHTML(l) {
    return `
      <div class="card ${l.promoted ? 'promoted' : ''}" data-id="${l.id}">
        ${l.isMine ? '<span class="own-badge">МОЁ</span>' : ''}
        ${l.promoted ? `<span class="promo-badge"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>${t('badgePromoted')}</span>` : ''}
        <div class="thumb">
          ${l.photo ? `<img src="${l.photo}" alt="">` : (catIconEmoji(l.cat))}
          <button class="fav-btn ${l.isFavorite ? 'active' : ''}" data-fav="${l.id}">
            <svg viewBox="0 0 24 24" fill="${l.isFavorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M12 21s-7.5-4.9-10-9.4C.5 8 2.3 4.5 6 4c2.2-.3 4.2 1 6 3 1.8-2 3.8-3.3 6-3 3.7.5 5.5 4 4 7.6C19.5 16.1 12 21 12 21z"/></svg>
          </button>
        </div>
        <div class="body">
          <div class="price-tag">${fmtPrice(l.price)}</div>
          <div class="title">${escapeHtml(l.title)}</div>
          <div class="meta"><span>${escapeHtml(cityLabel(l.city))}</span><span>${formatRelativeTime(l.createdAt)}</span></div>
        </div>
      </div>`;
  }

  function bindCardEvents(container) {
    container.querySelectorAll('.fav-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!isInsideTelegram && !window.__devMode) { showToast(t('toastNeedTelegramFav')); return; }
        haptic('light');
        try {
          await api('POST', `/api/favorites/${btn.getAttribute('data-fav')}/toggle`);
          refreshCurrentScreen();
        } catch (err) { showToast(err.message); }
      });
    });
    container.querySelectorAll('.card').forEach(card => {
      card.addEventListener('click', () => openDetail(card.getAttribute('data-id')));
    });
  }

  // ---------- Feed ----------
  async function renderChips() {
    const wrap = document.getElementById('catChips');
    let html = `<div class="chip ${!activeCat ? 'active' : ''}" data-cat="">${t('chipAll')}</div>`;
    allCategories().forEach(c => { html += `<div class="chip ${activeCat === c.id ? 'active' : ''}" data-cat="${c.id}">${catName(c.id)}</div>`; });
    wrap.innerHTML = html;
    wrap.querySelectorAll('.chip[data-cat]').forEach(el => {
      el.addEventListener('click', () => {
        haptic('light');
        activeCat = el.getAttribute('data-cat') || null;
        renderChips(); renderFeed();
      });
    });
    renderPinnedNotice();
  }

  // ---------- Закреплённые объявления администрации ----------
  let ACTIVE_NOTICES = [];
  async function fetchNotices() {
    try {
      const data = await api('GET', `/api/notices?lang=${currentLang}`);
      ACTIVE_NOTICES = data.items || [];
    } catch (e) { ACTIVE_NOTICES = []; }
  }
  function renderPinnedNotice() {
    const el = document.getElementById('pinnedNotice');
    const textEl = document.getElementById('pinnedNoticeText');
    const match = ACTIVE_NOTICES.find((n) => {
      if (localStorage.getItem('dismissedNotice_' + n.id)) return false;
      if (n.scope === 'feed') return true;
      if (n.scope === 'category') return n.categoryId === activeCat;
      if (n.scope === 'both') return !activeCat || n.categoryId === activeCat;
      return false;
    });
    if (!match) { el.style.display = 'none'; return; }
    textEl.textContent = match.text;
    el.style.display = 'flex';
    el.dataset.noticeId = match.id;
  }
  document.getElementById('pinnedNoticeClose').addEventListener('click', () => {
    const el = document.getElementById('pinnedNotice');
    const noticeId = el.dataset.noticeId;
    if (noticeId) localStorage.setItem('dismissedNotice_' + noticeId, '1');
    el.style.display = 'none';
  });

  function updateFilterIndicator() {
    const active = sortMode !== 'default' || priceMin !== null || priceMax !== null;
    const btn = document.getElementById('openFilters');
    const dot = document.getElementById('filterDot');
    if (btn) btn.classList.toggle('active', active);
    if (dot) dot.style.display = active ? 'block' : 'none';
  }

  function buildQuery() {
    const params = new URLSearchParams();
    if (activeCity) params.set('city', activeCity);
    if (activeCat) params.set('cat', activeCat);
    if (searchQuery) params.set('q', searchQuery);
    if (sortMode && sortMode !== 'default') params.set('sort', sortMode);
    if (priceMin !== null) params.set('priceMin', priceMin);
    if (priceMax !== null) params.set('priceMax', priceMax);
    if (currentLang !== 'ru') params.set('lang', currentLang);
    return params.toString();
  }

  function skeletonCardsHTML(n) {
    let html = '';
    for (let i = 0; i < n; i++) {
      html += `<div class="card skeleton-card skeleton-shimmer"><div class="sk-thumb"></div><div class="sk-line"></div><div class="sk-line short"></div></div>`;
    }
    return html;
  }

  let feedPage = 1;
  let feedHasMore = true;
  let feedLoading = false;

  async function renderFeed(reset) {
    reset = reset !== false;
    const grid = document.getElementById('feedGrid');
    const empty = document.getElementById('feedEmpty');
    const loader = document.getElementById('feedLoader');
    if (reset) {
      feedPage = 1;
      feedHasMore = true;
      grid.innerHTML = skeletonCardsHTML(6);
      empty.style.display = 'none';
    }
    if (feedLoading || !feedHasMore) return;
    feedLoading = true;
    if (!reset) loader.style.display = 'flex';
    try {
      const data = await api('GET', '/api/listings?' + buildQuery() + '&page=' + feedPage);
      feedHasMore = !!data.hasMore;
      const html = data.items.map(cardHTML).join('');
      if (reset) grid.innerHTML = html;
      else grid.insertAdjacentHTML('beforeend', html);
      bindCardEvents(grid);
      if (reset && data.items.length === 0) empty.style.display = 'block';
      feedPage++;
    } catch (err) {
      if (reset) { grid.innerHTML = ''; empty.style.display = 'block'; }
      showToast(err.message);
    } finally {
      feedLoading = false;
      loader.style.display = 'none';
    }
  }

  document.getElementById('screens').addEventListener('scroll', () => {
    if (!document.getElementById('screen-feed').classList.contains('active')) return;
    const el = document.getElementById('screens');
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 300) renderFeed(false);
  });

  async function renderAdBanner() {
    try {
      const data = await api('GET', '/api/ads');
      if (!data.items.length) return;
      const ad = data.items[Math.floor(Math.random() * data.items.length)];
      const banner = document.getElementById('adBanner');
      document.getElementById('adBannerImg').src = ad.imageUrl;
      banner.style.display = 'block';
      banner.onclick = () => {
        haptic('light');
        if (tg && tg.openLink) { try { tg.openLink(ad.linkUrl); return; } catch (e) {} }
        window.open(ad.linkUrl, '_blank');
      };
    } catch (e) {}
  }

  async function renderCategories() {
    const grid = document.getElementById('catGrid');
    let counts = {};
    try {
      const data = await api('GET', '/api/listings');
      data.items.forEach(l => { counts[l.cat] = (counts[l.cat] || 0) + 1; });
    } catch (e) {}
    grid.innerHTML = allCategories().map(c => `
      <div class="cat-card cat-${c.id}" data-cat="${c.id}">
        <div class="icon-wrap">${c.custom ? `<span>${c.icon}</span>` : c.icon}</div>
        <div class="name">${catName(c.id)}</div>
        <div class="count">${tf('catCount', counts[c.id] || 0)}</div>
      </div>`).join('');
    grid.querySelectorAll('.cat-card').forEach(el => {
      el.addEventListener('click', () => {
        haptic('light');
        activeCat = el.getAttribute('data-cat');
        switchScreen('feed');
        renderChips(); renderFeed();
      });
    });
  }

  async function renderFav() {
    const grid = document.getElementById('favGrid');
    const empty = document.getElementById('favEmpty');
    if (!isInsideTelegram && !window.__devMode) {
      grid.innerHTML = ''; empty.style.display = 'block';
      empty.querySelector('p').textContent = t('favGuestP');
      return;
    }
    try {
      const data = await api('GET', currentLang !== 'ru' ? `/api/favorites?lang=${currentLang}` : '/api/favorites');
      if (data.items.length === 0) { grid.innerHTML = ''; empty.style.display = 'block'; }
      else { empty.style.display = 'none'; grid.innerHTML = data.items.map(cardHTML).join(''); }
      bindCardEvents(grid);
    } catch (err) {
      grid.innerHTML = ''; empty.style.display = 'block';
    }
  }

  async function renderProfile() {
    const nameEl = document.getElementById('profName');
    const subEl = document.getElementById('profSub');
    const avatarEl = document.getElementById('profAvatar');

    if (!isInsideTelegram && !window.__devMode) {
      nameEl.textContent = t('guestName');
      subEl.textContent = t('guestSub');
      avatarEl.textContent = '?';
      document.getElementById('statCount').textContent = '0';
      document.getElementById('statFav').textContent = '0';
      document.getElementById('myListingsList').innerHTML = '';
      document.getElementById('myEmpty').style.display = 'block';
      document.getElementById('requestsSection').style.display = 'none';
      document.getElementById('adminEntryBtn').style.display = 'none';
      return;
    }

    let data;
    try { data = await api('GET', '/api/profile'); }
    catch (err) { showToast(err.message); return; }

    nameEl.textContent = data.name || t('guestName');
    subEl.textContent = data.username ? '@' + data.username : t('telegramUser');
    avatarEl.textContent = (data.name || '?').trim().charAt(0).toUpperCase() || '?';
    document.getElementById('statCount').textContent = data.listingsCount;
    document.getElementById('statFav').textContent = data.favoritesCount;
    document.getElementById('adminEntryBtn').style.display = data.isAdmin ? 'flex' : 'none';

    const reqSection = document.getElementById('requestsSection');
    const reqList = document.getElementById('requestsList');
    if (data.incomingRequests && data.incomingRequests.length) {
      reqSection.style.display = 'block';
      reqList.innerHTML = data.incomingRequests.map(r => `
        <div class="mylisting-row" data-listing="${r.listingId}" data-buyer="${r.buyerId}">
          <div class="thumb-sm">🤝</div>
          <div class="info">
            <div class="t">${escapeHtml(r.buyerName)} — «${escapeHtml(r.listingTitle)}»</div>
            <div class="p">${t('dealWaitingRow')}</div>
          </div>
          <button class="btn-secondary" style="margin:0;padding:8px 12px;font-size:12px" data-confirm-req>${t('confirmBtn')}</button>
        </div>`).join('');
      reqList.querySelectorAll('[data-confirm-req]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const row = btn.closest('.mylisting-row');
          try {
            await api('POST', `/api/purchases/${row.getAttribute('data-listing')}/seller-confirm`, { buyerId: row.getAttribute('data-buyer') });
            haptic('medium');
            showToast(t('toastDealConfirmed'));
            renderProfile();
          } catch (err) { showToast(err.message); }
        });
      });
    } else {
      reqSection.style.display = 'none';
    }

    const list = document.getElementById('myListingsList');
    const empty = document.getElementById('myEmpty');
    if (data.myListings.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; }
    else {
      empty.style.display = 'none';
      list.innerHTML = data.myListings.map(l => `
        <div class="mylisting-row" data-id="${l.id}">
          <div class="thumb-sm">${l.photo ? `<img src="${l.photo}" alt="">` : (catIconEmoji(l.cat))}</div>
          <div class="info">
            <div class="t">${escapeHtml(l.title)}</div>
            <div class="p">${fmtPrice(l.price)} · ${escapeHtml(cityLabel(l.city))}</div>
          </div>
          <button class="del-btn" data-del="${l.id}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m-9 0 1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/></svg>
          </button>
        </div>`).join('');
      list.querySelectorAll('.mylisting-row .info, .mylisting-row .thumb-sm').forEach(el => {
        el.addEventListener('click', () => openDetail(el.closest('.mylisting-row').getAttribute('data-id')));
      });
      list.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-del');
          try {
            await api('DELETE', `/api/listings/${id}`);
            showToast(t('toastListingDeleted'));
            renderProfile(); renderFeed(); renderFav(); renderCategories();
          } catch (err) { showToast(err.message); }
        });
      });
    }
  }

  function refreshCurrentScreen() {
    const active = document.querySelector('.screen.active');
    if (!active) return;
    const id = active.id;
    if (id === 'screen-feed') renderFeed();
    else if (id === 'screen-categories') renderCategories();
    else if (id === 'screen-fav') renderFav();
    else if (id === 'screen-profile') renderProfile();
    else if (id === 'screen-detail' && currentDetailId) openDetail(currentDetailId, true);
  }

  // ---------- Detail screen ----------
  let currentDetailId = null;
  let currentDetailData = null;
  let pickedStars = 0;
  let reviewTargetBuyerId = null;

  function renderGallery(photos, cat) {
    const track = document.getElementById('galleryTrack');
    const dots = document.getElementById('galleryDots');
    const slides = (photos && photos.length) ? photos : [null];
    track.innerHTML = slides.map(p => `<div class="slide">${p ? `<img src="${p}" alt="">` : (catIconEmoji(cat))}</div>`).join('');
    dots.innerHTML = slides.length > 1 ? slides.map((_, i) => `<span class="${i === 0 ? 'active' : ''}"></span>`).join('') : '';
    track.scrollLeft = 0;
    if (slides.length > 1) {
      const dotEls = dots.querySelectorAll('span');
      track.onscroll = () => {
        const idx = Math.round(track.scrollLeft / track.clientWidth);
        dotEls.forEach((d, i) => d.classList.toggle('active', i === idx));
      };
    } else {
      track.onscroll = null;
    }
  }

  async function openDetail(id, silent) {
    let l;
    try { l = await api('GET', currentLang !== 'ru' ? `/api/listings/${id}?lang=${currentLang}` : `/api/listings/${id}`); }
    catch (err) { showToast(err.message); return; }

    currentDetailId = id;
    currentDetailData = l;
    renderGallery(l.photos, l.cat);
    document.getElementById('detailPrice').textContent = fmtPrice(l.price);
    document.getElementById('detailPromoted').style.display = l.promoted ? 'flex' : 'none';
    document.getElementById('detailPromotedText').textContent = t('badgePromoted');
    document.getElementById('detailTitle').textContent = l.title;
    document.getElementById('detailCity').innerHTML = ICON_PIN + escapeHtml(cityLabel(l.city));
    document.getElementById('detailTime').innerHTML = ICON_CLOCK + escapeHtml(formatRelativeTime(l.createdAt));
    document.getElementById('detailViews').innerHTML = ICON_EYE + String(l.views || 0);
    document.getElementById('detailDesc').textContent = l.desc;
    document.getElementById('sellerName').firstChild.textContent = l.seller.name;
    document.getElementById('sellerAvatar').textContent = (l.seller.name || '?').charAt(0).toUpperCase();
    document.getElementById('detailDelBtn').style.display = l.isMine ? 'block' : 'none';
    document.getElementById('contactBtn').style.display = l.isMine ? 'none' : 'block';
    document.getElementById('editListingBtn').style.display = l.isMine ? 'flex' : 'none';
    document.getElementById('reportBtn').style.display = l.isMine ? 'none' : 'flex';
    document.getElementById('topSellerBadge').style.display = (l.rating && l.rating.avg >= 4.5 && l.rating.count >= 3) ? 'inline-flex' : 'none';

    const ratingRow = document.getElementById('sellerRatingRow');
    if (l.rating) {
      ratingRow.innerHTML = `${starsHTML(l.rating.avg)} <span style="vertical-align:middle;margin-left:4px">${l.rating.avg} · ${l.rating.count} ${currentLang === 'ru' ? declineWord(l.rating.count, 'отзыв', 'отзыва', 'отзывов') : (currentLang === 'me' ? 'rec.' : 'reviews')}</span>`;
    } else {
      ratingRow.textContent = l.isMine ? t('noReviewsYet') : t('noReviewsOther');
    }

    document.getElementById('reviewsList').style.display = '';
    renderReviewsList(l.reviews);

    const simBlock = document.getElementById('similarBlock');
    const simGrid = document.getElementById('similarGrid');
    if (l.similar && l.similar.length) {
      simBlock.style.display = 'block';
      simGrid.innerHTML = l.similar.map(cardHTML).join('');
      bindCardEvents(simGrid);
    } else {
      simBlock.style.display = 'none';
    }

    const dealBlock = document.getElementById('dealBlock');
    const dealTitle = document.getElementById('dealBlockTitle');
    const dealCard = document.getElementById('dealStatusCard');
    const dealRequests = document.getElementById('dealRequestsList');
    dealCard.innerHTML = '';
    dealRequests.innerHTML = '';

    if (l.isMine) {
      dealBlock.style.display = 'block';
      dealTitle.textContent = t('dealRequestsTitle');
      dealCard.style.display = 'none';
      if (l.incomingRequests && l.incomingRequests.length) {
        dealRequests.innerHTML = l.incomingRequests.map(r => `
          <div class="seller-card" data-buyer="${r.buyerId}" style="align-items:center">
            <div class="seller-avatar">${escapeHtml((r.buyerName || '?').charAt(0).toUpperCase())}</div>
            <div style="flex:1">
              <div class="seller-name">${escapeHtml(r.buyerName)}</div>
              <div class="seller-sub">${r.sellerConfirmed ? t('dealConfirmedRow') : t('dealWaitingRow')}</div>
              ${r.sellerConfirmed && !r.canReview ? `<div class="seller-sub" style="color:var(--primary)">${t('buyerReviewedRow')}</div>` : ''}
            </div>
            ${!r.sellerConfirmed ? `<button class="btn-secondary" style="margin:0;padding:8px 12px;font-size:12px" data-confirm-buyer>${t('confirmBtn')}</button>` : ''}
            ${r.sellerConfirmed && r.canReview ? `<button class="btn-secondary" style="margin:0;padding:8px 12px;font-size:12px;white-space:nowrap" data-review-buyer>${t('reviewBuyerBtn')}</button>` : ''}
          </div>`).join('');
        dealRequests.querySelectorAll('[data-confirm-buyer]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const buyerId = btn.closest('[data-buyer]').getAttribute('data-buyer');
            try {
              await api('POST', `/api/purchases/${id}/seller-confirm`, { buyerId });
              haptic('medium');
              showToast(t('toastDealConfirmed'));
              openDetail(id, true);
            } catch (err) { showToast(err.message); }
          });
        });
        dealRequests.querySelectorAll('[data-review-buyer]').forEach(btn => {
          btn.addEventListener('click', () => {
            openBuyerReviewForm(btn.closest('[data-buyer]').getAttribute('data-buyer'));
            haptic('light');
          });
        });
      } else {
        dealRequests.innerHTML = `<div class="empty-state" style="padding:16px 0"><p>${t('noRequestsYet')}</p></div>`;
      }
    } else if (l.purchase) {
      dealBlock.style.display = 'block';
      dealTitle.textContent = t('dealStatusTitle');
      dealCard.style.display = 'flex';
      renderDealCard(l.purchase, id);
    } else {
      dealBlock.style.display = 'none';
    }

    updateReviewControls(l);
    if (!silent) {
      resetReviewForm();
      switchScreen('detail', true);
      if (tg && tg.BackButton) { try { tg.BackButton.show(); tg.BackButton.onClick(closeDetail); } catch (e) {} }
    }
  }

  function renderDealCard(purchase, listingId) {
    const card = document.getElementById('dealStatusCard');
    if (purchase.buyerConfirmed && purchase.sellerConfirmed) {
      card.innerHTML = `
        <div class="seller-avatar" style="background:var(--primary-tint);color:var(--primary)">✓</div>
        <div><div class="seller-name" style="color:var(--primary)">${t('dealConfirmedTitle')}</div>
        <div class="seller-sub">${t('dealConfirmedSub')}</div></div>`;
    } else if (purchase.buyerConfirmed) {
      card.innerHTML = `
        <div class="seller-avatar">⏳</div>
        <div style="flex:1"><div class="seller-name">${t('dealWaitSellerTitle')}</div>
        <div class="seller-sub">${t('dealWaitSellerSub')}</div></div>`;
    } else {
      card.innerHTML = `
        <div class="seller-avatar">🤝</div>
        <div style="flex:1">
          <div class="seller-name">${t('dealNotConfirmedTitle')}</div>
          <div class="seller-sub" style="margin-bottom:8px">${t('dealNotConfirmedSub')}</div>
          <button class="btn-secondary" id="confirmBuyer" style="margin-top:0;padding:8px;font-size:12.5px">${t('iBoughtBtn')}</button>
        </div>`;
      const buyerBtn = document.getElementById('confirmBuyer');
      if (buyerBtn) {
        buyerBtn.addEventListener('click', async () => {
          try {
            await api('POST', `/api/purchases/${listingId}/buyer-confirm`);
            haptic('medium');
            showToast(t('toastBuyerConfirmed'));
            openDetail(listingId, true);
          } catch (err) { showToast(err.message); }
        });
      }
    }
  }

  function renderReviewsList(reviews) {
    const wrap = document.getElementById('reviewsList');
    const empty = document.getElementById('reviewsEmpty');
    if (!reviews || reviews.length === 0) { wrap.innerHTML = ''; empty.style.display = 'block'; return; }
    empty.style.display = 'none';
    wrap.innerHTML = reviews.map(r => `
      <div class="seller-card" style="align-items:flex-start">
        <div class="seller-avatar">${escapeHtml((r.author || '?').charAt(0).toUpperCase())}</div>
        <div style="flex:1">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="seller-name">${escapeHtml(r.author)}</span><span>${starsHTML(r.rating)}</span>
          </div>
          <div style="font-size:13px;color:var(--ink-soft);margin-top:4px;line-height:1.5">${escapeHtml(r.text)}</div>
        </div>
        ${(MY_USER_ID && r.authorId === MY_USER_ID) ? `<button class="admin-del-btn" data-del-own-review="${r.id}">${DEL_ICON_SVG}</button>` : ''}
      </div>`).join('');
    wrap.querySelectorAll('[data-del-own-review]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!(await confirmAction(t('confirmDeleteReview')))) return;
        try {
          await api('DELETE', `/api/reviews/${btn.getAttribute('data-del-own-review')}`);
          showToast(t('toastReviewDeleted'));
          haptic('medium');
          openDetail(currentDetailId, true);
        } catch (err) { showToast(err.message); }
      });
    });
  }

  function updateReviewControls(l) {
    const addBtn = document.getElementById('addReviewBtn');
    const locked = document.getElementById('reviewLocked');
    if (l.isMine) {
      addBtn.style.display = 'none';
      locked.style.display = 'none';
      return;
    }
    const confirmed = !!(l.purchase && l.purchase.buyerConfirmed && l.purchase.sellerConfirmed);
    const canReview = !!(l.purchase && l.purchase.canReview);
    addBtn.style.display = canReview ? 'block' : 'none';
    locked.style.display = confirmed ? 'none' : 'block';
    if (!canReview) document.getElementById('reviewForm').style.display = 'none';
  }

  function resetReviewForm() {
    pickedStars = 0;
    reviewTargetBuyerId = null;
    document.getElementById('reviewForm').style.display = 'none';
    document.getElementById('reviewText').value = '';
    document.getElementById('reviewText').placeholder = t('reviewTextPh');
    renderStarPicker();
  }
  function openBuyerReviewForm(buyerId) {
    reviewTargetBuyerId = buyerId;
    pickedStars = 0;
    document.getElementById('reviewText').value = '';
    document.getElementById('reviewText').placeholder = t('reviewBuyerTextPh');
    renderStarPicker();
    const form = document.getElementById('reviewForm');
    form.style.display = 'block';
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function renderStarPicker() {
    const wrap = document.getElementById('starPicker');
    wrap.innerHTML = '';
    for (let i = 1; i <= 5; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = 'background:none;border:none;cursor:pointer;padding:2px;color:var(--gold)';
      b.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" fill="${i <= pickedStars ? 'var(--gold)' : 'none'}" stroke="var(--gold)" stroke-width="1.5"><path d="M12 3l2.8 5.9 6.4.8-4.7 4.5 1.2 6.4L12 17.8 6.3 20.6l1.2-6.4L2.8 9.7l6.4-.8z"/></svg>`;
      b.addEventListener('click', () => { pickedStars = i; renderStarPicker(); haptic('light'); });
      wrap.appendChild(b);
    }
  }
  document.getElementById('addReviewBtn').addEventListener('click', () => {
    reviewTargetBuyerId = null;
    document.getElementById('reviewText').placeholder = t('reviewTextPh');
    const form = document.getElementById('reviewForm');
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
  });
  document.getElementById('submitReview').addEventListener('click', async () => {
    const text = document.getElementById('reviewText').value.trim();
    if (!pickedStars) { showToast(t('toastNeedStars')); return; }
    if (!text) { showToast(t('toastNeedComment')); return; }
    if (!currentDetailId) return;
    try {
      const body = { listingId: currentDetailId, rating: pickedStars, text };
      if (reviewTargetBuyerId) body.buyerId = reviewTargetBuyerId;
      await api('POST', '/api/reviews', body);
      showToast(t('toastThanksReview'));
      haptic('medium');
      resetReviewForm();
      openDetail(currentDetailId, true);
    } catch (err) { showToast(err.message); }
  });

  function closeDetail() {
    if (tg && tg.BackButton) { try { tg.BackButton.hide(); } catch (e) {} }
    switchScreen('feed');
  }
  document.getElementById('backBtn').addEventListener('click', closeDetail);

  document.getElementById('contactBtn').addEventListener('click', async () => {
    haptic('medium');
    if (!currentDetailId) return;
    let l;
    try { l = await api('GET', `/api/listings/${currentDetailId}`); } catch (err) { showToast(err.message); return; }
    const seller = l.seller || {};
    const link = seller.username ? `https://t.me/${seller.username}` : null;
    if (!link) { showToast(t('toastNoSellerContact')); return; }
    if (tg && tg.openTelegramLink) { try { tg.openTelegramLink(link); return; } catch (e) {} }
    window.open(link, '_blank');
  });

  document.getElementById('detailDelBtn').addEventListener('click', async () => {
    if (!currentDetailId) return;
    try {
      await api('DELETE', `/api/listings/${currentDetailId}`);
      showToast(t('toastListingDeleted'));
      closeDetail();
      renderFeed(); renderFav(); renderProfile(); renderCategories();
    } catch (err) { showToast(err.message); }
  });

  document.getElementById('shareBtn').addEventListener('click', () => {
    if (!currentDetailData) return;
    haptic('light');
    const shareUrl = `${location.origin}${location.pathname}?listing=${currentDetailData.id}`;
    if (tg && tg.openTelegramLink) {
      try { tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(currentDetailData.title)}`); return; }
      catch (e) {}
    }
    if (navigator.share) { navigator.share({ title: currentDetailData.title, url: shareUrl }).catch(() => {}); return; }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl).then(() => showToast(t('toastLinkCopied'))).catch(() => showToast(shareUrl));
    } else {
      showToast(shareUrl);
    }
  });

  document.getElementById('editListingBtn').addEventListener('click', () => {
    if (!currentDetailData) return;
    haptic('light');
    openEditForm(currentDetailData);
  });

  // ---------- Report listing ----------
  const REPORT_REASONS = [
    { id: 'spam', key: 'reportReasonSpam' },
    { id: 'prohibited', key: 'reportReasonProhibited' },
    { id: 'fraud', key: 'reportReasonFraud' },
    { id: 'wrong_category', key: 'reportReasonWrongCategory' },
    { id: 'other', key: 'reportReasonOther' },
  ];
  let selectedReportReason = null;
  const reportOverlay = document.getElementById('reportSheetOverlay');
  reportOverlay.addEventListener('click', (e) => { if (e.target === reportOverlay) reportOverlay.classList.remove('open'); });
  function renderReportReasons() {
    const wrap = document.getElementById('reportReasons');
    wrap.innerHTML = REPORT_REASONS.map(r => `<div class="reason-option ${selectedReportReason === r.id ? 'active' : ''}" data-reason="${r.id}">${t(r.key)} ${selectedReportReason === r.id ? '✓' : ''}</div>`).join('');
    wrap.querySelectorAll('.reason-option').forEach(el => {
      el.addEventListener('click', () => { haptic('light'); selectedReportReason = el.getAttribute('data-reason'); renderReportReasons(); });
    });
  }
  document.getElementById('reportBtn').addEventListener('click', () => {
    if (!currentDetailData) return;
    if (!isInsideTelegram && !window.__devMode) { showToast(t('toastNeedTelegramAdd')); return; }
    haptic('light');
    selectedReportReason = null;
    document.getElementById('reportComment').value = '';
    renderReportReasons();
    reportOverlay.classList.add('open');
  });
  document.getElementById('submitReport').addEventListener('click', async () => {
    if (!selectedReportReason) { showToast(t('toastPickReason')); return; }
    if (!currentDetailData) return;
    try {
      await api('POST', '/api/reports', { listingId: currentDetailData.id, reason: selectedReportReason, comment: document.getElementById('reportComment').value.trim() });
      showToast(t('toastReportSent'));
      haptic('medium');
      reportOverlay.classList.remove('open');
    } catch (err) { showToast(err.message); }
  });

  // ---------- Add listing: photos ----------
  const MAX_PHOTOS = 6;
  let addPhotos = []; // { previewUrl, status: 'uploading'|'done'|'error', url }
  let editingListingId = null;
  let formCity = CITIES[0];
  function setFormCity(city) {
    formCity = city;
    document.getElementById('f-city-label').textContent = cityLabel(formCity);
  }
  let formCat = CATEGORIES[0].id;
  function setFormCat(id) {
    formCat = id;
    document.getElementById('f-cat-label').innerHTML = catIconEmoji(id) + '&nbsp;&nbsp;' + catName(id);
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('decode failed'));
        img.onload = () => {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) { height = Math.round(height * (maxDim / width)); width = maxDim; }
            else { width = Math.round(width * (maxDim / height)); height = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width; canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderPhotoStrip() {
    const strip = document.getElementById('photoStrip');
    let html = addPhotos.map((p, i) => `
      <div class="photo-thumb" data-idx="${i}">
        <img src="${p.previewUrl}" alt="">
        ${p.status === 'uploading' ? '<div class="spin-overlay"><div class="spin"></div></div>' : `<button type="button" class="rm-btn" data-rm="${i}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}
      </div>`).join('');
    if (addPhotos.length < MAX_PHOTOS) {
      html += `<button type="button" class="photo-add-tile" id="photoAddTile">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10.5" r="1.5"/><path d="M21 15l-5-5-9 9"/></svg>
        <span>${t('photoAdd')}</span>
      </button>`;
    }
    strip.innerHTML = html;
    const addTile = document.getElementById('photoAddTile');
    if (addTile) addTile.addEventListener('click', () => document.getElementById('photoInput').click());
    strip.querySelectorAll('[data-rm]').forEach(btn => {
      btn.addEventListener('click', () => {
        addPhotos.splice(Number(btn.getAttribute('data-rm')), 1);
        renderPhotoStrip();
        saveDraft();
      });
    });
  }

  document.getElementById('photoInput').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const room = MAX_PHOTOS - addPhotos.length;
    if (files.length > room) showToast(t('toastPhotoLimit'));
    for (const file of files.slice(0, room)) {
      let previewUrl;
      try { previewUrl = await compressImage(file); }
      catch (e2) { showToast(t('toastPhotoBad')); continue; }
      const entry = { previewUrl, status: 'uploading', url: null };
      addPhotos.push(entry);
      renderPhotoStrip();
      try {
        const res = await api('POST', '/api/uploads', { image: previewUrl });
        entry.status = 'done';
        entry.url = res.url;
      } catch (err) {
        addPhotos.splice(addPhotos.indexOf(entry), 1);
        showToast(err.message || t('toastPhotoBad'));
      }
      renderPhotoStrip();
      saveDraft();
    }
  });

  function fillSelect(sel, options, labelFn) {
    sel.innerHTML = options.map(o => `<option value="${o}">${labelFn ? labelFn(o) : o}</option>`).join('');
  }

  // ---------- Черновик нового объявления (localStorage, только для новых, не для редактирования) ----------
  const DRAFT_KEY = 'kupime_add_draft';
  function saveDraft() {
    if (editingListingId) return;
    const draft = {
      title: document.getElementById('f-title').value,
      price: document.getElementById('f-price').value,
      desc: document.getElementById('f-desc').value,
      cat: formCat,
      city: formCity,
      photos: addPhotos.filter(p => p.status === 'done').map(p => p.url),
    };
    const hasContent = draft.title || draft.price || draft.desc || draft.photos.length > 0;
    if (hasContent) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
  }
  function clearDraft() { localStorage.removeItem(DRAFT_KEY); }
  function loadDraftIfAny() {
    if (editingListingId) return;
    let draft;
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { draft = null; }
    if (!draft) return;
    document.getElementById('f-title').value = draft.title || '';
    document.getElementById('f-price').value = draft.price || '';
    document.getElementById('f-desc').value = draft.desc || '';
    if (draft.cat) setFormCat(draft.cat);
    if (draft.city) setFormCity(draft.city);
    if (Array.isArray(draft.photos) && draft.photos.length) {
      addPhotos = draft.photos.map((url) => ({ previewUrl: url, status: 'done', url }));
      renderPhotoStrip();
    }
    showToast(t('toastDraftRestored'));
  }
  ['f-title', 'f-price', 'f-desc'].forEach((id) => {
    document.getElementById(id).addEventListener('input', saveDraft);
  });

  function resetAddForm() {
    editingListingId = null;
    document.getElementById('f-title').value = '';
    document.getElementById('f-price').value = '';
    document.getElementById('f-desc').value = '';
    setFormCat(CATEGORIES[0].id);
    setFormCity(CITIES[0]);
    addPhotos = [];
    renderPhotoStrip();
    document.querySelector('#screen-add .section-title').textContent = t('addTitle');
    document.getElementById('submitAdd').textContent = t('submitAdd');
  }

  function openEditForm(l) {
    editingListingId = l.id;
    document.getElementById('f-title').value = l.title;
    setFormCat(l.cat);
    document.getElementById('f-price').value = l.price;
    setFormCity(l.city);
    document.getElementById('f-desc').value = l.desc;
    addPhotos = (l.photos || []).map((url) => ({ previewUrl: url, status: 'done', url }));
    renderPhotoStrip();
    document.querySelector('#screen-add .section-title').textContent = t('editTitle');
    document.getElementById('submitAdd').textContent = t('submitEdit');
    switchScreen('add');
  }

  // ---------- Form category picker ----------
  const formCatOverlay = document.getElementById('formCatSheetOverlay');
  document.getElementById('f-cat-btn').addEventListener('click', () => { renderFormCatList(); formCatOverlay.classList.add('open'); });
  formCatOverlay.addEventListener('click', (e) => { if (e.target === formCatOverlay) formCatOverlay.classList.remove('open'); });
  function renderFormCatList() {
    const list = document.getElementById('formCatList');
    list.innerHTML = allCategories().map(c => `
      <div class="cat-option ${c.custom ? '' : 'cat-' + c.id} ${c.id === formCat ? 'active' : ''}" data-cat="${c.id}">
        <div class="icon-wrap" style="width:32px;height:32px;font-size:15px">${c.icon}</div>
        <div class="nm">${catName(c.id)}</div>
        ${c.id === formCat ? '<svg class="check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 13l4 4L19 7"/></svg>' : ''}
      </div>`).join('');
    list.querySelectorAll('.cat-option').forEach(el => {
      el.addEventListener('click', () => {
        setFormCat(el.getAttribute('data-cat'));
        saveDraft();
        formCatOverlay.classList.remove('open');
        haptic('light');
      });
    });
  }

  // ---------- Form city picker ----------
  const formCityOverlay = document.getElementById('formCitySheetOverlay');
  document.getElementById('f-city-btn').addEventListener('click', () => { renderFormCityList(); formCityOverlay.classList.add('open'); });
  formCityOverlay.addEventListener('click', (e) => { if (e.target === formCityOverlay) formCityOverlay.classList.remove('open'); });
  function renderFormCityList() {
    const list = document.getElementById('formCityList');
    list.innerHTML = CITIES.map(c => `<div class="city-option ${c === formCity ? 'active' : ''}" data-city="${c}">${escapeHtml(cityLabel(c))} ${c === formCity ? '✓' : ''}</div>`).join('');
    list.querySelectorAll('.city-option').forEach(el => {
      el.addEventListener('click', () => {
        setFormCity(el.getAttribute('data-city'));
        saveDraft();
        formCityOverlay.classList.remove('open');
        haptic('light');
      });
    });
  }

  document.getElementById('submitAdd').addEventListener('click', async () => {
    if (!isInsideTelegram && !window.__devMode) { showToast(t('toastNeedTelegramAdd')); return; }
    if (addPhotos.some(p => p.status === 'uploading')) { showToast(t('toastPhotoUploading')); return; }
    const title = document.getElementById('f-title').value.trim();
    const cat = formCat;
    const price = document.getElementById('f-price').value;
    const city = formCity;
    const desc = document.getElementById('f-desc').value.trim();

    if (!title || price === '' || !city) { showToast(t('toastFillRequired')); haptic('rigid'); return; }

    try {
      const photos = addPhotos.filter(p => p.status === 'done').map(p => p.url);
      const editedId = editingListingId;
      if (editedId) {
        await api('PATCH', `/api/listings/${editedId}`, { title, cat, price: Number(price), city, desc, photos });
        showToast(t('toastListingUpdated'));
      } else {
        await api('POST', '/api/listings', { title, cat, price: Number(price), city, desc, photos });
        showToast(t('toastListingPublished'));
        clearDraft();
      }
      resetAddForm();
      renderFeed(); renderProfile(); renderCategories();
      haptic('medium');
      if (editedId) {
        switchScreen('detail', true);
        openDetail(editedId, true);
        if (tg && tg.BackButton) { try { tg.BackButton.show(); tg.BackButton.onClick(closeDetail); } catch (e) {} }
      } else {
        switchScreen('feed');
      }
    } catch (err) { showToast(err.message); }
  });

  // ---------- City sheet ----------
  const cityOverlay = document.getElementById('citySheetOverlay');
  document.getElementById('cityBtn').addEventListener('click', () => { renderCitySheet(); cityOverlay.classList.add('open'); });
  cityOverlay.addEventListener('click', (e) => { if (e.target === cityOverlay) cityOverlay.classList.remove('open'); });
  function renderCitySheet() {
    const list = document.getElementById('cityList');
    const allActive = !activeCity;
    let html = `<div class="city-option ${allActive ? 'active' : ''}" data-city="">${t('allMontenegro')} ${allActive ? '✓' : ''}</div>`;
    html += CITIES.map(c => `<div class="city-option ${c === activeCity ? 'active' : ''}" data-city="${c}">${escapeHtml(cityLabel(c))} ${c === activeCity ? '✓' : ''}</div>`).join('');
    list.innerHTML = html;
    list.querySelectorAll('.city-option').forEach(el => {
      el.addEventListener('click', () => {
        activeCity = el.getAttribute('data-city') || null;
        document.getElementById('cityLabel').textContent = cityLabel(activeCity);
        cityOverlay.classList.remove('open');
        haptic('light');
        renderFeed(); renderCategories();
      });
    });
  }

  // ---------- Filter sheet ----------
  const SORT_OPTIONS = [
    { id: 'default', key: 'sortDefault' },
    { id: 'newest', key: 'sortNewest' },
    { id: 'price_asc', key: 'sortPriceAsc' },
    { id: 'price_desc', key: 'sortPriceDesc' }
  ];
  const filterOverlay = document.getElementById('filterSheetOverlay');
  const openFiltersBtn = document.getElementById('openFilters');
  function openFilterSheet() {
    renderSortOptions();
    document.getElementById('priceFrom').value = priceMin !== null ? priceMin : '';
    document.getElementById('priceTo').value = priceMax !== null ? priceMax : '';
    filterOverlay.classList.add('open');
  }
  if (openFiltersBtn) openFiltersBtn.addEventListener('click', (e) => { e.preventDefault(); haptic('light'); openFilterSheet(); });
  filterOverlay.addEventListener('click', (e) => { if (e.target === filterOverlay) filterOverlay.classList.remove('open'); });
  function renderSortOptions() {
    const wrap = document.getElementById('sortOptions');
    wrap.innerHTML = SORT_OPTIONS.map(o => `<div class="city-option ${o.id === sortMode ? 'active' : ''}" data-sort="${o.id}">${t(o.key)} ${o.id === sortMode ? '✓' : ''}</div>`).join('');
    wrap.querySelectorAll('.city-option').forEach(el => {
      el.addEventListener('click', () => { haptic('light'); sortMode = el.getAttribute('data-sort'); renderSortOptions(); });
    });
  }
  document.getElementById('applyFilters').addEventListener('click', () => {
    const from = document.getElementById('priceFrom').value;
    const to = document.getElementById('priceTo').value;
    const min = from !== '' ? Number(from) : null;
    const max = to !== '' ? Number(to) : null;
    if (min !== null && max !== null && min > max) { showToast(t('toastFromGtTo')); return; }
    priceMin = min; priceMax = max;
    filterOverlay.classList.remove('open');
    updateFilterIndicator();
    renderFeed();
    haptic('medium');
    showToast(t('toastFiltersApplied'));
  });
  document.getElementById('resetFilters').addEventListener('click', () => {
    sortMode = 'default'; priceMin = null; priceMax = null;
    document.getElementById('priceFrom').value = ''; document.getElementById('priceTo').value = '';
    renderSortOptions(); updateFilterIndicator(); renderFeed();
    filterOverlay.classList.remove('open');
    showToast(t('toastFiltersReset'));
  });

  // ---------- Search ----------
  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    document.getElementById('clearSearch').style.display = searchQuery ? 'flex' : 'none';
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(renderFeed, 300);
  });
  document.getElementById('clearSearch').addEventListener('click', () => {
    haptic('light');
    searchQuery = '';
    const input = document.getElementById('searchInput');
    input.value = '';
    input.focus();
    document.getElementById('clearSearch').style.display = 'none';
    renderFeed();
  });

  // ---------- Tab navigation ----------
  const HIDE_SEARCH_ON = ['profile', 'categories', 'admin', 'settings'];
  function switchScreen(name, isDetail) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('screen-' + name).classList.add('active');
    document.getElementById('searchWrap').style.display = HIDE_SEARCH_ON.includes(name) ? 'none' : 'block';
    if (!isDetail) {
      document.querySelectorAll('.tabbar > button, .tabbar .add-btn').forEach(b => b.classList.remove('active'));
      const btn = document.querySelector('.tabbar button[data-screen="' + name + '"]');
      if (btn) btn.classList.add('active');
      if (tg && tg.BackButton) { try { tg.BackButton.hide(); } catch (e) {} }
    }
    document.getElementById('screens').scrollTop = 0;
  }
  document.querySelectorAll('.tabbar button[data-screen]').forEach(btn => {
    btn.addEventListener('click', () => {
      haptic('light');
      const target = btn.getAttribute('data-screen');
      if (target === 'add') { resetAddForm(); loadDraftIfAny(); }
      switchScreen(target);
      if (target === 'categories') renderCategories();
      if (target === 'fav') renderFav();
      if (target === 'profile') renderProfile();
    });
  });

  // ---------- Admin panel ----------
  let adminTab = 'listings';
  let adminSearchDebounce = null;

  function confirmAction(message) {
    return new Promise((resolve) => {
      if (tg && tg.showConfirm) {
        try { tg.showConfirm(message, (ok) => resolve(!!ok)); return; }
        catch (e) {}
      }
      resolve(window.confirm(message));
    });
  }

  async function openAdmin() {
    switchScreen('admin', true);
    if (tg && tg.BackButton) { try { tg.BackButton.show(); tg.BackButton.onClick(closeAdmin); } catch (e) {} }
    renderAdminOverview();
    renderAdminTab();
  }

  function closeAdmin() {
    if (tg && tg.BackButton) { try { tg.BackButton.hide(); } catch (e) {} }
    switchScreen('profile');
    renderProfile();
  }

  async function renderAdminOverview() {
    try {
      const data = await api('GET', '/api/admin/overview');
      document.getElementById('admStatListings').textContent = data.listingsCount;
      document.getElementById('admStatUsers').textContent = data.usersCount;
      document.getElementById('admStatReviews').textContent = data.reviewsCount;
      document.getElementById('admStatPending').textContent = data.pendingDealsCount;
      document.getElementById('admStatReports').textContent = data.reportsCount;
      document.getElementById('admStatOnline').textContent = data.onlineCount;
    } catch (err) { showToast(err.message); }
  }

  function renderAdminTab() {
    if (adminTab === 'listings') return renderAdminListings();
    if (adminTab === 'reviews') return renderAdminReviews();
    if (adminTab === 'users') return renderAdminUsers();
    if (adminTab === 'banned') return renderAdminBanned();
    if (adminTab === 'muted') return renderAdminMuted();
    if (adminTab === 'reports') return renderAdminReports();
    if (adminTab === 'ads') return renderAdminAds();
    if (adminTab === 'cats') return renderAdminCats();
    if (adminTab === 'notices') return renderAdminNotices();
    if (adminTab === 'log') return renderAdminLog();
  }

  async function renderAdminListings() {
    const list = document.getElementById('adminListingsList');
    const empty = document.getElementById('adminListingsEmpty');
    const q = document.getElementById('adminListingSearch').value.trim();
    try {
      const data = await api('GET', '/api/admin/listings' + (q ? '?q=' + encodeURIComponent(q) : ''));
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(l => `
        <div class="admin-row" data-id="${l.id}">
          <div class="thumb-sm">${l.photo ? `<img src="${l.photo}" alt="">` : (catIconEmoji(l.cat))}</div>
          <div class="info">
            <div class="t">${l.promoted ? '⚡ ' : ''}${escapeHtml(l.title)}</div>
            <div class="sub">${fmtPrice(l.price)} · ${escapeHtml(cityLabel(l.city))} · ${formatRelativeTime(l.createdAt)}</div>
            <div class="sub">${t('admSellerLabel')}: <b>${escapeHtml(l.sellerName)}</b>${l.sellerUsername ? ' (@' + escapeHtml(l.sellerUsername) + ')' : ''}</div>
            <div style="margin-top:8px">
              <button class="btn-secondary" style="margin:0;padding:7px 10px;font-size:11.5px" data-toggle-promote="${l.id}" data-promoted="${l.promoted ? '1' : ''}">${l.promoted ? t('admUnpromoteBtn') : t('admPromoteBtn')}</button>
            </div>
          </div>
          <button class="admin-del-btn" data-admin-del-listing="${l.id}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m-9 0 1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/></svg>
          </button>
        </div>`).join('');
      list.querySelectorAll('[data-toggle-promote]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-toggle-promote');
          const isPromoted = !!btn.getAttribute('data-promoted');
          if (!(await confirmAction(t(isPromoted ? 'confirmUnpromote' : 'confirmPromote')))) return;
          try {
            await api('POST', `/api/admin/listings/${id}/${isPromoted ? 'unpromote' : 'promote'}`);
            showToast(t(isPromoted ? 'toastUnpromoted' : 'toastPromoted'));
            haptic('medium');
            renderAdminListings(); renderFeed();
          } catch (err) { showToast(err.message); }
        });
      });
      list.querySelectorAll('[data-admin-del-listing]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-admin-del-listing');
          if (!(await confirmAction(t('confirmDeleteListing')))) return;
          try {
            await api('DELETE', `/api/admin/listings/${id}`);
            showToast(t('toastListingDeletedAdmin'));
            haptic('medium');
            renderAdminListings(); renderAdminOverview();
          } catch (err) { showToast(err.message); }
        });
      });
    } catch (err) { showToast(err.message); }
  }

  async function renderAdminReviews() {
    const list = document.getElementById('adminReviewsList');
    const empty = document.getElementById('adminReviewsEmpty');
    try {
      const data = await api('GET', '/api/admin/reviews');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(r => `
        <div class="admin-row" data-id="${r.id}">
          <div class="thumb-sm">💬</div>
          <div class="info">
            <div class="t">${escapeHtml(r.author)} ${starsHTML(r.rating)}</div>
            <div class="sub">${t('admAboutListing')}: <b>${escapeHtml(r.listingTitle)}</b> · ${formatRelativeTime(r.createdAt)}</div>
            <div class="txt">${escapeHtml(r.text)}</div>
          </div>
          <button class="admin-del-btn" data-admin-del-review="${r.id}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m-9 0 1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/></svg>
          </button>
        </div>`).join('');
      list.querySelectorAll('[data-admin-del-review]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-admin-del-review');
          if (!(await confirmAction(t('confirmDeleteReview')))) return;
          try {
            await api('DELETE', `/api/admin/reviews/${id}`);
            showToast(t('toastReviewDeleted'));
            haptic('medium');
            renderAdminReviews(); renderAdminOverview();
          } catch (err) { showToast(err.message); }
        });
      });
    } catch (err) { showToast(err.message); }
  }

  async function renderAdminUsers() {
    document.getElementById('adminUsersListWrap').style.display = 'block';
    document.getElementById('adminUserDetail').style.display = 'none';
    const list = document.getElementById('adminUsersList');
    const empty = document.getElementById('adminUsersEmpty');
    try {
      const data = await api('GET', '/api/admin/users');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(u => `
        <div class="admin-userrow" style="cursor:pointer" data-open-user="${escapeHtml(u.id)}">
          <div class="av" style="position:relative">${escapeHtml((u.name || '?').charAt(0).toUpperCase())}${u.online ? '<span style="position:absolute;right:-1px;bottom:-1px;width:9px;height:9px;border-radius:50%;background:#3BC172;border:2px solid var(--surface)" title="' + escapeHtml(t('admOnlineTag')) + '"></span>' : ''}</div>
          <div class="info">
            <div class="t">${escapeHtml(u.name)}${u.banned ? ' 🚫' : ''}${u.muted ? ' 🔇' : ''}</div>
            <div class="sub">${u.username ? '@' + escapeHtml(u.username) : t('admNoUsername')}</div>
          </div>
          <div class="count">${tf('admListingsCount', u.listingsCount)}</div>
        </div>`).join('');
      list.querySelectorAll('[data-open-user]').forEach(row => {
        row.addEventListener('click', () => { haptic('light'); openAdminUserDetail(row.getAttribute('data-open-user')); });
      });
    } catch (err) { showToast(err.message); }
  }

  async function openAdminUserDetail(uid) {
    document.getElementById('adminUsersListWrap').style.display = 'none';
    const detail = document.getElementById('adminUserDetail');
    detail.style.display = 'block';
    const head = document.getElementById('adminUserDetailHead');
    const listingsEl = document.getElementById('adminUserDetailListings');
    head.innerHTML = ''; listingsEl.innerHTML = '';
    try {
      const u = await api('GET', `/api/admin/users/${uid}`);
      head.innerHTML = `
        <div class="admin-userrow">
          <div class="av" style="position:relative">${escapeHtml((u.name || '?').charAt(0).toUpperCase())}${u.online ? '<span style="position:absolute;right:-1px;bottom:-1px;width:9px;height:9px;border-radius:50%;background:#3BC172;border:2px solid var(--surface)" title="' + escapeHtml(t('admOnlineTag')) + '"></span>' : ''}</div>
          <div class="info">
            <div class="t">${escapeHtml(u.name)}${u.banned ? ' 🚫' : ''}${u.muted ? ' 🔇' : ''}${u.online ? ' · <span style="color:#3BC172">' + escapeHtml(t('admOnlineTag')) + '</span>' : ''}</div>
            <div class="sub">${u.username ? '@' + escapeHtml(u.username) : t('admNoUsername')}</div>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-secondary" style="margin:0;padding:8px 12px;font-size:12px" id="udBanBtn">${u.banned ? t('admUnbanBtn') : t('admBanBtn')}</button>
          <button class="btn-secondary" style="margin:0;padding:8px 12px;font-size:12px" id="udMuteBtn">${u.muted ? t('admUnmuteBtn') : t('admMuteBtn')}</button>
        </div>
        <div class="section-title" style="margin-top:16px">${t('admUserListingsTitle')}</div>`;
      if (u.listings.length === 0) {
        listingsEl.innerHTML = `<div class="empty-state"><p>${t('admUserNoListings')}</p></div>`;
      } else {
        listingsEl.innerHTML = u.listings.map(l => `
          <div class="admin-row" data-id="${l.id}">
            <div class="thumb-sm">${l.photo ? `<img src="${l.photo}" alt="">` : (catIconEmoji(l.cat))}</div>
            <div class="info">
              <div class="t">${escapeHtml(l.title)}</div>
              <div class="sub">${fmtPrice(l.price)} · ${escapeHtml(cityLabel(l.city))} · ${formatRelativeTime(l.createdAt)}</div>
            </div>
            <button class="admin-del-btn" data-admin-del-listing="${l.id}">${DEL_ICON_SVG}</button>
          </div>`).join('');
        listingsEl.querySelectorAll('[data-admin-del-listing]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-admin-del-listing');
            if (!(await confirmAction(t('confirmDeleteListing')))) return;
            try {
              await api('DELETE', `/api/admin/listings/${id}`);
              showToast(t('toastListingDeletedAdmin'));
              haptic('medium');
              renderAdminOverview();
              openAdminUserDetail(uid);
            } catch (err) { showToast(err.message); }
          });
        });
      }
      document.getElementById('udBanBtn').addEventListener('click', async () => {
        try {
          if (u.banned) {
            if (!(await confirmAction(t('confirmUnban')))) return;
            await api('POST', `/api/admin/users/${uid}/unban`);
            showToast(t('toastUserUnbanned'));
          } else {
            if (!(await confirmAction(t('confirmBanUser')))) return;
            await api('POST', `/api/admin/users/${uid}/ban`, {});
            showToast(t('toastUserBanned'));
          }
          haptic('medium');
          renderAdminOverview();
          openAdminUserDetail(uid);
        } catch (err) { showToast(err.message); }
      });
      document.getElementById('udMuteBtn').addEventListener('click', async () => {
        try {
          if (u.muted) {
            if (!(await confirmAction(t('confirmUnmuteUser')))) return;
            await api('POST', `/api/admin/users/${uid}/unmute`);
            showToast(t('toastUserUnmuted'));
          } else {
            if (!(await confirmAction(t('confirmMuteUser')))) return;
            await api('POST', `/api/admin/users/${uid}/mute`, {});
            showToast(t('toastUserMuted'));
          }
          haptic('medium');
          openAdminUserDetail(uid);
        } catch (err) { showToast(err.message); }
      });
    } catch (err) { showToast(err.message); }
  }

  document.getElementById('adminUserDetailBack').addEventListener('click', () => { renderAdminUsers(); });

  async function renderAdminBanned() {
    const list = document.getElementById('adminBannedList');
    const empty = document.getElementById('adminBannedEmpty');
    try {
      const data = await api('GET', '/api/admin/banned');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(b => `
        <div class="admin-row" style="cursor:pointer" data-uid="${escapeHtml(b.userId)}">
          <div class="thumb-sm">🚫</div>
          <div class="info">
            <div class="t">${escapeHtml(b.name)}${b.username ? ' (@' + escapeHtml(b.username) + ')' : ''}</div>
            <div class="sub">${escapeHtml(b.reason || '')}</div>
            <div class="sub">${formatRelativeTime(b.bannedAt)}</div>
          </div>
          <button class="btn-secondary" style="margin:0;padding:8px 12px;font-size:12px;white-space:nowrap" data-unban="${escapeHtml(b.userId)}">${t('admUnbanBtn')}</button>
        </div>`).join('');
      list.querySelectorAll('.admin-row[data-uid]').forEach(row => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('[data-unban]')) return;
          haptic('light');
          switchAdminTab('users');
          openAdminUserDetail(row.getAttribute('data-uid'));
        });
      });
      list.querySelectorAll('[data-unban]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const uid = btn.getAttribute('data-unban');
          if (!(await confirmAction(t('confirmUnban')))) return;
          try {
            await api('POST', `/api/admin/users/${uid}/unban`);
            showToast(t('toastUserUnbanned'));
            haptic('medium');
            renderAdminBanned(); renderAdminOverview();
          } catch (err) { showToast(err.message); }
        });
      });
    } catch (err) { showToast(err.message); }
  }

  async function renderAdminMuted() {
    const list = document.getElementById('adminMutedList');
    const empty = document.getElementById('adminMutedEmpty');
    try {
      const data = await api('GET', '/api/admin/muted');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(m => `
        <div class="admin-row" style="cursor:pointer" data-uid="${escapeHtml(m.userId)}">
          <div class="thumb-sm">🔇</div>
          <div class="info">
            <div class="t">${escapeHtml(m.name)}${m.username ? ' (@' + escapeHtml(m.username) + ')' : ''}</div>
            <div class="sub">${escapeHtml(m.reason || '')}</div>
            <div class="sub">${formatRelativeTime(m.mutedAt)}</div>
          </div>
          <button class="btn-secondary" style="margin:0;padding:8px 12px;font-size:12px;white-space:nowrap" data-unmute="${escapeHtml(m.userId)}">${t('admUnmuteBtn')}</button>
        </div>`).join('');
      list.querySelectorAll('.admin-row[data-uid]').forEach(row => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('[data-unmute]')) return;
          haptic('light');
          switchAdminTab('users');
          openAdminUserDetail(row.getAttribute('data-uid'));
        });
      });
      list.querySelectorAll('[data-unmute]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const uid = btn.getAttribute('data-unmute');
          if (!(await confirmAction(t('confirmUnmuteUser')))) return;
          try {
            await api('POST', `/api/admin/users/${uid}/unmute`);
            showToast(t('toastUserUnmuted'));
            haptic('medium');
            renderAdminMuted();
          } catch (err) { showToast(err.message); }
        });
      });
    } catch (err) { showToast(err.message); }
  }

  const LOG_ACTION_KEYS = {
    ban: 'logActionBan', unban: 'logActionUnban', mute: 'logActionMute', unmute: 'logActionUnmute',
    delete_listing: 'logActionDeleteListing', delete_review: 'logActionDeleteReview',
    promote: 'logActionPromote', unpromote: 'logActionUnpromote',
  };

  async function renderAdminLog() {
    const list = document.getElementById('adminLogList');
    const empty = document.getElementById('adminLogEmpty');
    try {
      const data = await api('GET', '/api/admin/log');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(l => `
        <div class="admin-row">
          <div class="thumb-sm">📜</div>
          <div class="info">
            <div class="t">${escapeHtml(l.adminName)} ${t(LOG_ACTION_KEYS[l.action] || l.action)}</div>
            ${l.targetLabel ? `<div class="sub">${escapeHtml(l.targetLabel)}</div>` : ''}
            <div class="sub">${formatRelativeTime(l.createdAt)}</div>
          </div>
        </div>`).join('');
    } catch (err) { showToast(err.message); }
  }

  const REASON_KEYS = { spam: 'reportReasonSpam', prohibited: 'reportReasonProhibited', fraud: 'reportReasonFraud', wrong_category: 'reportReasonWrongCategory', other: 'reportReasonOther' };

  async function renderAdminReports() {
    const list = document.getElementById('adminReportsList');
    const empty = document.getElementById('adminReportsEmpty');
    try {
      const data = await api('GET', '/api/admin/reports');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(r => `
        <div class="admin-row" data-id="${r.id}">
          <div class="thumb-sm">🚩</div>
          <div class="info">
            <div class="t">${escapeHtml(r.listingTitle)}</div>
            <div class="sub">${t('admReporterLabel')}: <b>${escapeHtml(r.reporterName)}</b> · ${formatRelativeTime(r.createdAt)}</div>
            <div class="sub">${t('admReasonLabel')}: <b>${t(REASON_KEYS[r.reason] || 'reportReasonOther')}</b></div>
            ${r.comment ? `<div class="txt">${escapeHtml(r.comment)}</div>` : ''}
            <div style="display:flex;gap:8px;margin-top:8px">
              <button class="btn-secondary" style="margin:0;padding:7px 10px;font-size:11.5px" data-dismiss-report="${r.id}">${t('admDismissBtn')}</button>
              ${r.listingExists ? `<button class="btn-secondary" style="margin:0;padding:7px 10px;font-size:11.5px;color:var(--danger);border-color:var(--danger)" data-del-reported="${r.listingId}" data-report-id="${r.id}">${t('deleteListingBtn')}</button>` : ''}
            </div>
          </div>
        </div>`).join('');
      list.querySelectorAll('[data-dismiss-report]').forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            await api('DELETE', `/api/admin/reports/${btn.getAttribute('data-dismiss-report')}`);
            showToast(t('toastReportDismissed'));
            haptic('medium');
            renderAdminReports(); renderAdminOverview();
          } catch (err) { showToast(err.message); }
        });
      });
      list.querySelectorAll('[data-del-reported]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!(await confirmAction(t('confirmDeleteListing')))) return;
          try {
            await api('DELETE', `/api/admin/listings/${btn.getAttribute('data-del-reported')}`);
            await api('DELETE', `/api/admin/reports/${btn.getAttribute('data-report-id')}`);
            showToast(t('toastListingDeletedAdmin'));
            haptic('medium');
            renderAdminReports(); renderAdminOverview();
          } catch (err) { showToast(err.message); }
        });
      });
    } catch (err) { showToast(err.message); }
  }

  // ---------- Admin: ads ----------
  let adSelectedPhoto = null;

  function renderAdPhotoStrip() {
    const strip = document.getElementById('adPhotoStrip');
    if (adSelectedPhoto) {
      strip.innerHTML = `<div class="photo-thumb">
        <img src="${adSelectedPhoto.previewUrl}" alt="">
        ${adSelectedPhoto.status === 'uploading' ? '<div class="spin-overlay"><div class="spin"></div></div>' : '<button type="button" class="rm-btn" id="adPhotoRemove"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'}
      </div>`;
      const rm = document.getElementById('adPhotoRemove');
      if (rm) rm.addEventListener('click', () => { adSelectedPhoto = null; renderAdPhotoStrip(); });
    } else {
      strip.innerHTML = `<button type="button" class="photo-add-tile" id="adPhotoAddTile">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10.5" r="1.5"/><path d="M21 15l-5-5-9 9"/></svg>
        <span>${t('photoAdd')}</span>
      </button>`;
      const addTile = document.getElementById('adPhotoAddTile');
      if (addTile) addTile.addEventListener('click', () => document.getElementById('adPhotoInput').click());
    }
  }

  document.getElementById('adPhotoInput').addEventListener('change', async (e) => {
    const file = (e.target.files || [])[0];
    e.target.value = '';
    if (!file) return;
    let previewUrl;
    try { previewUrl = await compressImage(file); } catch (e2) { showToast(t('toastPhotoBad')); return; }
    adSelectedPhoto = { previewUrl, status: 'uploading', url: null };
    renderAdPhotoStrip();
    try {
      const res = await api('POST', '/api/uploads', { image: previewUrl });
      adSelectedPhoto.status = 'done';
      adSelectedPhoto.url = res.url;
    } catch (err) {
      adSelectedPhoto = null;
      showToast(err.message || t('toastPhotoBad'));
    }
    renderAdPhotoStrip();
  });

  document.getElementById('adSubmitBtn').addEventListener('click', async () => {
    const link = document.getElementById('adLinkInput').value.trim();
    if (!adSelectedPhoto || adSelectedPhoto.status !== 'done') { showToast(t('toastAdNeedPhoto')); return; }
    if (!link) { showToast(t('toastAdNeedLink')); return; }
    try {
      await api('POST', '/api/admin/ads', { imageUrl: adSelectedPhoto.url, linkUrl: link });
      showToast(t('toastAdAdded'));
      haptic('medium');
      adSelectedPhoto = null;
      document.getElementById('adLinkInput').value = '';
      renderAdPhotoStrip();
      renderAdminAds();
    } catch (err) { showToast(err.message); }
  });

  async function renderAdminAds() {
    if (!adSelectedPhoto) renderAdPhotoStrip();
    const list = document.getElementById('adminAdsList');
    const empty = document.getElementById('adminAdsEmpty');
    try {
      const data = await api('GET', '/api/admin/ads');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      list.innerHTML = data.items.map(a => `
        <div class="admin-row" data-id="${a.id}">
          <div class="thumb-sm"><img src="${a.imageUrl}" alt=""></div>
          <div class="info">
            <div class="t" style="word-break:break-all">${escapeHtml(a.linkUrl)}</div>
            <div class="sub">${formatRelativeTime(a.createdAt)}</div>
          </div>
          <button class="admin-del-btn" data-del-ad="${a.id}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m-9 0 1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/></svg>
          </button>
        </div>`).join('');
      list.querySelectorAll('[data-del-ad]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!(await confirmAction(t('confirmDeleteAd')))) return;
          try {
            await api('DELETE', `/api/admin/ads/${btn.getAttribute('data-del-ad')}`);
            showToast(t('toastAdDeleted'));
            haptic('medium');
            renderAdminAds();
            renderAdBanner();
          } catch (err) { showToast(err.message); }
        });
      });
    } catch (err) { showToast(err.message); }
  }

  // ---------- Admin: categories ----------
  let editingCatId = null;
  function cancelCatEdit() {
    editingCatId = null;
    const idInput = document.getElementById('catIdInput');
    idInput.value = ''; idInput.disabled = false;
    document.getElementById('catNameInput').value = '';
    document.getElementById('catIconInput').value = '';
    document.getElementById('catSubmitBtn').textContent = t('catAddBtn');
    document.getElementById('catCancelEditBtn').style.display = 'none';
  }
  function startCatEdit(catId) {
    editingCatId = catId;
    const idInput = document.getElementById('catIdInput');
    idInput.value = catId; idInput.disabled = true;
    document.getElementById('catNameInput').value = catNameRaw(catId);
    document.getElementById('catIconInput').value = catIconRaw(catId);
    document.getElementById('catSubmitBtn').textContent = t('catSaveBtn');
    document.getElementById('catCancelEditBtn').style.display = 'inline-block';
  }
  document.getElementById('catCancelEditBtn').addEventListener('click', cancelCatEdit);
  document.getElementById('catSubmitBtn').addEventListener('click', async () => {
    const name = document.getElementById('catNameInput').value.trim();
    const icon = document.getElementById('catIconInput').value.trim();
    if (editingCatId) {
      if (!name || !icon) { showToast(t('toastCatNeedFields')); return; }
      try {
        await api('PATCH', `/api/admin/categories/${editingCatId}`, { name, icon });
        showToast(t('toastCatSaved'));
        haptic('medium');
        cancelCatEdit();
        await fetchCustomCategories();
        renderAdminCats();
        renderChips(); renderCategories();
      } catch (err) { showToast(err.message); }
      return;
    }
    const id = document.getElementById('catIdInput').value.trim().toLowerCase();
    if (!id || !name || !icon) { showToast(t('toastCatNeedFields')); return; }
    try {
      await api('POST', '/api/admin/categories', { id, name, icon });
      showToast(t('toastCatAdded'));
      haptic('medium');
      document.getElementById('catIdInput').value = '';
      document.getElementById('catNameInput').value = '';
      document.getElementById('catIconInput').value = '';
      await fetchCustomCategories();
      renderAdminCats();
      renderChips(); renderCategories();
    } catch (err) { showToast(err.message); }
  });

  const DEL_ICON_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m-9 0 1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/></svg>';

  async function renderAdminCats() {
    const list = document.getElementById('adminCatsList');
    const cats = allCategories();
    list.innerHTML = cats.map(c => {
      const builtIn = isBuiltInCat(c.id);
      const overridden = builtIn && !!CATEGORY_OVERRIDES[c.id];
      const iconHtml = c.custom ? `<span style="font-size:20px">${escapeHtml(c.icon)}</span>` : c.icon;
      const rightBtns = builtIn
        ? (overridden ? `<button class="admin-del-btn" data-reset-cat="${c.id}">↺</button>` : '')
        : `<button class="admin-del-btn" data-del-cat="${c.id}">${DEL_ICON_SVG}</button>`;
      return `
      <div class="admin-row" data-id="${c.id}">
        <div class="thumb-sm">${iconHtml}</div>
        <div class="info">
          <div class="t">${catName(c.id)}</div>
          <div class="sub">${escapeHtml(c.id)}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn-secondary" style="margin:0;padding:7px 10px;font-size:11.5px" data-edit-cat="${c.id}">${t('admEditBtn')}</button>
          ${rightBtns}
        </div>
      </div>`;
    }).join('');
    list.querySelectorAll('[data-edit-cat]').forEach(btn => {
      btn.addEventListener('click', () => { startCatEdit(btn.getAttribute('data-edit-cat')); haptic('light'); });
    });
    list.querySelectorAll('[data-del-cat]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!(await confirmAction(t('confirmDeleteCat')))) return;
        try {
          await api('DELETE', `/api/admin/categories/${btn.getAttribute('data-del-cat')}`);
          showToast(t('toastCatDeleted'));
          haptic('medium');
          await fetchCustomCategories();
          renderAdminCats();
          renderChips(); renderCategories();
        } catch (err) { showToast(err.message); }
      });
    });
    list.querySelectorAll('[data-reset-cat]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!(await confirmAction(t('confirmResetCat')))) return;
        try {
          await api('DELETE', `/api/admin/categories/${btn.getAttribute('data-reset-cat')}`);
          showToast(t('toastCatReset'));
          haptic('medium');
          await fetchCustomCategories();
          renderAdminCats();
          renderChips(); renderCategories();
        } catch (err) { showToast(err.message); }
      });
    });
  }

  // ---------- Admin: pinned site notices ----------
  function populateNoticeCategorySelect() {
    const sel = document.getElementById('noticeCategoryInput');
    sel.innerHTML = allCategories().map((c) => `<option value="${escapeHtml(c.id)}">${catName(c.id)}</option>`).join('');
  }
  function updateNoticeCategoryFieldVisibility() {
    const scope = document.getElementById('noticeScopeInput').value;
    document.getElementById('noticeCategoryField').style.display = scope === 'feed' ? 'none' : 'block';
  }
  document.getElementById('noticeScopeInput').addEventListener('change', updateNoticeCategoryFieldVisibility);
  document.getElementById('noticeSubmitBtn').addEventListener('click', async () => {
    const text = document.getElementById('noticeTextInput').value.trim();
    const scope = document.getElementById('noticeScopeInput').value;
    const categoryId = document.getElementById('noticeCategoryInput').value;
    const days = parseInt(document.getElementById('noticeDaysInput').value, 10) || 0;
    if (!text) { showToast(t('toastNoticeNeedFields')); return; }
    try {
      await api('POST', '/api/admin/notices', { text, scope, categoryId, days });
      showToast(t('toastNoticeAdded'));
      haptic('medium');
      document.getElementById('noticeTextInput').value = '';
      document.getElementById('noticeDaysInput').value = '0';
      renderAdminNotices();
      await fetchNotices();
      renderPinnedNotice();
    } catch (err) { showToast(err.message); }
  });

  async function renderAdminNotices() {
    populateNoticeCategorySelect();
    updateNoticeCategoryFieldVisibility();
    const list = document.getElementById('adminNoticesList');
    const empty = document.getElementById('adminNoticesEmpty');
    try {
      const data = await api('GET', '/api/admin/notices');
      if (data.items.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
      empty.style.display = 'none';
      const scopeLabel = { feed: t('noticeScopeFeed'), category: t('noticeScopeCategory'), both: t('noticeScopeBoth') };
      list.innerHTML = data.items.map(n => `
        <div class="admin-row" data-id="${n.id}">
          <div class="thumb-sm">📌</div>
          <div class="info">
            <div class="txt">${escapeHtml(n.text)}</div>
            <div class="sub">${scopeLabel[n.scope] || n.scope}${n.categoryId ? ' · ' + catName(n.categoryId) : ''} · ${formatRelativeTime(n.createdAt)}</div>
          </div>
          <button class="admin-del-btn" data-del-notice="${n.id}">${DEL_ICON_SVG}</button>
        </div>`).join('');
      list.querySelectorAll('[data-del-notice]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!(await confirmAction(t('confirmDeleteNotice')))) return;
          try {
            await api('DELETE', `/api/admin/notices/${btn.getAttribute('data-del-notice')}`);
            showToast(t('toastNoticeDeleted'));
            haptic('medium');
            renderAdminNotices();
            await fetchNotices();
            renderPinnedNotice();
          } catch (err) { showToast(err.message); }
        });
      });
    } catch (err) { showToast(err.message); }
  }

  function switchAdminTab(tab) {
    adminTab = tab;
    document.querySelectorAll('#adminTabs .chip').forEach(c => c.classList.toggle('active', c.getAttribute('data-admtab') === tab));
    ['listings', 'reviews', 'users', 'banned', 'muted', 'reports', 'ads', 'cats', 'notices', 'log'].forEach(t => {
      document.getElementById('adminPane-' + t).style.display = t === tab ? 'block' : 'none';
    });
  }

  document.getElementById('adminEntryBtn').addEventListener('click', () => { haptic('light'); openAdmin(); });
  document.getElementById('adminBackBtn').addEventListener('click', closeAdmin);
  document.getElementById('adminTabs').querySelectorAll('.chip').forEach(el => {
    el.addEventListener('click', () => {
      haptic('light');
      switchAdminTab(el.getAttribute('data-admtab'));
      renderAdminTab();
    });
  });
  document.getElementById('adminListingSearch').addEventListener('input', () => {
    clearTimeout(adminSearchDebounce);
    adminSearchDebounce = setTimeout(renderAdminListings, 300);
  });

  // ---------- Settings ----------
  const LANGS = [
    { id: 'ru', label: 'Русский' },
    { id: 'en', label: 'English' },
    { id: 'me', label: 'Crnogorski' },
  ];
  function openSettings() {
    renderLangOptions();
    switchScreen('settings', true);
    if (tg && tg.BackButton) { try { tg.BackButton.show(); tg.BackButton.onClick(closeSettings); } catch (e) {} }
  }
  function closeSettings() {
    if (tg && tg.BackButton) { try { tg.BackButton.hide(); } catch (e) {} }
    switchScreen('profile');
    renderProfile();
  }
  function renderLangOptions() {
    const wrap = document.getElementById('langOptions');
    wrap.innerHTML = LANGS.map(l => `<div class="city-option ${l.id === currentLang ? 'active' : ''}" data-lang="${l.id}">${l.label} ${l.id === currentLang ? '✓' : ''}</div>`).join('');
    wrap.querySelectorAll('.city-option').forEach(el => {
      el.addEventListener('click', async () => {
        currentLang = el.getAttribute('data-lang');
        localStorage.setItem(LANG_STORAGE_KEY, currentLang);
        haptic('light');
        applyStaticTranslations();
        renderLangOptions();
        document.getElementById('cityLabel').textContent = cityLabel(activeCity);
        document.getElementById('f-city-label').textContent = cityLabel(formCity);
        await fetchCustomCategories();
        await fetchNotices();
        setFormCat(formCat);
        refreshCurrentScreen();
        renderChips(); renderCategories(); renderFav(); renderPinnedNotice();
      });
    });
  }
  document.getElementById('settingsEntryBtn').addEventListener('click', () => { haptic('light'); openSettings(); });
  document.getElementById('settingsBackBtn').addEventListener('click', closeSettings);
  document.getElementById('themeLightOpt').addEventListener('click', () => setTheme('light'));
  document.getElementById('themeDarkOpt').addEventListener('click', () => setTheme('dark'));

  // ---------- Toast ----------
  let toastTimer = null;
  function showToast(msg) {
    const toastEl = document.getElementById('toast');
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2500);
  }

  // ---------- Init ----------
  async function init() {
    initTheme();
    applyStaticTranslations();
    document.getElementById('cityLabel').textContent = cityLabel(activeCity);
    setFormCity(CITIES[0]);
    renderPhotoStrip();

    if (!isInsideTelegram) {
      // Открыто не из Telegram (например, разработчик тестирует в обычном браузере).
      // Само приложение продолжает работать в режиме чтения; сервер отдельно решает,
      // считать ли такие запросы "тестовым" пользователем (см. DEV_MODE на бэкенде).
      window.__devMode = true;
      console.warn('Открыто не из Telegram — часть функций работает только если бэкенд запущен с DEV_MODE=true.');
    }

    await fetchCustomCategories();
    await fetchNotices();
    setFormCat(CATEGORIES[0].id);
    renderChips();
    updateFilterIndicator();
    renderFeed();
    renderCategories();
    renderFav();
    renderProfile();
    renderAdBanner();

    const sharedListingId = new URLSearchParams(location.search).get('listing');
    if (sharedListingId) openDetail(sharedListingId);
  }

  init().catch((e) => { console.error(e); try { showToast('Failed to start the app'); } catch (_) {} });

})();
