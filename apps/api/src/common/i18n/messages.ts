import type { Language } from '@edu/contracts';

/**
 * Every sentence the API can put in front of a user, in all three languages.
 *
 * Keyed rather than written inline at the throw site, so a missing translation
 * is a compile error here instead of an English sentence surfacing in a Russian
 * UI. `{name}` placeholders are filled by `translate`.
 *
 * Uzbek is Latin script with ‘ for oʻ/gʻ and ’ for the tutuq belgisi — the same
 * convention as the web app.
 */
export const MESSAGES = {
  // ── Fallbacks per status, used when a message has no key ─────────────────
  'generic.internal': {
    en: 'Something went wrong.',
    uz: 'Nimadir xato ketdi.',
    ru: 'Что-то пошло не так.',
  },
  'generic.validation': {
    en: 'Some of the submitted values are not valid.',
    uz: 'Kiritilgan ma’lumotlarning ba’zilari noto‘g‘ri.',
    ru: 'Некоторые введённые значения некорректны.',
  },
  'generic.unauthenticated': {
    en: 'You are not signed in.',
    uz: 'Siz tizimga kirmagansiz.',
    ru: 'Вы не вошли в систему.',
  },
  'generic.forbidden': {
    en: 'You do not have access to this.',
    uz: 'Bunga ruxsatingiz yo‘q.',
    ru: 'У вас нет доступа.',
  },
  'generic.notFound': {
    en: 'Not found.',
    uz: 'Topilmadi.',
    ru: 'Не найдено.',
  },
  'generic.conflict': {
    en: 'That record already exists.',
    uz: 'Bunday yozuv allaqachon mavjud.',
    ru: 'Такая запись уже существует.',
  },
  'generic.rateLimited': {
    en: 'Too many attempts. Please wait a moment and try again.',
    uz: 'Urinishlar juda ko‘p. Biroz kutib, qayta urinib ko‘ring.',
    ru: 'Слишком много попыток. Подождите немного и попробуйте снова.',
  },
  'generic.payloadTooLarge': {
    en: 'That file is too large.',
    uz: 'Fayl juda katta.',
    ru: 'Файл слишком большой.',
  },
  'generic.unprocessable': {
    en: 'That request could not be processed.',
    uz: 'So‘rovni bajarib bo‘lmadi.',
    ru: 'Не удалось обработать запрос.',
  },
  'generic.unavailable': {
    en: 'A service we depend on is unavailable. Please try again later.',
    uz: 'Tashqi xizmat vaqtincha ishlamayapti. Keyinroq urinib ko‘ring.',
    ru: 'Внешний сервис временно недоступен. Попробуйте позже.',
  },

  // ── Sessions ─────────────────────────────────────────────────────────────
  'auth.csrfMissing': {
    en: 'Missing security token. Refresh the page and try again.',
    uz: 'Xavfsizlik tokeni topilmadi. Sahifani yangilab, qayta urinib ko‘ring.',
    ru: 'Отсутствует токен безопасности. Обновите страницу и попробуйте снова.',
  },
  'auth.csrfInvalid': {
    en: 'Invalid security token. Refresh the page and try again.',
    uz: 'Xavfsizlik tokeni noto‘g‘ri. Sahifani yangilab, qayta urinib ko‘ring.',
    ru: 'Недействительный токен безопасности. Обновите страницу и попробуйте снова.',
  },
  'auth.sessionExpired': {
    en: 'Your session has expired. Please sign in again.',
    uz: 'Sessiya muddati tugadi. Iltimos, qaytadan kiring.',
    ru: 'Сессия истекла. Пожалуйста, войдите снова.',
  },
  'auth.sessionInvalid': {
    en: 'Your session is no longer valid.',
    uz: 'Sessiyangiz endi amal qilmaydi.',
    ru: 'Ваша сессия больше недействительна.',
  },
  'auth.noSession': {
    en: 'No session to refresh.',
    uz: 'Yangilanadigan sessiya yo‘q.',
    ru: 'Нет сессии для обновления.',
  },
  'auth.adminOnly': {
    en: 'This area is restricted to platform administrators.',
    uz: 'Bu bo‘lim faqat platforma administratorlari uchun.',
    ru: 'Этот раздел доступен только администраторам платформы.',
  },
  'auth.badCredentials': {
    en: 'Incorrect phone number or password.',
    uz: 'Telefon raqami yoki parol noto‘g‘ri.',
    ru: 'Неверный номер телефона или пароль.',
  },
  'auth.accountDisabled': {
    en: 'This account has been disabled.',
    uz: 'Bu hisob o‘chirib qo‘yilgan.',
    ru: 'Эта учётная запись отключена.',
  },
  'auth.orgSuspended': {
    en: 'This organization has been suspended.',
    uz: 'Bu tashkilot faoliyati to‘xtatilgan.',
    ru: 'Деятельность этой организации приостановлена.',
  },
  'auth.invalidSetupToken': {
    en: 'Invalid setup token.',
    uz: 'O‘rnatish tokeni noto‘g‘ri.',
    ru: 'Неверный токен установки.',
  },
  'auth.wrongCurrentPassword': {
    en: 'Your current password is incorrect.',
    uz: 'Joriy parol noto‘g‘ri.',
    ru: 'Текущий пароль указан неверно.',
  },
  'account.phoneTaken': {
    en: 'An account with that phone number already exists.',
    uz: 'Bu telefon raqami bilan hisob allaqachon mavjud.',
    ru: 'Учётная запись с этим номером телефона уже существует.',
  },

  // ── Field validation ─────────────────────────────────────────────────────
  'validation.phone': {
    en: 'Enter a valid Uzbek phone number, e.g. +998 90 123 45 67.',
    uz: 'To‘g‘ri telefon raqamini kiriting, masalan: +998 90 123 45 67.',
    ru: 'Введите корректный номер телефона, например: +998 90 123 45 67.',
  },
  'validation.passwordLength': {
    en: 'Choose a password of at least 10 characters.',
    uz: 'Parol kamida 10 ta belgidan iborat bo‘lsin.',
    ru: 'Пароль должен содержать не менее 10 символов.',
  },

  // ── Not found ────────────────────────────────────────────────────────────
  'notFound.student': {
    en: 'Student not found.',
    uz: 'O‘quvchi topilmadi.',
    ru: 'Ученик не найден.',
  },
  'notFound.group': {
    en: 'Group not found.',
    uz: 'Guruh topilmadi.',
    ru: 'Группа не найдена.',
  },
  'notFound.teacher': {
    en: 'Teacher not found.',
    uz: 'O‘qituvchi topilmadi.',
    ru: 'Преподаватель не найден.',
  },
  'notFound.office': {
    en: 'Office not found.',
    uz: 'Filial topilmadi.',
    ru: 'Филиал не найден.',
  },
  'notFound.payment': {
    en: 'Payment not found.',
    uz: 'To‘lov topilmadi.',
    ru: 'Платёж не найден.',
  },
  'notFound.expense': {
    en: 'Expense not found.',
    uz: 'Xarajat topilmadi.',
    ru: 'Расход не найден.',
  },
  'notFound.enrollment': {
    en: 'Enrollment not found.',
    uz: 'Guruhga yozilish topilmadi.',
    ru: 'Зачисление не найдено.',
  },
  'notFound.discount': {
    en: 'Discount not found.',
    uz: 'Chegirma topilmadi.',
    ru: 'Скидка не найдена.',
  },
  'notFound.studentDiscount': {
    en: 'Student discount not found.',
    uz: 'O‘quvchi chegirmasi topilmadi.',
    ru: 'Скидка ученика не найдена.',
  },
  'notFound.staff': {
    en: 'Staff member not found.',
    uz: 'Xodim topilmadi.',
    ru: 'Сотрудник не найден.',
  },
  'notFound.organization': {
    en: 'Organization not found.',
    uz: 'Tashkilot topilmadi.',
    ru: 'Организация не найдена.',
  },
  'notFound.registration': {
    en: 'Registration request not found.',
    uz: 'Ro‘yxatdan o‘tish arizasi topilmadi.',
    ru: 'Заявка на регистрацию не найдена.',
  },
  'notFound.conversation': {
    en: 'Conversation not found.',
    uz: 'Suhbat topilmadi.',
    ru: 'Диалог не найден.',
  },

  // ── Registrations ────────────────────────────────────────────────────────
  'registration.pendingExists': {
    en: 'A request with that phone number is already awaiting review.',
    uz: 'Bu telefon raqami bilan yuborilgan ariza allaqachon ko‘rib chiqilmoqda.',
    ru: 'Заявка с этим номером телефона уже ожидает рассмотрения.',
  },
  'registration.alreadyApproved': {
    en: 'That request has already been approved.',
    uz: 'Bu ariza allaqachon tasdiqlangan.',
    ru: 'Эта заявка уже одобрена.',
  },
  'registration.alreadyRejected': {
    en: 'That request has already been rejected.',
    uz: 'Bu ariza allaqachon rad etilgan.',
    ru: 'Эта заявка уже отклонена.',
  },
  'registration.rejectedCannotApprove': {
    en: 'That request was rejected and cannot be approved.',
    uz: 'Bu ariza rad etilgan, uni tasdiqlab bo‘lmaydi.',
    ru: 'Эта заявка отклонена, её нельзя одобрить.',
  },

  // ── Chat, enrollments, uploads ───────────────────────────────────────────
  'chat.notYours': {
    en: 'That conversation is not yours.',
    uz: 'Bu suhbat sizga tegishli emas.',
    ru: 'Этот диалог вам не принадлежит.',
  },
  'enrollment.duplicate': {
    en: 'That student is already enrolled in this group.',
    uz: 'Bu o‘quvchi allaqachon shu guruhda o‘qiydi.',
    ru: 'Этот ученик уже записан в эту группу.',
  },
  'storage.noFile': {
    en: 'No file was uploaded.',
    uz: 'Fayl yuklanmadi.',
    ru: 'Файл не был загружен.',
  },
  'storage.orgOnly': {
    en: 'Uploads are scoped to an organization.',
    uz: 'Fayl yuklash faqat tashkilot hisobidan mumkin.',
    ru: 'Загрузка файлов доступна только в рамках организации.',
  },
  'storage.keyRequired': {
    en: 'A key is required.',
    uz: 'Fayl kaliti ko‘rsatilmagan.',
    ru: 'Не указан ключ файла.',
  },
  'storage.notConfigured': {
    en: 'File storage is not configured on this server.',
    uz: 'Serverda fayl saqlash sozlanmagan.',
    ru: 'Хранилище файлов на сервере не настроено.',
  },
  'storage.badType': {
    en: '{type} is not an accepted file type ({allowed}).',
    uz: '{type} turidagi fayl qabul qilinmaydi ({allowed}).',
    ru: 'Тип файла {type} не поддерживается ({allowed}).',
  },
  'storage.tooLarge': {
    en: 'That file is {size} MB; the limit is {limit} MB.',
    uz: 'Fayl hajmi {size} MB, ruxsat etilgani — {limit} MB.',
    ru: 'Размер файла {size} МБ, допустимо — {limit} МБ.',
  },
  'storage.foreignFile': {
    en: 'That file does not belong to your organization.',
    uz: 'Bu fayl sizning tashkilotingizga tegishli emas.',
    ru: 'Этот файл не принадлежит вашей организации.',
  },

  // ── Payments ─────────────────────────────────────────────────────────────
  'payment.methodNotAllowed': {
    en: '"{method}" is not one of this organization’s payment methods ({allowed}).',
    uz: '"{method}" tashkilotingiz to‘lov usullari ro‘yxatida yo‘q ({allowed}).',
    ru: '«{method}» нет среди способов оплаты вашей организации ({allowed}).',
  },
  'payment.exceedsOwed': {
    en: 'That payment would exceed the amount owed for {month}. Outstanding: {outstanding}.',
    uz: 'Bu to‘lov {month} uchun qarzdan oshib ketadi. Qolgan qarz: {outstanding}.',
    ru: 'Этот платёж превышает долг за {month}. Остаток долга: {outstanding}.',
  },
  'payment.notEnrolled': {
    en: 'That student is not actively enrolled in this group.',
    uz: 'Bu o‘quvchi hozir shu guruhda o‘qimaydi.',
    ru: 'Этот ученик сейчас не обучается в этой группе.',
  },
  'payment.exceedsBilled': {
    en: '{month} is billed at {amount}; the payment of {paid} exceeds it.',
    uz: '{month} uchun hisob — {amount}, {paid} miqdoridagi to‘lov undan oshib ketadi.',
    ru: 'Начисление за {month} — {amount}, платёж {paid} превышает его.',
  },

  // ── Database constraints (see pg-error.mapper) ───────────────────────────
  'db.paymentDuplicate': {
    en: 'A payment for this student, group and month already exists. Refresh and edit the existing one instead of adding a second.',
    uz: 'Bu o‘quvchi, guruh va oy uchun to‘lov allaqachon mavjud. Sahifani yangilang va yangisini qo‘shish o‘rniga mavjudini tahrirlang.',
    ru: 'Платёж за этого ученика, группу и месяц уже существует. Обновите страницу и отредактируйте существующий, а не добавляйте второй.',
  },
  'db.telegramDuplicate': {
    en: 'That Telegram message has already been recorded.',
    uz: 'Bu Telegram xabari allaqachon saqlangan.',
    ru: 'Это сообщение Telegram уже сохранено.',
  },
  'db.settingsDuplicate': {
    en: 'This organization already has a settings row.',
    uz: 'Bu tashkilot sozlamalari allaqachon mavjud.',
    ru: 'Настройки этой организации уже существуют.',
  },
  'db.paymentAmounts': {
    en: 'The amount paid cannot be negative or exceed the amount owed.',
    uz: 'To‘langan summa manfiy yoki qarzdan ko‘p bo‘lishi mumkin emas.',
    ru: 'Оплаченная сумма не может быть отрицательной или превышать долг.',
  },
  'db.billingMonthFirst': {
    en: 'A billing month must be the first day of the month.',
    uz: 'Hisob oyi oyning birinchi kuni bo‘lishi kerak.',
    ru: 'Расчётный месяц должен быть первым днём месяца.',
  },
  'db.discountValue': {
    en: 'A percentage discount must be between 0 and 100, and a fixed discount cannot be negative.',
    uz: 'Foizli chegirma 0 dan 100 gacha bo‘lishi, summali chegirma esa manfiy bo‘lmasligi kerak.',
    ru: 'Процентная скидка должна быть от 0 до 100, а фиксированная не может быть отрицательной.',
  },
  'db.discountTarget': {
    en: 'Choose a target month for a single-month discount, or leave it empty for an all-months discount.',
    uz: 'Bir oylik chegirma uchun oyni tanlang yoki barcha oylar uchun bo‘sh qoldiring.',
    ru: 'Выберите месяц для разовой скидки или оставьте поле пустым для скидки на все месяцы.',
  },
  'db.discountMonthFirst': {
    en: 'A discount target month must be the first day of the month.',
    uz: 'Chegirma oyi oyning birinchi kuni bo‘lishi kerak.',
    ru: 'Месяц скидки должен быть первым днём месяца.',
  },
  'db.courseDates': {
    en: 'The start date must not be after the end date.',
    uz: 'Boshlanish sanasi tugash sanasidan keyin bo‘lmasligi kerak.',
    ru: 'Дата начала не может быть позже даты окончания.',
  },
  'db.courseFee': {
    en: 'A monthly fee cannot be negative.',
    uz: 'Oylik to‘lov manfiy bo‘lishi mumkin emas.',
    ru: 'Ежемесячная оплата не может быть отрицательной.',
  },
  'db.expenseAmount': {
    en: 'An expense amount cannot be negative.',
    uz: 'Xarajat summasi manfiy bo‘lishi mumkin emas.',
    ru: 'Сумма расхода не может быть отрицательной.',
  },
  'db.enrollmentFee': {
    en: 'An individual monthly fee cannot be negative.',
    uz: 'Individual oylik to‘lov manfiy bo‘lishi mumkin emas.',
    ru: 'Индивидуальная оплата не может быть отрицательной.',
  },
  'db.language': {
    en: 'That language is not supported.',
    uz: 'Bu til qo‘llab-quvvatlanmaydi.',
    ru: 'Этот язык не поддерживается.',
  },
  'db.foreignStudent': {
    en: 'That student belongs to a different organization.',
    uz: 'Bu o‘quvchi boshqa tashkilotga tegishli.',
    ru: 'Этот ученик относится к другой организации.',
  },
  'db.foreignGroup': {
    en: 'That group belongs to a different organization.',
    uz: 'Bu guruh boshqa tashkilotga tegishli.',
    ru: 'Эта группа относится к другой организации.',
  },
  'db.foreignDiscount': {
    en: 'That discount belongs to a different organization.',
    uz: 'Bu chegirma boshqa tashkilotga tegishli.',
    ru: 'Эта скидка относится к другой организации.',
  },
  'db.fkGeneric': {
    en: 'That change references a record that does not exist, or is still referenced by other records.',
    uz: 'Bu o‘zgarish mavjud bo‘lmagan yozuvga bog‘langan yoki bu yozuvga hali boshqa yozuvlar bog‘langan.',
    ru: 'Изменение ссылается на несуществующую запись, либо на эту запись ещё ссылаются другие.',
  },
  'db.checkGeneric': {
    en: 'That value is not allowed.',
    uz: 'Bu qiymatga ruxsat berilmagan.',
    ru: 'Это значение недопустимо.',
  },
  'db.required': {
    en: '"{column}" is required.',
    uz: '"{column}" maydoni to‘ldirilishi shart.',
    ru: 'Поле «{column}» обязательно.',
  },
  'db.requiredGeneric': {
    en: 'A required value is missing.',
    uz: 'Majburiy qiymat kiritilmagan.',
    ru: 'Не заполнено обязательное значение.',
  },
  'db.badFormat': {
    en: 'A value was not in the expected format.',
    uz: 'Qiymat kutilgan formatda emas.',
    ru: 'Значение в неверном формате.',
  },

  // ── SMS ──────────────────────────────────────────────────────────────────
  // Plain ASCII on purpose, Uzbek included: one character outside the GSM-7
  // alphabet (an ‘ or a Cyrillic letter) switches the whole SMS to UCS-2, which
  // cuts a segment from 160 characters to 70. Russian cannot avoid that; the
  // other two can.
  'sms.approved': {
    en: 'Your {org} account is ready. Sign in at eduway.uz with {phone} and the password {password}',
    uz: '{org} hisobingiz tayyor. eduway.uz saytiga {phone} raqami va {password} paroli bilan kiring',
    ru: 'Ваш аккаунт {org} готов. Войдите на eduway.uz: логин {phone}, пароль {password}',
  },
} as const satisfies Record<string, Record<Language, string>>;

export type MessageKey = keyof typeof MESSAGES;
