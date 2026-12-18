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
  'auth.organizationOnly': {
    en: 'This area belongs to organization accounts.',
    uz: 'Bu bo‘lim tashkilot hisoblari uchun.',
    ru: 'Этот раздел предназначен для учётных записей организаций.',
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
  'validation.chatId': {
    en: 'A Telegram group chat ID is a number, e.g. -1001234567890.',
    uz: 'Telegram guruh chat ID raqam bo‘ladi, masalan: -1001234567890.',
    ru: 'ID чата группы Telegram — это число, например -1001234567890.',
  },
  'downloadLink.badPath': {
    en: 'This file cannot be downloaded by a link.',
    uz: 'Bu faylni havola orqali yuklab bo‘lmaydi.',
    ru: 'Этот файл нельзя скачать по ссылке.',
  },
  'downloadLink.expired': {
    en: 'This download link has expired. Download the file again in EduWay.',
    uz: 'Bu yuklab olish havolasining muddati o‘tgan. Faylni EduWay’da qaytadan yuklab oling.',
    ru: 'Срок действия этой ссылки истёк. Скачайте файл в EduWay ещё раз.',
  },
  'validation.phone': {
    en: 'Enter a valid Uzbek phone number, e.g. +998 90 123 45 67.',
    uz: 'To‘g‘ri telefon raqamini kiriting, masalan: +998 90 123 45 67.',
    ru: 'Введите корректный номер телефона, например: +998 90 123 45 67.',
  },
  'validation.contactPhone': {
    en: 'Enter the phone with + and the country code, e.g. +998 90 123 45 67 or +7 912 345 67 89.',
    uz: 'Telefonni + va mamlakat kodi bilan kiriting, masalan: +998 90 123 45 67 yoki +7 912 345 67 89.',
    ru: 'Введите телефон с + и кодом страны, например: +998 90 123 45 67 или +7 912 345 67 89.',
  },
  'validation.guardianPhone': {
    en: 'Enter the guardian’s phone with + and the country code, e.g. +998 90 123 45 67.',
    uz: 'Ota-ona telefonini + va mamlakat kodi bilan kiriting, masalan: +998 90 123 45 67.',
    ru: 'Введите телефон родителя с + и кодом страны, например: +998 90 123 45 67.',
  },
  'office.hasRooms': {
    en: 'This branch has {count} room(s). Move them to another branch or delete them in Settings → Rooms first.',
    uz: 'Bu filialda {count} ta xona bor. Avval ularni boshqa filialga o‘tkazing yoki Sozlamalar → Xonalar bo‘limida o‘chiring.',
    ru: 'В этом филиале {count} комнат(ы). Сначала перенесите их в другой филиал или удалите в Настройки → Комнаты.',
  },
  'settings.emptyEntry': {
    en: 'A list entry is empty. Type a name or remove the line.',
    uz: 'Ro‘yxatda bo‘sh qator bor. Nom yozing yoki qatorni o‘chiring.',
    ru: 'В списке есть пустая строка. Введите название или удалите строку.',
  },
  'validation.passwordLength': {
    en: 'Choose a password of at least 10 characters.',
    uz: 'Parol kamida 10 ta belgidan iborat bo‘lsin.',
    ru: 'Пароль должен содержать не менее 10 символов.',
  },
  'validation.passwordRepeated': {
    en: 'A password made of one repeated character is too easy to guess.',
    uz: 'Bir xil belgidan iborat parolni topish juda oson.',
    ru: 'Пароль из одного повторяющегося символа слишком легко угадать.',
  },
  'validation.passwordRun': {
    en: 'A run like 1234567890 or qwertyuiop is too easy to guess.',
    uz: '1234567890 yoki qwertyuiop kabi ketma-ketlikni topish juda oson.',
    ru: 'Последовательность вроде 1234567890 или qwertyuiop слишком легко угадать.',
  },
  'validation.passwordIsPhone': {
    en: 'Do not use your phone number as your password.',
    uz: 'Telefon raqamingizni parol sifatida ishlatmang.',
    ru: 'Не используйте свой номер телефона как пароль.',
  },
  'auth.signInPaused': {
    en: 'Too many wrong passwords for this phone number. Try again in {minutes} min.',
    uz: 'Bu telefon raqami uchun noto‘g‘ri parol juda ko‘p kiritildi. {minutes} daqiqadan keyin qayta urinib ko‘ring.',
    ru: 'Слишком много неверных паролей для этого номера. Попробуйте снова через {minutes} мин.',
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
  'enrollment.beforeGroupStart': {
    en: 'The start date can’t be before the group starts ({date}).',
    uz: 'Boshlanish sanasi guruh boshlanishidan ({date}) oldin bo‘lishi mumkin emas.',
    ru: 'Дата начала не может быть раньше начала группы ({date}).',
  },
  // ── Moving a student to another group (course centres, work item #23) ──
  'move.notActive': {
    en: 'This student is no longer in this group, so there is nothing to move.',
    uz: 'Bu o‘quvchi endi bu guruhda emas, ko‘chiradigan narsa yo‘q.',
    ru: 'Этого ученика уже нет в этой группе, переводить нечего.',
  },
  'move.sameGroup': {
    en: 'Choose a different group: the student is already in this one.',
    uz: 'Boshqa guruhni tanlang: o‘quvchi allaqachon shu guruhda.',
    ru: 'Выберите другую группу: ученик уже в этой.',
  },
  'move.lastDayFuture': {
    en: 'The last day in the group can’t be in the future.',
    uz: 'Guruhdagi oxirgi kun kelajakda bo‘lishi mumkin emas.',
    ru: 'Последний день в группе не может быть в будущем.',
  },
  'move.lastDayBeforeStart': {
    en: 'The last day can’t be before the student joined this group ({date}).',
    uz: 'Oxirgi kun o‘quvchi shu guruhga qo‘shilgan kundan ({date}) oldin bo‘lishi mumkin emas.',
    ru: 'Последний день не может быть раньше дня, когда ученик пришёл в эту группу ({date}).',
  },
  'move.markedAfter': {
    en: 'Attendance is already marked for this student on {date}, after the last day. Choose that day or later as the last day.',
    uz: 'Bu o‘quvchi uchun {date} kuni, oxirgi kundan keyin, davomat belgilangan. Oxirgi kun qilib shu kunni yoki undan keyingisini tanlang.',
    ru: 'У этого ученика уже отмечена посещаемость {date}, после последнего дня. Выберите последним днём эту дату или более позднюю.',
  },
  'move.groupEnded': {
    en: 'That group has ended or ends before the student would start ({date}). Choose a group that is still running.',
    uz: 'Bu guruh tugagan yoki o‘quvchi boshlaydigan kundan ({date}) oldin tugaydi. Hali davom etayotgan guruhni tanlang.',
    ru: 'Эта группа закончилась или закончится раньше, чем ученик начнёт ({date}). Выберите группу, которая ещё идёт.',
  },
  'move.alreadyThere': {
    en: 'The student is already in the group you chose.',
    uz: 'O‘quvchi tanlangan guruhda allaqachon o‘qiydi.',
    ru: 'Ученик уже учится в выбранной группе.',
  },
  'enrollment.hasPayments': {
    en: 'This student has paid for this group, so the enrolment can’t be deleted. Withdraw the student instead.',
    uz: 'O‘quvchi bu guruh uchun to‘lov qilgan, shuning uchun yozuvni o‘chirib bo‘lmaydi. Uning o‘rniga o‘quvchini guruhdan chiqaring.',
    ru: 'Ученик уже платил за эту группу, поэтому запись удалить нельзя. Вместо этого выведите ученика из группы.',
  },
  'student.hasPayments': {
    en: 'This student has payments, so they can’t be deleted. Withdraw them from their groups instead.',
    uz: 'Bu o‘quvchining to‘lovlari bor, shuning uchun uni o‘chirib bo‘lmaydi. Uning o‘rniga guruhlardan chiqaring.',
    ru: 'У этого ученика есть платежи, поэтому его нельзя удалить. Вместо этого выведите его из групп.',
  },
  'group.hasPayments': {
    en: 'Payments have been made in this group, so it can’t be deleted. It ends on its own when its lessons end.',
    uz: 'Bu guruhda to‘lovlar qilingan, shuning uchun uni o‘chirib bo‘lmaydi. Darslari tugaganda guruh o‘zi yakunlanadi.',
    ru: 'В этой группе есть платежи, поэтому её нельзя удалить. Она завершится сама, когда закончатся занятия.',
  },
  'teacher.stillTeaching': {
    en: 'This teacher still has lessons that have not ended. Give those lessons another teacher first.',
    uz: 'Bu o‘qituvchining hali tugamagan darslari bor. Avval bu darslarni boshqa o‘qituvchiga bering.',
    ru: 'У этого преподавателя есть незавершённые занятия. Сначала передайте их другому преподавателю.',
  },
  'discount.inUse': {
    en: '{count} student(s) have this discount. Remove it from them first, so their bills don’t change without anyone noticing.',
    uz: 'Bu chegirma {count} ta o‘quvchida bor. Hisoblari bilinmasdan o‘zgarmasligi uchun avval uni ulardan olib tashlang.',
    ru: 'Эта скидка есть у {count} учеников. Сначала снимите её с них, чтобы их счета не изменились незаметно.',
  },
  'discount.alreadyGiven': {
    en: 'This student already has this discount in this group.',
    uz: 'Bu o‘quvchida shu guruhda bu chegirma allaqachon bor.',
    ru: 'У этого ученика уже есть эта скидка в этой группе.',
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
  'payment.amountPositive': {
    en: 'Enter an amount greater than zero.',
    uz: 'Noldan katta summa kiriting.',
    ru: 'Введите сумму больше нуля.',
  },
  'payment.monthOutOfRange': {
    en: 'A payment for {month} is not possible: this student’s months run from {from} to {to}.',
    uz: '{month} uchun to‘lov qilib bo‘lmaydi: bu o‘quvchining oylari {from} dan {to} gacha.',
    ru: 'Платёж за {month} невозможен: месяцы этого ученика — с {from} по {to}.',
  },
  'payment.monthTooFar': {
    en: 'A payment for {month} is too far ahead: the latest month is {to}.',
    uz: '{month} uchun to‘lov juda oldindan: eng so‘nggi oy — {to}.',
    ru: 'Платёж за {month} слишком далеко вперёд: последний возможный месяц — {to}.',
  },
  'payment.paidOverAmount': {
    en: 'Paid ({paid}) cannot be more than the amount ({amount}).',
    uz: 'To‘langan summa ({paid}) hisobdan ({amount}) ko‘p bo‘lishi mumkin emas.',
    ru: 'Оплачено ({paid}) не может быть больше суммы ({amount}).',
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
    en: 'A payment amount cannot be negative.',
    uz: 'To‘lov summasi manfiy bo‘lishi mumkin emas.',
    ru: 'Сумма платежа не может быть отрицательной.',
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
  'db.tooLong': {
    en: 'A value is too long.',
    uz: 'Qiymat juda uzun.',
    ru: 'Значение слишком длинное.',
  },
  'db.numberTooLarge': {
    en: 'A number is too large.',
    uz: 'Son juda katta.',
    ru: 'Число слишком большое.',
  },
  'db.badDate': {
    en: 'That date does not exist.',
    uz: 'Bunday sana mavjud emas.',
    ru: 'Такой даты не существует.',
  },
  'validation.badCharacter': {
    en: 'The text contains a character that cannot be saved. Retype it instead of pasting.',
    uz: 'Matnda saqlab bo‘lmaydigan belgi bor. Uni nusxalab qo‘ymasdan, qaytadan yozing.',
    ru: 'В тексте есть символ, который нельзя сохранить. Наберите текст вручную, а не вставляйте.',
  },
  'validation.bodyShape': {
    en: 'The request was not in the expected form.',
    uz: 'So‘rov kutilgan ko‘rinishda emas.',
    ru: 'Запрос в неожиданном виде.',
  },

  // ── Private schools ──────────────────────────────────────────────────
  'auth.teacherForbidden': {
    en: 'Teacher accounts can’t open this.',
    uz: 'O‘qituvchi hisobi bu bo‘limni ocha olmaydi.',
    ru: 'Учётной записи преподавателя это недоступно.',
  },
  'school.onlySchools': {
    en: 'This feature is available to private schools only.',
    uz: 'Bu imkoniyat faqat xususiy maktablar uchun.',
    ru: 'Эта функция доступна только частным школам.',
  },
  'school.onlyCentres': {
    en: 'This feature is available to course centres only.',
    uz: 'Bu imkoniyat faqat o‘quv markazlari uchun.',
    ru: 'Эта функция доступна только учебным центрам.',
  },
  'notFound.academicYear': {
    en: 'Academic year not found.',
    uz: 'O‘quv yili topilmadi.',
    ru: 'Учебный год не найден.',
  },
  'notFound.gradingPeriod': {
    en: 'Grading period not found.',
    uz: 'Baholash davri topilmadi.',
    ru: 'Учебный период не найден.',
  },
  'notFound.schoolClass': {
    en: 'Class not found.',
    uz: 'Sinf topilmadi.',
    ru: 'Класс не найден.',
  },
  'notFound.subject': {
    en: 'Subject not found.',
    uz: 'Fan topilmadi.',
    ru: 'Предмет не найден.',
  },
  'notFound.curriculum': {
    en: 'Curriculum item not found.',
    uz: 'O‘quv reja bandi topilmadi.',
    ru: 'Пункт учебного плана не найден.',
  },
  'notFound.lesson': {
    en: 'Lesson not found.',
    uz: 'Dars topilmadi.',
    ru: 'Урок не найден.',
  },
  'notFound.timeSlot': {
    en: 'Time slot not found.',
    uz: 'Dars vaqti topilmadi.',
    ru: 'Время урока не найдено.',
  },
  'notFound.grade': {
    en: 'Grade not found.',
    uz: 'Baho topilmadi.',
    ru: 'Оценка не найдена.',
  },
  'notFound.transcript': {
    en: 'Tabel not found.',
    uz: 'Tabel topilmadi.',
    ru: 'Табель не найден.',
  },
  'notFound.lessonSession': {
    en: 'Lesson not found.',
    uz: 'Dars topilmadi.',
    ru: 'Урок не найден.',
  },
  'notFound.lessonType': {
    en: 'Lesson type not found.',
    uz: 'Dars turi topilmadi.',
    ru: 'Тип урока не найден.',
  },
  'notFound.assignment': {
    en: 'Subject assignment not found.',
    uz: 'Fan biriktiruvi topilmadi.',
    ru: 'Назначение предмета не найдено.',
  },
  'school.yearExists': {
    en: 'An academic year with that name already exists.',
    uz: 'Bu nomdagi o‘quv yili allaqachon mavjud.',
    ru: 'Учебный год с таким названием уже существует.',
  },
  'school.yearDates': {
    en: 'The academic year must end after it starts.',
    uz: 'O‘quv yili boshlanganidan keyin tugashi kerak.',
    ru: 'Учебный год должен заканчиваться позже начала.',
  },
  'school.yearOverlaps': {
    en: 'These dates overlap the academic year “{name}”. Two years can’t share a day.',
    uz: 'Bu sanalar “{name}” o‘quv yiliga to‘g‘ri keladi. Ikki o‘quv yili bir kunni bo‘lisha olmaydi.',
    ru: 'Эти даты пересекаются с учебным годом «{name}». Два учебных года не могут иметь общих дней.',
  },
  'school.subjectNotTaught': {
    en: 'This class does not study that subject, so it can’t get marks in it. Add the subject to the class in the curriculum first.',
    uz: 'Bu sinf bu fanni o‘qimaydi, shuning uchun undan baho qo‘yib bo‘lmaydi. Avval fanni o‘quv rejasida sinfga qo‘shing.',
    ru: 'Этот класс не изучает этот предмет, поэтому оценки по нему ставить нельзя. Сначала добавьте предмет классу в учебном плане.',
  },
  'school.yearInUse': {
    en: 'This academic year already has classes or records and can’t be deleted.',
    uz: 'Bu o‘quv yilida sinflar yoki yozuvlar bor, uni o‘chirib bo‘lmaydi.',
    ru: 'В этом учебном году уже есть классы или записи, его нельзя удалить.',
  },
  'school.yearClosed': {
    en: 'This academic year is closed; its records can’t be changed.',
    uz: 'Bu o‘quv yili yopilgan, yozuvlarini o‘zgartirib bo‘lmaydi.',
    ru: 'Этот учебный год закрыт, его записи нельзя изменить.',
  },
  'school.periodDates': {
    en: 'A period must end on or after its start date.',
    uz: 'Davr boshlanish sanasidan oldin tugashi mumkin emas.',
    ru: 'Период не может заканчиваться раньше начала.',
  },
  'school.periodDatesOutsideYear': {
    en: 'Period dates must fall within the academic year.',
    uz: 'Davr sanalari o‘quv yili ichida bo‘lishi kerak.',
    ru: 'Даты периода должны быть в пределах учебного года.',
  },
  'school.periodLocked': {
    en: 'This grading period is locked. An administrator must unlock it first.',
    uz: 'Bu baholash davri qulflangan. Avval administrator uni ochishi kerak.',
    ru: 'Этот период закрыт. Сначала администратор должен его открыть.',
  },
  'school.classExists': {
    en: 'That class already exists in this academic year.',
    uz: 'Bu sinf ushbu o‘quv yilida allaqachon mavjud.',
    ru: 'Такой класс в этом учебном году уже есть.',
  },
  'school.classInUse': {
    en: 'This class has students, lessons or grades and can’t be deleted.',
    uz: 'Bu sinfda o‘quvchilar, darslar yoki baholar bor, uni o‘chirib bo‘lmaydi.',
    ru: 'В этом классе есть ученики, уроки или оценки, его нельзя удалить.',
  },
  'school.gradeLevelRange': {
    en: 'The grade must be between 1 and 12.',
    uz: 'Sinf darajasi 1 dan 12 gacha bo‘lishi kerak.',
    ru: 'Параллель должна быть от 1 до 12.',
  },
  'school.subjectExists': {
    en: 'A subject with that name already exists.',
    uz: 'Bu nomdagi fan allaqachon mavjud.',
    ru: 'Предмет с таким названием уже существует.',
  },
  'school.subjectInUse': {
    en: 'This subject is used by the curriculum, timetable or grades — archive it instead.',
    uz: 'Bu fan o‘quv reja, jadval yoki baholarda ishlatilgan — uni arxivlang.',
    ru: 'Этот предмет используется в плане, расписании или оценках — отправьте его в архив.',
  },
  'school.curriculumExists': {
    en: 'This subject is already in the curriculum for that grade.',
    uz: 'Bu fan ushbu sinf darajasining o‘quv rejasida allaqachon bor.',
    ru: 'Этот предмет уже есть в учебном плане этой параллели.',
  },
  'school.weeklyHoursRange': {
    en: 'Weekly hours must be between 1 and 40.',
    uz: 'Haftalik soat 1 dan 40 gacha bo‘lishi kerak.',
    ru: 'Часов в неделю должно быть от 1 до 40.',
  },
  'school.subjectRequired': {
    en: 'Choose a subject or type a new one.',
    uz: 'Fanni tanlang yoki yangisini kiriting.',
    ru: 'Выберите предмет или введите новый.',
  },
  'school.classWrongGrade': {
    en: 'Class {class} is not in grade {grade} of this academic year.',
    uz: '{class} sinfi bu o‘quv yilining {grade}-sinf darajasida emas.',
    ru: 'Класс {class} не относится к {grade}-й параллели этого учебного года.',
  },
  'school.copySameYear': {
    en: 'Choose two different academic years.',
    uz: 'Ikki xil o‘quv yilini tanlang.',
    ru: 'Выберите два разных учебных года.',
  },
  'school.slotNumberTaken': {
    en: 'That lesson number already has a time.',
    uz: 'Bu dars raqamiga vaqt allaqachon belgilangan.',
    ru: 'Для урока с этим номером время уже задано.',
  },
  'school.slotTimeOrder': {
    en: 'A lesson must end after it starts.',
    uz: 'Dars boshlanganidan keyin tugashi kerak.',
    ru: 'Урок должен заканчиваться позже начала.',
  },
  'school.slotOverlap': {
    en: 'This time overlaps lesson {number} ({start}–{end}).',
    uz: 'Bu vaqt {number}-dars ({start}–{end}) bilan ustma-ust tushadi.',
    ru: 'Это время пересекается с уроком {number} ({start}–{end}).',
  },
  'school.slotInUse': {
    en: 'This time slot is used in the timetable and can’t be deleted.',
    uz: 'Bu vaqt jadvalda ishlatilgan, uni o‘chirib bo‘lmaydi.',
    ru: 'Это время используется в расписании, его нельзя удалить.',
  },
  'school.dayNotWorking': {
    en: 'That day is not one of the school’s working days.',
    uz: 'Bu kun maktabning ish kunlariga kirmaydi.',
    ru: 'Этот день не входит в рабочие дни школы.',
  },
  'school.subjectNotInClass': {
    en: '{subject} is not in the curriculum of {class}. Add it in Curriculum first.',
    uz: '{subject} {class} sinfining o‘quv rejasida yo‘q. Avval uni O‘quv rejaga qo‘shing.',
    ru: 'Предмета «{subject}» нет в учебном плане {class}. Сначала добавьте его в учебный план.',
  },
  'school.classSlotTaken': {
    en: '{class} already has {subject} at this time.',
    uz: '{class} sinfida bu vaqtda allaqachon {subject} darsi bor.',
    ru: 'У {class} в это время уже стоит «{subject}».',
  },
  'school.classSlotTakenGeneric': {
    en: 'This class already has a lesson at this time.',
    uz: 'Bu sinfda bu vaqtda allaqachon dars bor.',
    ru: 'У этого класса в это время уже есть урок.',
  },
  'school.teacherSlotTaken': {
    en: '{teacher} already teaches {class} at this time.',
    uz: '{teacher} bu vaqtda {class} sinfida dars o‘tadi.',
    ru: '{teacher} в это время уже ведёт урок в {class}.',
  },
  'school.teacherSlotTakenGeneric': {
    en: 'This teacher already has a lesson at this time.',
    uz: 'Bu o‘qituvchining bu vaqtda darsi bor.',
    ru: 'У этого преподавателя в это время уже есть урок.',
  },
  'school.alreadyInClass': {
    en: '{student} is already in class {class} this academic year.',
    uz: '{student} bu o‘quv yilida allaqachon {class} sinfida.',
    ru: '{student} в этом учебном году уже в классе {class}.',
  },
  'school.alreadyInClassGeneric': {
    en: 'This student is already in a class this academic year.',
    uz: 'Bu o‘quvchi bu o‘quv yilida allaqachon sinfda.',
    ru: 'Этот ученик в этом учебном году уже в классе.',
  },
  'school.notInClass': {
    en: 'This student is not in that class.',
    uz: 'Bu o‘quvchi o‘sha sinfda emas.',
    ru: 'Этого ученика нет в этом классе.',
  },
  'school.transferSameClass': {
    en: 'The student is already in that class.',
    uz: 'O‘quvchi allaqachon o‘sha sinfda.',
    ru: 'Ученик уже в этом классе.',
  },
  'school.transferOtherYear': {
    en: 'A student can only be moved to a class of the same academic year.',
    uz: 'O‘quvchini faqat shu o‘quv yilidagi sinfga o‘tkazish mumkin.',
    ru: 'Ученика можно перевести только в класс того же учебного года.',
  },
  'school.dateBeforeStart': {
    en: 'The date can’t be before the student joined the class ({date}).',
    uz: 'Sana o‘quvchi sinfga qo‘shilgan kundan ({date}) oldin bo‘lishi mumkin emas.',
    ru: 'Дата не может быть раньше зачисления ученика в класс ({date}).',
  },
  'school.studentNotActive': {
    en: '{student} is not an active student.',
    uz: '{student} faol o‘quvchi emas.',
    ru: '{student} не является активным учеником.',
  },
  'school.studentHasHistory': {
    en: 'This student has academic records and can’t be deleted. Use “Remove from school” instead.',
    uz: 'Bu o‘quvchining o‘quv yozuvlari bor, uni o‘chirib bo‘lmaydi. Buning o‘rniga «Maktabdan chiqarish»dan foydalaning.',
    ru: 'У этого ученика есть учебные записи, его нельзя удалить. Используйте «Отчислить из школы».',
  },
  'school.gradeRange': {
    en: 'Grades go from 1 to 5.',
    uz: 'Baholar 1 dan 5 gacha bo‘ladi.',
    ru: 'Оценки ставятся от 1 до 5.',
  },
  'school.gradeDateOutsidePeriod': {
    en: 'The date must fall within {period} ({start} – {end}).',
    uz: 'Sana {period} ({start} – {end}) ichida bo‘lishi kerak.',
    ru: 'Дата должна попадать в период {period} ({start} – {end}).',
  },
  'school.studentNotInClassOnDate': {
    en: 'This student was not in the class on that date.',
    uz: 'Bu o‘quvchi o‘sha sanada sinfda bo‘lmagan.',
    ru: 'В эту дату ученика не было в этом классе.',
  },
  'school.notYourClass': {
    en: 'You can only work with the classes and subjects assigned to you.',
    uz: 'Siz faqat o‘zingizga biriktirilgan sinf va fanlar bilan ishlay olasiz.',
    ru: 'Вы можете работать только со своими классами и предметами.',
  },
  'school.noTeacherProfile': {
    en: 'This account isn’t linked to a teacher.',
    uz: 'Bu hisob biror o‘qituvchiga bog‘lanmagan.',
    ru: 'Эта учётная запись не привязана к преподавателю.',
  },
  'school.teacherHasLogin': {
    en: 'This teacher already has a login.',
    uz: 'Bu o‘qituvchining hisobi allaqachon bor.',
    ru: 'У этого преподавателя уже есть учётная запись.',
  },
  'school.teacherNoLogin': {
    en: 'This teacher has no login yet.',
    uz: 'Bu o‘qituvchining hali hisobi yo‘q.',
    ru: 'У этого преподавателя ещё нет учётной записи.',
  },
  'school.teacherNeedsPhone': {
    en: 'Add the teacher’s phone number first — it becomes their login.',
    uz: 'Avval o‘qituvchining telefon raqamini kiriting — u login bo‘ladi.',
    ru: 'Сначала укажите телефон преподавателя — он станет логином.',
  },
  'school.transcriptNoClass': {
    en: 'This student has no class in that academic year.',
    uz: 'Bu o‘quvchining o‘sha o‘quv yilida sinfi yo‘q.',
    ru: 'У этого ученика нет класса в этом учебном году.',
  },
  'school.periodOtherYear': {
    en: 'That period belongs to a different academic year.',
    uz: 'Bu davr boshqa o‘quv yiliga tegishli.',
    ru: 'Этот период относится к другому учебному году.',
  },

  // ── Attendance & lesson sessions ──────────────────────────────────
  'school.lessonTypeExists': {
    en: 'There is already a lesson type with that name.',
    uz: 'Bunday nomli dars turi allaqachon bor.',
    ru: 'Тип урока с таким названием уже есть.',
  },
  'school.lessonTypeBuiltin': {
    en: 'A built-in lesson type can be renamed or hidden, but not deleted.',
    uz: 'Tizimdagi dars turini nomini o‘zgartirish yoki yashirish mumkin, lekin o‘chirib bo‘lmaydi.',
    ru: 'Встроенный тип урока можно переименовать или скрыть, но не удалить.',
  },
  'school.lessonTypeInUse': {
    en: 'This lesson type is used by the curriculum or by existing grades.',
    uz: 'Bu dars turi o‘quv reja yoki mavjud baholarda ishlatilgan.',
    ru: 'Этот тип урока используется в учебном плане или в оценках.',
  },
  'school.sessionDateWrongDay': {
    en: 'This lesson is not on the timetable for that day.',
    uz: 'Bu dars o‘sha kunning jadvalida yo‘q.',
    ru: 'Этого урока нет в расписании на этот день.',
  },
  'school.sessionDateOutsideYear': {
    en: 'That date is outside the academic year.',
    uz: 'Bu sana o‘quv yilidan tashqarida.',
    ru: 'Эта дата вне учебного года.',
  },
  'school.sessionFuture': {
    en: 'A lesson can be opened from its own date onwards, not before.',
    uz: 'Darsni faqat o‘z sanasidan boshlab ochish mumkin.',
    ru: 'Урок можно открыть не раньше его даты.',
  },
  'school.sessionCancelled': {
    en: 'This lesson is cancelled. Reopen it before recording anything.',
    uz: 'Bu dars bekor qilingan. Yozuv kiritishdan avval uni qayta oching.',
    ru: 'Урок отменён. Чтобы вносить данные, сначала верните его.',
  },
  'school.attendanceStudentNotInClass': {
    en: 'Attendance can only be taken for students in the class on that date.',
    uz: 'Davomat faqat o‘sha sanada sinfda bo‘lgan o‘quvchilar uchun olinadi.',
    ru: 'Посещаемость отмечается только для учеников класса на эту дату.',
  },
  'school.dateRangeTooWide': {
    en: 'Choose a shorter range — at most {days} days at a time.',
    uz: 'Qisqaroq oraliq tanlang — ko‘pi bilan {days} kun.',
    ru: 'Выберите период короче — не более {days} дней.',
  },
  'school.dateRangeOrder': {
    en: 'The end date cannot be before the start date.',
    uz: 'Tugash sanasi boshlanish sanasidan oldin bo‘la olmaydi.',
    ru: 'Дата окончания не может быть раньше даты начала.',
  },
  'school.roomTaken': {
    en: 'Room {room} is also used by {class} at this time.',
    uz: '{room} xonasi shu vaqtda {class} tomonidan ham band.',
    ru: 'Кабинет {room} в это время занят классом {class}.',
  },

  // ── Tasks ─────────────────────────────────────────────────────
  'auth.ownerOnly': {
    en: 'Only the platform owner can do this.',
    uz: 'Buni faqat platforma egasi qila oladi.',
    ru: 'Это может сделать только владелец платформы.',
  },
  // Distinct from `auth.adminOnly`, which is about *platform* administrators.
  'auth.orgAdminOnly': {
    en: 'Only an administrator of your organization can do this.',
    uz: 'Buni faqat tashkilotingiz administratori qila oladi.',
    ru: 'Это может сделать только администратор вашей организации.',
  },
  'notFound.task': {
    en: 'Task not found.',
    uz: 'Topshiriq topilmadi.',
    ru: 'Задача не найдена.',
  },
  'task.assigneeInvalid': {
    en: 'Choose a staff member to do this. Teachers can’t be given tasks.',
    uz: 'Bajaradigan xodimni tanlang. O‘qituvchilarga topshiriq berilmaydi.',
    ru: 'Выберите сотрудника. Преподавателям задачи не назначаются.',
  },
  'task.assigneeDisabled': {
    en: 'That staff account is disabled.',
    uz: 'Bu xodim hisobi o‘chirilgan.',
    ru: 'Эта учётная запись отключена.',
  },
  'task.statusOnly': {
    en: 'You can change the status of your own task, nothing else.',
    uz: 'O‘z topshirig‘ingizning faqat holatini o‘zgartira olasiz.',
    ru: 'Вы можете менять только статус своей задачи.',
  },
  'task.notYours': {
    en: 'This task is assigned to somebody else.',
    uz: 'Bu topshiriq boshqa odamga berilgan.',
    ru: 'Эта задача назначена другому.',
  },
  'task.paymentByItself': {
    en: 'EduWay opens and closes this task by itself. It closes when the student pays everything that is late, is allowed to continue or leaves the group. You can start it or give it to somebody else while it is open.',
    uz: 'Bu topshiriqni EduWay o‘zi ochadi va yopadi. U o‘quvchi kechikkan to‘lovning hammasini to‘lasa, davom etishiga ruxsat berilsa yoki guruhdan chiqsa yopiladi. Ochiq turganda uni boshlash yoki boshqa xodimga berish mumkin.',
    ru: 'Эту задачу EduWay открывает и закрывает сам. Она закроется, когда ученик оплатит всё просроченное, получит разрешение продолжить или выйдет из группы. Пока она открыта, её можно начать или передать другому сотруднику.',
  },
  'task.assignedTitle': {
    en: 'New task',
    uz: 'Yangi topshiriq',
    ru: 'Новая задача',
  },
  'task.overdueTitle': {
    en: 'Task overdue',
    uz: 'Topshiriq muddati o‘tdi',
    ru: 'Срок задачи истёк',
  },

  // ── Rooms and cameras ──────────────────────────────────────
  'notFound.room': {
    en: 'Room not found.',
    uz: 'Xona topilmadi.',
    ru: 'Кабинет не найден.',
  },
  'room.nameExists': {
    en: 'A room with that name already exists.',
    uz: 'Bu nomdagi xona allaqachon mavjud.',
    ru: 'Кабинет с таким названием уже существует.',
  },
  'room.inUse': {
    en: 'This room is used by a group’s schedule and can’t be deleted. Remove it from those lessons first.',
    uz: 'Bu xona guruh jadvalida ishlatilyapti, uni o‘chirib bo‘lmaydi. Avval o‘sha darslardan olib tashlang.',
    ru: 'Этот кабинет используется в расписании группы и не может быть удалён. Сначала уберите его из этих занятий.',
  },
  'room.officeRequired': {
    en: 'Choose which branch the room is in.',
    uz: 'Xona qaysi filialda ekanini tanlang.',
    ru: 'Выберите, в каком филиале находится кабинет.',
  },
  'session.roomNotInOffice': {
    en: 'Room {room} is in another branch. A group’s lessons can only use rooms in its own branch.',
    uz: '{room} boshqa filialda. Guruh darslari faqat o‘z filialidagi xonalarda bo‘ladi.',
    ru: 'Кабинет {room} находится в другом филиале. Занятия группы проходят только в кабинетах своего филиала.',
  },
  'camera.notConfigured': {
    en: 'This room has no camera yet.',
    uz: 'Bu xonada hali kamera yo‘q.',
    ru: 'В этом кабинете ещё нет камеры.',
  },
  'camera.gatewayMissing': {
    en: 'Video is not set up on this server yet.',
    uz: 'Bu serverda video hali sozlanmagan.',
    ru: 'Видео на этом сервере ещё не настроено.',
  },
  'camera.badSource': {
    en: 'The camera address must start with rtsp://, rtsps://, http:// or https://.',
    uz: 'Kamera manzili rtsp://, rtsps://, http:// yoki https:// bilan boshlanishi kerak.',
    ru: 'Адрес камеры должен начинаться с rtsp://, rtsps://, http:// или https://.',
  },
  'session.overlap': {
    en: 'Two of this group’s lessons overlap on the same day.',
    uz: 'Bu guruhning ikki darsi bir kunda ustma-ust tushyapti.',
    ru: 'Два занятия этой группы пересекаются в один день.',
  },
  'session.times': {
    en: 'A lesson must end after it starts.',
    uz: 'Dars boshlanganidan keyin tugashi kerak.',
    ru: 'Занятие должно заканчиваться позже начала.',
  },

  // ── Schedules and lessons ──────────────────────────────────────────────────
  'notFound.schedule': {
    en: 'Schedule not found.',
    uz: 'Jadval topilmadi.',
    ru: 'Расписание не найдено.',
  },
  'notFound.groupLesson': {
    en: 'Lesson not found.',
    uz: 'Dars topilmadi.',
    ru: 'Занятие не найдено.',
  },
  'schedule.noSlots': {
    en: 'Add at least one weekly lesson.',
    uz: 'Kamida bitta haftalik dars qo‘shing.',
    ru: 'Добавьте хотя бы одно занятие в неделю.',
  },
  'schedule.noLessons': {
    en: 'These dates contain no lessons on the chosen days.',
    uz: 'Bu sanalar orasida tanlangan kunlarda dars yo‘q.',
    ru: 'В эти даты нет занятий в выбранные дни.',
  },
  'schedule.dateOrder': {
    en: 'The end date cannot be before the start date.',
    uz: 'Tugash sanasi boshlanish sanasidan oldin bo‘lishi mumkin emas.',
    ru: 'Дата окончания не может быть раньше даты начала.',
  },
  'schedule.outsideGroup': {
    en: 'A schedule cannot start before the group does ({from}).',
    uz: 'Jadval guruh boshlanishidan ({from}) oldin boshlanmaydi.',
    ru: 'Расписание не может начаться раньше группы ({from}).',
  },
  'schedule.started': {
    en: 'This schedule has already started, so it can no longer be edited freely. Change it from a date instead.',
    uz: 'Bu jadval allaqachon boshlangan, uni erkin tahrirlab bo‘lmaydi. O‘rniga biror sanadan boshlab o‘zgartiring.',
    ru: 'Это расписание уже началось, его нельзя свободно редактировать. Вместо этого измените его с нужной даты.',
  },
  'schedule.cannotDelete': {
    en: 'This schedule has lessons on record, so it cannot be deleted.',
    uz: 'Bu jadvalda qayd etilgan darslar bor, uni o‘chirib bo‘lmaydi.',
    ru: 'В этом расписании есть записанные занятия, его нельзя удалить.',
  },
  'schedule.notRunning': {
    en: 'Only a running schedule can be changed from a date.',
    uz: 'Faqat davom etayotgan jadvalni sanadan boshlab o‘zgartirish mumkin.',
    ru: 'С определённой даты можно изменить только текущее расписание.',
  },
  'schedule.changeBeforeAttendance': {
    en: 'Attendance is already taken up to {date}. The change must start after that.',
    uz: 'Davomat {date} gacha olingan. O‘zgarish undan keyin boshlanishi kerak.',
    ru: 'Посещаемость уже отмечена по {date}. Изменение должно начинаться позже.',
  },
  'schedule.changeOutside': {
    en: 'The change must start while this schedule is running.',
    uz: 'O‘zgarish shu jadval davom etayotgan vaqtda boshlanishi kerak.',
    ru: 'Изменение должно начинаться в период действия этого расписания.',
  },
  'schedule.clash.teacher': {
    en: 'On {date} at {time}, {teacher} teaches group “{group}”.',
    uz: '{date} kuni {time} da {teacher} «{group}» guruhida dars o‘tadi.',
    ru: '{date} в {time} {teacher} ведёт занятие в группе «{group}».',
  },
  'schedule.clash.room': {
    en: 'On {date} at {time}, {room} is taken by group “{group}”.',
    uz: '{date} kuni {time} da {room} «{group}» guruhi bilan band.',
    ru: '{date} в {time} {room} занят группой «{group}».',
  },
  'schedule.clash.group': {
    en: 'This group already has a lesson on {date} at {time}.',
    uz: 'Bu guruhda {date} kuni {time} da dars bor.',
    ru: 'У этой группы уже есть занятие {date} в {time}.',
  },
  'lesson.hasAttendance': {
    en: 'Attendance is already taken for this lesson, so it stays where it happened.',
    uz: 'Bu dars uchun davomat olingan, shuning uchun u ko‘chirilmaydi.',
    ru: 'По этому занятию уже отмечена посещаемость, поэтому его нельзя перенести.',
  },
  'lesson.scheduleNotStarted': {
    en: 'This schedule has not started. Edit the schedule instead.',
    uz: 'Bu jadval hali boshlanmagan. O‘rniga jadvalni tahrirlang.',
    ru: 'Это расписание ещё не началось. Вместо этого отредактируйте его.',
  },
  'lesson.scheduleEnded': {
    en: 'This schedule has ended, so its lessons stay as they are.',
    uz: 'Bu jadval tugagan, uning darslari o‘zgarmaydi.',
    ru: 'Это расписание завершено, его занятия не меняются.',
  },
  'lesson.outsideGroup': {
    en: 'A lesson must stay inside the group’s dates.',
    uz: 'Dars guruh sanalari ichida bo‘lishi kerak.',
    ru: 'Занятие должно быть в пределах дат группы.',
  },
  'telegram.badToken': {
    en: 'Telegram did not accept this token: {reason}',
    uz: 'Telegram bu tokenni qabul qilmadi: {reason}',
    ru: 'Telegram не принял этот токен: {reason}',
  },
  'telegram.tokenShape': {
    en: 'This is not a bot token. It looks like 123456789:ABC… and comes from @BotFather.',
    uz: 'Bu bot tokeni emas. Token 123456789:ABC… ko‘rinishida bo‘ladi va uni @BotFather beradi.',
    ru: 'Это не токен бота. Токен выглядит как 123456789:ABC… и его выдаёт @BotFather.',
  },
  'telegram.alreadyAdded': {
    en: '{bot} is already added. Switch its functions on in its card.',
    uz: '{bot} allaqachon qo‘shilgan. Funksiyalarini uning kartasida yoqing.',
    ru: '{bot} уже добавлен. Включите его функции в его карточке.',
  },
  'telegram.refused': {
    en: 'Telegram refused: {reason}. Nothing was changed.',
    uz: 'Telegram rad etdi: {reason}. Hech narsa o‘zgarmadi.',
    ru: 'Telegram отказал: {reason}. Ничего не изменено.',
  },
  'telegram.noAnswer': {
    en: 'Telegram did not answer, so nothing was changed. Try again.',
    uz: 'Telegram javob bermadi, shuning uchun hech narsa o‘zgarmadi. Qayta urinib ko‘ring.',
    ru: 'Telegram не ответил, поэтому ничего не изменено. Попробуйте ещё раз.',
  },
  'telegram.botNotFound': {
    en: 'This bot is no longer here. Refresh the page.',
    uz: 'Bu bot endi yo‘q. Sahifani yangilang.',
    ru: 'Этого бота здесь больше нет. Обновите страницу.',
  },
  'telegramBot.instructions': {
    en:
      'Hello! I am the EduWay debtors bot.\n\n' +
      'Every day — at {time} unless your centre’s director chooses another time — I post the students whose payment is overdue into your group’s Telegram chat.\n\n' +
      'To connect a group:\n' +
      '1. Add me to that Telegram group.\n' +
      '2. In EduWay, open the group’s edit window and enter this Telegram group’s ID in the “Telegram group ID” field.\n\n' +
      'To find the ID, open @userinfobot in Telegram and start it. Among its buttons choose groups, then pick your group from the list: the bot sends you its ID, for example -1001234567890. Enter it with the minus sign.\n\n' +
      'Are you the centre’s director? Open your profile on the EduWay website (top right) and press “Connect Telegram” to choose the sending time, send a list whenever you want and see payment statistics here.',
    uz:
      'Assalomu alaykum! Men EduWay qarzdorlar botiman.\n\n' +
      'Har kuni — markaz direktori boshqa vaqt tanlamagan bo‘lsa, soat {time} da — guruhingizning Telegram guruhiga to‘lov muddati o‘tgan o‘quvchilar ro‘yxatini yuboraman.\n\n' +
      'Guruhni ulash uchun:\n' +
      '1. Meni o‘sha Telegram guruhga qo‘shing.\n' +
      '2. EduWay’da guruhni tahrirlash oynasini oching va «Telegram guruh ID» maydoniga shu Telegram guruhning ID raqamini kiriting.\n\n' +
      'ID raqamni bilish uchun Telegram’da @userinfobot ni oching va ishga tushiring. Uning tugmalaridan guruhlarni tanlang, so‘ng ro‘yxatdan kerakli guruhni tanlang: bot o‘sha guruhning ID raqamini yuboradi, masalan -1001234567890. Uni minus belgisi bilan birga kiriting.\n\n' +
      'Markaz direktorimisiz? EduWay saytida profilingizni oching (yuqori o‘ng burchak) va «Telegramni ulash» tugmasini bosing: shu yerda yuborish vaqtini tanlaysiz, ro‘yxatni xohlagan paytda yuborasiz va to‘lovlar statistikasini ko‘rasiz.',
    ru:
      'Здравствуйте! Я бот должников EduWay.\n\n' +
      'Каждый день — в {time}, если директор центра не выбрал другое время, — я отправляю в Telegram-чат вашей группы список учеников, у которых прошёл срок оплаты.\n\n' +
      'Чтобы подключить группу:\n' +
      '1. Добавьте меня в этот Telegram-чат.\n' +
      '2. В EduWay откройте окно редактирования группы и введите ID этого чата в поле «ID группы Telegram».\n\n' +
      'Чтобы узнать ID, откройте @userinfobot в Telegram и запустите его. В его кнопках выберите группы, затем выберите нужную группу из списка: бот пришлёт её ID, например -1001234567890. Вводите его вместе со знаком минус.\n\n' +
      'Вы директор центра? Откройте свой профиль на сайте EduWay (вверху справа) и нажмите «Подключить Telegram»: здесь вы сможете выбрать время отправки, отправлять список когда угодно и смотреть статистику оплат.',
  },
  // Posted in the support group, all three together, when Telegram has made it a supergroup.
  'supportGroup.moved': {
    en: 'Telegram gave this group a new ID. EduWay support chat keeps working here. To answer a customer, reply to a message posted after this one.',
    uz: 'Telegram bu guruhga yangi ID berdi. EduWay qo‘llab-quvvatlash chati shu yerda ishlashda davom etadi. Mijozga javob berish uchun shu xabardan keyin kelgan xabarga «Javob berish» (Reply) orqali yozing.',
    ru: 'Telegram присвоил этой группе новый ID. Чат поддержки EduWay продолжает работать здесь. Чтобы ответить клиенту, нажмите «Ответить» на сообщении, которое пришло после этого.',
  },
  // The Mini App bot. Short descriptions are capped by Telegram at 120 characters.
  'miniAppBot.greeting': {
    en:
      'Hello! This is EduWay, the ERP for education centres and private schools.\n\n' +
      'Press “Open EduWay” below — or the EduWay button beside the message box — and sign in with your phone number and password, as on the website.',
    uz:
      'Assalomu alaykum! Bu EduWay — o‘quv markazlari va xususiy maktablar uchun ERP.\n\n' +
      'Pastdagi «EduWay’ni ochish» tugmasini — yoki xabar maydoni yonidagi EduWay tugmasini — bosing va saytdagidek telefon raqamingiz va parolingiz bilan kiring.',
    ru:
      'Здравствуйте! Это EduWay — ERP для учебных центров и частных школ.\n\n' +
      'Нажмите «Открыть EduWay» ниже — или кнопку EduWay рядом с полем сообщения — и войдите по номеру телефона и паролю, как на сайте.',
  },
  'miniAppBot.open': { en: 'Open EduWay', uz: 'EduWay’ni ochish', ru: 'Открыть EduWay' },
  'miniAppBot.command': { en: 'Open EduWay', uz: 'EduWay’ni ochish', ru: 'Открыть EduWay' },
  'miniAppBot.description': {
    en: 'EduWay inside Telegram: students, groups, payments and debtors of your education centre or school. Open it with the EduWay button and sign in with your phone number and password, as on the website.',
    uz: 'EduWay Telegram ichida: o‘quv markazingiz yoki maktabingizning o‘quvchilari, guruhlari, to‘lovlari va qarzdorlari. EduWay tugmasi bilan oching va saytdagidek telefon raqamingiz va parolingiz bilan kiring.',
    ru: 'EduWay в Telegram: ученики, группы, оплаты и должники вашего учебного центра или школы. Откройте кнопкой EduWay и войдите по номеру телефона и паролю, как на сайте.',
  },
  'miniAppBot.shortDescription': {
    en: 'EduWay, the ERP for education centres and schools, inside Telegram.',
    uz: 'EduWay — o‘quv markazlari va maktablar uchun ERP, Telegram ichida.',
    ru: 'EduWay — ERP для учебных центров и школ, прямо в Telegram.',
  },
  'debtorsBot.badTime': {
    en: 'Enter the time as HH:MM, for example 09:30.',
    uz: 'Vaqtni SS:DD ko‘rinishida kiriting, masalan 09:30.',
    ru: 'Введите время в виде ЧЧ:ММ, например 09:30.',
  },
  'debtorsBot.codeBad': {
    en: 'This code is not valid or has expired. Get a new one in your profile on the EduWay website.',
    uz: 'Bu kod noto‘g‘ri yoki muddati o‘tgan. EduWay saytida profilingizdan yangisini oling.',
    ru: 'Этот код неверен или устарел. Получите новый в своём профиле на сайте EduWay.',
  },
  'debtorsBot.notLinked': {
    en: 'This Telegram account no longer controls a centre. Connect it again from your profile on the EduWay website.',
    uz: 'Bu Telegram hisobi endi hech qaysi markazni boshqarmaydi. EduWay saytida profilingizdan qayta ulang.',
    ru: 'Этот аккаунт Telegram больше не управляет центром. Подключите его снова в профиле на сайте EduWay.',
  },
  'debtorsBot.linked': {
    en: 'Connected! This Telegram account now controls the debtors bot for {centre}.',
    uz: 'Ulandi! Endi bu Telegram hisobi {centre} uchun qarzdorlar botini boshqaradi.',
    ru: 'Подключено! Теперь этот аккаунт Telegram управляет ботом должников центра {centre}.',
  },
  'debtorsBot.menuOn': {
    en: '{centre}\nThe debtors lists go out every day at {time}.\n\nWhat would you like to do?',
    uz: '{centre}\nQarzdorlar ro‘yxati har kuni soat {time} da yuboriladi.\n\nNima qilamiz?',
    ru: '{centre}\nСписки должников отправляются каждый день в {time}.\n\nЧто сделать?',
  },
  'debtorsBot.menuOff': {
    en: '{centre}\nAutomatic debtors lists are off; you can still send one from here.\n\nWhat would you like to do?',
    uz: '{centre}\nAvtomatik qarzdorlar ro‘yxati o‘chirilgan; uni shu yerdan istalgan payt yuborishingiz mumkin.\n\nNima qilamiz?',
    ru: '{centre}\nАвтоматические списки должников выключены; отправить список можно отсюда.\n\nЧто сделать?',
  },
  'debtorsBot.btnSend': { en: '📋 Send a debtors list now', uz: '📋 Qarzdorlar ro‘yxatini hozir yuborish', ru: '📋 Отправить список должников сейчас' },
  'debtorsBot.btnTime': { en: '⏰ Sending time', uz: '⏰ Yuborish vaqti', ru: '⏰ Время отправки' },
  'debtorsBot.btnStats': { en: '📊 Statistics', uz: '📊 Statistika', ru: '📊 Статистика' },
  'debtorsBot.btnMenu': { en: '« Menu', uz: '« Menyu', ru: '« Меню' },
  'debtorsBot.btnAll': { en: 'All groups', uz: 'Barcha guruhlar', ru: 'Все группы' },
  'debtorsBot.btnAutoOff': { en: 'Turn automatic lists off', uz: 'Avtomatik yuborishni o‘chirish', ru: 'Выключить автоотправку' },
  'debtorsBot.btnAutoOn': { en: 'Turn automatic lists on', uz: 'Avtomatik yuborishni yoqish', ru: 'Включить автоотправку' },
  'debtorsBot.btnTotal': { en: 'So far (all months)', uz: 'Hozirgacha (barcha oylar)', ru: 'На сегодня (все месяцы)' },
  'debtorsBot.btnThisMonth': { en: 'This month', uz: 'Shu oy', ru: 'Этот месяц' },
  'debtorsBot.pickGroup': {
    en: 'Which group’s debtors list should I post in its Telegram chat now?',
    uz: 'Qaysi guruhning qarzdorlar ro‘yxatini uning Telegram guruhiga hozir yuboray?',
    ru: 'Список должников какой группы отправить в её Telegram-чат сейчас?',
  },
  'debtorsBot.noGroups': {
    en: 'No group has a Telegram chat yet. Enter one in “Telegram group ID” on the group form on the website.',
    uz: 'Hali hech bir guruhda Telegram guruhi yo‘q. Saytda guruh oynasidagi «Telegram guruh ID» maydonini to‘ldiring.',
    ru: 'Ни у одной группы ещё нет Telegram-чата. Укажите его в поле «ID группы Telegram» в форме группы на сайте.',
  },
  'debtorsBot.sentOne': { en: '✅ {group}: posted.', uz: '✅ {group}: yuborildi.', ru: '✅ {group}: отправлено.' },
  'debtorsBot.emptyOne': {
    en: '— {group}: nobody owes, nothing posted.',
    uz: '— {group}: qarzdor yo‘q, hech narsa yuborilmadi.',
    ru: '— {group}: должников нет, ничего не отправлено.',
  },
  'debtorsBot.failedOne': {
    en: '⚠️ {group}: Telegram refused ({reason}). Is the bot still in that group?',
    uz: '⚠️ {group}: Telegram rad etdi ({reason}). Bot o‘sha guruhda bormi?',
    ru: '⚠️ {group}: Telegram отказал ({reason}). Бот всё ещё в этой группе?',
  },
  'debtorsBot.sentAll': {
    en: 'Posted in {sent} group(s); {empty} with nobody owing; {failed} refused.',
    uz: '{sent} ta guruhga yuborildi; {empty} tasida qarzdor yo‘q; {failed} tasi rad etildi.',
    ru: 'Отправлено в {sent} групп(ы); в {empty} должников нет; {failed} — отказ.',
  },
  'debtorsBot.timePrompt': {
    en: 'The lists go out every day at {time}. Pick an hour, or type any time as a message, e.g. 09:30.',
    uz: 'Ro‘yxatlar har kuni soat {time} da yuboriladi. Soatni tanlang yoki istalgan vaqtni xabar qilib yozing, masalan 09:30.',
    ru: 'Списки уходят каждый день в {time}. Выберите час или напишите любое время сообщением, например 09:30.',
  },
  'debtorsBot.timeSet': {
    en: 'Done: the lists will go out every day at {time}.',
    uz: 'Tayyor: ro‘yxatlar har kuni soat {time} da yuboriladi.',
    ru: 'Готово: списки будут уходить каждый день в {time}.',
  },
  'debtorsBot.autoIsOff': {
    en: 'Automatic lists are off. Pick an hour (or type a time like 09:30) to turn them back on.',
    uz: 'Avtomatik yuborish o‘chirilgan. Qayta yoqish uchun soatni tanlang (yoki 09:30 kabi vaqtni yozing).',
    ru: 'Автоотправка выключена. Выберите час (или напишите время, например 09:30), чтобы включить её снова.',
  },
  'debtorsBot.statsMonth': {
    en: '📊 {month}\n\nPaid in full: {full}\nPaid partly: {partial}\nNot paid: {none}\n\nBilled: {billed}\nCollected: {collected}\nStill owed: {owed}',
    uz: '📊 {month}\n\nTo‘liq to‘lagan: {full}\nQisman to‘lagan: {partial}\nTo‘lamagan: {none}\n\nHisoblangan: {billed}\nYig‘ilgan: {collected}\nQarz qolgan: {owed}',
    ru: '📊 {month}\n\nОплатили полностью: {full}\nОплатили частично: {partial}\nНе оплатили: {none}\n\nНачислено: {billed}\nСобрано: {collected}\nОсталось долга: {owed}',
  },
  'debtorsBot.statsTotal': {
    en: '📊 So far (all months)\n\nStudents who owe: {students}\nTotal owed: {owed}',
    uz: '📊 Hozirgacha (barcha oylar)\n\nQarzdor o‘quvchilar: {students}\nJami qarz: {owed}',
    ru: '📊 На сегодня (все месяцы)\n\nУчеников с долгом: {students}\nВсего долга: {owed}',
  },
  'group.startDateRequired': {
    en: 'Enter the date the group starts.',
    uz: 'Guruhning boshlanish sanasini kiriting.',
    ru: 'Укажите дату начала группы.',
  },
  'billing.dailyWeekdays': {
    en: 'Choose at least one lesson day for the group.',
    uz: 'Guruh uchun kamida bitta dars kunini tanlang.',
    ru: 'Выберите хотя бы один день занятий группы.',
  },
  'billing.notDaily': {
    en: 'A missed lesson can be marked paid or unpaid only while the centre bills by lessons (Kunlik) and the group has lesson days.',
    uz: 'Qoldirilgan darsni to‘lanadi yoki to‘lanmaydi deb belgilash faqat markaz Kunlik hisoblaganda va guruhda dars kunlari tanlangan bo‘lsa mumkin.',
    ru: 'Отметить пропуск как оплачиваемый или нет можно, только когда центр считает оплату по занятиям (Kunlik) и у группы выбраны дни занятий.',
  },
  'billing.notMissed': {
    en: 'Only a missed lesson (absent or excused) can be marked paid or unpaid.',
    uz: 'Faqat qoldirilgan darsni (kelmadi yoki sababli) to‘lanadi yoki to‘lanmaydi deb belgilash mumkin.',
    ru: 'Оплачиваемым или нет можно отметить только пропуск (не пришёл или по уважительной причине).',
  },
  'lesson.futureAttendance': {
    en: 'This lesson has not happened yet. Attendance is taken on the day.',
    uz: 'Bu dars hali bo‘lmagan. Davomat o‘sha kuni olinadi.',
    ru: 'Это занятие ещё не состоялось. Посещаемость отмечается в день занятия.',
  },
  'lesson.studentNotInGroup': {
    en: 'This student was not in the group on that date.',
    uz: 'Bu o‘quvchi o‘sha kuni guruhda bo‘lmagan.',
    ru: 'Этого ученика не было в группе в тот день.',
  },
  // ── Grading on a lesson (course centres, work item #26) ────────────────────
  'notFound.gradingCategory': {
    en: 'Grading category not found.',
    uz: 'Baholash toifasi topilmadi.',
    ru: 'Категория оценивания не найдена.',
  },
  'gradingCategory.name': {
    en: 'Enter a category name of up to 100 characters.',
    uz: 'Toifa nomini kiriting, ko‘pi bilan 100 ta belgi.',
    ru: 'Введите название категории, не длиннее 100 символов.',
  },
  'gradingCategory.nameTaken': {
    en: 'A grading category with that name already exists.',
    uz: 'Shunday nomli baholash toifasi allaqachon bor.',
    ru: 'Категория оценивания с таким названием уже есть.',
  },
  'gradingCategory.maxPoints': {
    en: 'The most points must be a whole number from 1 to 1000.',
    uz: 'Eng ko‘p ball 1 dan 1000 gacha butun son bo‘lishi kerak.',
    ru: 'Максимум баллов должен быть целым числом от 1 до 1000.',
  },
  'notFound.centreLessonType': {
    en: 'Lesson type not found.',
    uz: 'Dars turi topilmadi.',
    ru: 'Тип занятия не найден.',
  },
  'centreLessonType.name': {
    en: 'Enter a lesson type name of up to 100 characters.',
    uz: 'Dars turi nomini kiriting, ko‘pi bilan 100 ta belgi.',
    ru: 'Введите название типа занятия, не длиннее 100 символов.',
  },
  'centreLessonType.nameTaken': {
    en: 'A lesson type with that name already exists.',
    uz: 'Shunday nomli dars turi allaqachon bor.',
    ru: 'Тип занятия с таким названием уже есть.',
  },
  'centreLessonType.defaultStays': {
    en: 'This type can’t be deleted: a lesson has it until another one is chosen. You can rename it.',
    uz: 'Bu turni o‘chirib bo‘lmaydi: boshqasi tanlanmaguncha har bir dars shu turda bo‘ladi. Nomini o‘zgartirish mumkin.',
    ru: 'Этот тип нельзя удалить: он у каждого занятия, пока не выбран другой. Его можно переименовать.',
  },
  'centreLessonType.deleted': {
    en: 'This lesson type has been deleted in Settings. Choose another one and save again.',
    uz: 'Bu dars turi Sozlamalardan o‘chirilgan. Boshqasini tanlab, qayta saqlang.',
    ru: 'Этот тип занятия удалён в настройках. Выберите другой и сохраните ещё раз.',
  },
  'grading.categoryDeleted': {
    en: '“{category}” has been deleted in Settings. Take it off this lesson and save again.',
    uz: '«{category}» toifasi Sozlamalardan o‘chirilgan. Uni bu darsdan olib tashlab, qayta saqlang.',
    ru: 'Категория «{category}» удалена в настройках. Уберите её с этого занятия и сохраните ещё раз.',
  },
  'grading.categoryTwice': {
    en: '“{category}” is on this lesson twice.',
    uz: '«{category}» toifasi bu darsda ikki marta tanlangan.',
    ru: 'Категория «{category}» выбрана на этом занятии дважды.',
  },
  'grading.studentTwice': {
    en: '{name} has two grades in “{category}”.',
    uz: '{name} uchun «{category}» bo‘yicha ikkita baho yuborilgan.',
    ru: 'У ученика {name} две оценки по категории «{category}».',
  },
  'grading.notAtLesson': {
    en: '{name} was not at the lesson, so they can’t be graded.',
    uz: '{name} darsda bo‘lmagan, uni baholab bo‘lmaydi.',
    ru: 'Ученик {name} не был на занятии, оценить его нельзя.',
  },
  'grading.outOfRange': {
    en: '{name}, “{category}”: a grade is a whole number from 0 to {limit}.',
    uz: '{name}, «{category}»: baho 0 dan {limit} gacha butun son bo‘lishi kerak.',
    ru: '{name}, «{category}»: оценка — целое число от 0 до {limit}.',
  },

  // ── SMS ──────────────────────────────────────────────────────────────────
  // ── Contracts ──────────────────────────────────────────────────────────────
  'notFound.contractTemplate': {
    en: 'Contract template not found.',
    uz: 'Shartnoma shabloni topilmadi.',
    ru: 'Шаблон договора не найден.',
  },
  'notFound.contract': {
    en: 'Contract not found.',
    uz: 'Shartnoma topilmadi.',
    ru: 'Договор не найден.',
  },
  'contract.noFile': {
    en: 'Choose a Word (.docx) file to upload.',
    uz: 'Yuklash uchun Word (.docx) faylni tanlang.',
    ru: 'Выберите файл Word (.docx) для загрузки.',
  },
  'contract.notDocx': {
    en: 'The template must be a Word file in .docx format. An older .doc can be saved as .docx from Word.',
    uz: 'Shablon .docx formatidagi Word fayl bo‘lishi kerak. Eski .doc faylni Word’da .docx qilib saqlash mumkin.',
    ru: 'Шаблон должен быть файлом Word в формате .docx. Старый .doc можно сохранить как .docx в Word.',
  },
  'contract.tooBig': {
    en: 'The template is larger than 5 MB.',
    uz: 'Shablon 5 MB dan katta.',
    ru: 'Шаблон больше 5 МБ.',
  },
  'contract.badTemplate': {
    en: 'The template has a placeholder written wrongly ({detail}). Check that every {placeholder} has both braces.',
    uz: 'Shablonda belgi noto‘g‘ri yozilgan ({detail}). Har bir {belgi} ikkala qavs bilan yozilganini tekshiring.',
    ru: 'В шаблоне неправильно записана метка ({detail}). Проверьте, что у каждой {метки} есть обе скобки.',
  },
  'contract.classSubjectRequired': {
    en: 'Choose the class and the subject this contract is for.',
    uz: 'Shartnoma qaysi sinf va fan uchun ekanini tanlang.',
    ru: 'Выберите класс и предмет, для которых этот договор.',
  },
  'contract.subjectRequired': {
    en: 'Choose the subject this contract is for.',
    uz: 'Shartnoma qaysi fan uchun ekanini tanlang.',
    ru: 'Выберите предмет, для которого этот договор.',
  },
  'contract.pdfUnavailable': {
    en: 'The PDF cannot be made right now. Download the Word file instead, or try again in a minute.',
    uz: 'Hozir PDF yaratib bo‘lmadi. Word faylni yuklab oling yoki birozdan keyin qayta urinib ko‘ring.',
    ru: 'Сейчас не удаётся создать PDF. Скачайте файл Word или попробуйте через минуту.',
  },
  // ── Organization logo ──────────────────────────────────────────────────────
  'organization.logoMissing': {
    en: 'Choose an image to upload.',
    uz: 'Yuklash uchun rasm tanlang.',
    ru: 'Выберите изображение для загрузки.',
  },
  'organization.logoNotImage': {
    en: 'The logo must be a PNG, JPEG or WEBP image.',
    uz: 'Logo PNG, JPEG yoki WEBP rasm bo‘lishi kerak.',
    ru: 'Логотип должен быть изображением PNG, JPEG или WEBP.',
  },
  'organization.logoTooBig': {
    en: 'The logo is larger than 2 MB.',
    uz: 'Logo 2 MB dan katta.',
    ru: 'Логотип больше 2 МБ.',
  },
  // ── Roles and permissions ──────────────────────────────────────────────────
  'auth.permissionDenied': {
    en: 'Your role does not allow this.',
    uz: 'Rolingiz bunga ruxsat bermaydi.',
    ru: 'Ваша роль этого не позволяет.',
  },
  'auth.directorOnly': {
    en: 'Only the director can do this.',
    uz: 'Buni faqat direktor qila oladi.',
    ru: 'Это может сделать только директор.',
  },
  'notFound.role': {
    en: 'Role not found.',
    uz: 'Rol topilmadi.',
    ru: 'Роль не найдена.',
  },
  'role.nameTaken': {
    en: 'A role with that name already exists.',
    uz: 'Bunday nomli rol allaqachon bor.',
    ru: 'Роль с таким названием уже существует.',
  },
  'role.inUse': {
    en: '{count} person(s) hold this role. Give them another role first.',
    uz: 'Bu rol {count} kishida bor. Avval ularga boshqa rol bering.',
    ru: 'Эта роль у {count} человек(а). Сначала назначьте им другую роль.',
  },
  'role.required': {
    en: 'Choose a role for this account.',
    uz: 'Bu hisob uchun rol tanlang.',
    ru: 'Выберите роль для этой учётной записи.',
  },
  'role.directorHasNone': {
    en: 'The director has full access and holds no role.',
    uz: 'Direktor to‘liq huquqqa ega va unga rol berilmaydi.',
    ru: 'У директора полный доступ, роль ему не назначается.',
  },
  'role.directorProtected': {
    en: 'Only the director can change the director’s account or password.',
    uz: 'Direktor hisobi va parolini faqat direktorning o‘zi o‘zgartira oladi.',
    ru: 'Учётную запись и пароль директора может менять только сам директор.',
  },
  'role.strongerThanYours': {
    en: 'The role “{role}” allows more than your own role does, so you cannot give it.',
    uz: '“{role}” roli sizning rolingizdan ko‘proq huquq beradi, shuning uchun uni bera olmaysiz.',
    ru: 'Роль «{role}» даёт больше прав, чем ваша, поэтому вы не можете её назначить.',
  },
  'role.personStronger': {
    en: 'This person’s role allows more than yours, so only someone with at least their rights can change their account.',
    uz: 'Bu xodimning roli sizning rolingizdan kuchliroq, uning hisobini kamida shunday huquqi bor kishi o‘zgartira oladi.',
    ru: 'Роль этого сотрудника даёт больше прав, чем ваша; изменить его учётную запись может только тот, у кого прав не меньше.',
  },
  'role.notYourOwn': {
    en: 'You cannot change your own role. Ask the director.',
    uz: 'O‘z rolingizni o‘zgartira olmaysiz. Direktorga murojaat qiling.',
    ru: 'Нельзя менять собственную роль. Обратитесь к директору.',
  },
  'role.directorCannotBeDisabled': {
    en: 'The director account cannot be disabled.',
    uz: 'Direktor hisobini o‘chirib bo‘lmaydi.',
    ru: 'Учётную запись директора нельзя отключить.',
  },
  // ── Sales CRM ──────────────────────────────────────────────────────────────
  'notFound.lead': {
    en: 'Lead not found.',
    uz: 'Lid topilmadi.',
    ru: 'Лид не найден.',
  },
  'notFound.leadStatus': {
    en: 'Status not found.',
    uz: 'Status topilmadi.',
    ru: 'Статус не найден.',
  },
  'notFound.leadCampaign': {
    en: 'Campaign not found.',
    uz: 'Kampaniya topilmadi.',
    ru: 'Кампания не найдена.',
  },
  'notFound.teamMember': {
    en: 'Team member not found.',
    uz: 'Jamoa a’zosi topilmadi.',
    ru: 'Участник команды не найден.',
  },
  'crm.statusNameTaken': {
    en: 'A status with that name already exists.',
    uz: 'Bunday nomli status allaqachon bor.',
    ru: 'Статус с таким названием уже существует.',
  },
  'crm.statusIsDefault': {
    en: 'This is the status new leads start in. Make another status the default first, then delete this one.',
    uz: 'Yangi lidlar shu statusdan boshlanadi. Avval boshqa statusni asosiy qiling, keyin buni o‘chiring.',
    ru: 'С этого статуса начинаются новые лиды. Сначала сделайте основным другой статус, затем удалите этот.',
  },
  'crm.leadHasOrganization': {
    en: 'An organization has already been created from this lead.',
    uz: 'Bu liddan tashkilot allaqachon yaratilgan.',
    ru: 'Из этого лида уже создана организация.',
  },
  'crm.statusInUse': {
    en: '{count} lead(s) are in this status. Move them to another status first.',
    uz: 'Bu statusda {count} ta lid bor. Avval ularni boshqa statusga o‘tkazing.',
    ru: 'В этом статусе {count} лид(ов). Сначала переведите их в другой статус.',
  },
  'crm.reorderMismatch': {
    en: 'The order must list every status exactly once.',
    uz: 'Tartibda har bir status aynan bir marta bo‘lishi kerak.',
    ru: 'В порядке должен быть каждый статус ровно один раз.',
  },
  'crm.codeCollision': {
    en: 'Could not generate a unique campaign code. Please try again.',
    uz: 'Kampaniya uchun noyob kod yaratib bo‘lmadi. Qayta urinib ko‘ring.',
    ru: 'Не удалось создать уникальный код кампании. Попробуйте ещё раз.',
  },
  'crm.ownerOnlyAssign': {
    en: 'You do not have permission to assign leads.',
    uz: 'Sizda lidlarni biriktirish huquqi yo‘q.',
    ru: 'У вас нет права назначать лиды.',
  },
  'crm.assigneeInvalid': {
    en: 'That person cannot be assigned: they do not exist or are disabled.',
    uz: 'Bu odamni biriktirib bo‘lmaydi: u mavjud emas yoki o‘chirilgan.',
    ru: 'Этого человека нельзя назначить: его нет или он отключён.',
  },
  'crm.noStatuses': {
    en: 'There are no lead statuses. Add one before leads can arrive.',
    uz: 'Lid statuslari yo‘q. Lidlar kelishi uchun avval status qo‘shing.',
    ru: 'Нет статусов лидов. Добавьте статус, чтобы лиды могли поступать.',
  },
  'crm.ownerNotEditable': {
    en: 'The owner account cannot be changed here.',
    uz: 'Egasining hisobini bu yerda o‘zgartirib bo‘lmaydi.',
    ru: 'Учётную запись владельца здесь изменить нельзя.',
  },
  'crm.newLeadTitle': {
    en: 'New lead',
    uz: 'Yangi lid',
    ru: 'Новый лид',
  },
  'crm.assignedTitle': {
    en: 'A lead was assigned to you',
    uz: 'Sizga lid biriktirildi',
    ru: 'Вам назначен лид',
  },
  'crm.commentTitle': {
    en: 'New comment from {name}',
    uz: '{name} yangi izoh qoldirdi',
    ru: 'Новый комментарий от {name}',
  },
  // ── Teacher salaries (course centres) ──────────────────────────────────────
  'notFound.salaryTariff': {
    en: 'Salary tariff not found.',
    uz: 'Ish haqi tarifi topilmadi.',
    ru: 'Тариф зарплаты не найден.',
  },
  'notFound.salaryPayout': {
    en: 'Salary payout not found.',
    uz: 'Ish haqi to‘lovi topilmadi.',
    ru: 'Выплата зарплаты не найдена.',
  },
  'notFound.salaryAdjustment': {
    en: 'KPI or penalty not found.',
    uz: 'KPI yoki jarima topilmadi.',
    ru: 'KPI или штраф не найден.',
  },
  'notFound.skippedLesson': {
    en: 'This teacher has no such skipped lesson.',
    uz: 'Bu o‘qituvchida davomati olinmagan bunday dars yo‘q.',
    ru: 'У этого преподавателя нет такого занятия без посещаемости.',
  },
  'salaryTariff.nameTaken': {
    en: 'A tariff of this type with that name already exists.',
    uz: 'Bu turdagi shunday nomli tarif allaqachon bor.',
    ru: 'Тариф этого типа с таким названием уже существует.',
  },
  'salaryTariff.inUse': {
    en: '{count} teacher(s) are on this tariff. Give them another tariff first, so their pay doesn’t change without anyone noticing.',
    uz: 'Bu tarifda {count} ta o‘qituvchi bor. Ish haqlari bilinmasdan o‘zgarmasligi uchun avval ularga boshqa tarif bering.',
    ru: 'На этом тарифе преподавателей: {count}. Сначала назначьте им другой тариф, чтобы их зарплата не изменилась незаметно.',
  },
  'salary.noTariff': {
    en: 'There is no salary tariff for {month}, so its pay can’t be worked out. A tariff applies from the month it is set.',
    uz: '{month} uchun ish haqi tarifi yo‘q, shuning uchun ish haqini hisoblab bo‘lmaydi. Tarif belgilangan oyidan boshlab amal qiladi.',
    ru: 'На {month} тариф зарплаты не назначен, поэтому её нельзя рассчитать. Тариф действует с месяца, в котором он назначен.',
  },
  'salary.futureMonth': {
    en: '{month} hasn’t started yet.',
    uz: '{month} hali boshlanmagan.',
    ru: '{month} ещё не начался.',
  },
  'salary.amountPositive': {
    en: 'Enter an amount greater than zero.',
    uz: 'Noldan katta summa kiriting.',
    ru: 'Введите сумму больше нуля.',
  },
  'salary.exceedsOwed': {
    en: 'That is more than is owed for {month}. Still owed: {outstanding}.',
    uz: 'Bu {month} uchun qolgan ish haqidan ko‘p. Qolgan: {outstanding}.',
    ru: 'Это больше, чем осталось выплатить за {month}. Осталось: {outstanding}.',
  },
  'salary.nothingOwed': {
    en: 'Nothing is owed for {month}.',
    uz: '{month} uchun to‘lanadigan ish haqi qolmagan.',
    ru: 'За {month} ничего не осталось выплатить.',
  },
  'salary.paidOnFuture': {
    en: 'The payout date can’t be in the future.',
    uz: 'To‘lov sanasi kelajakda bo‘lishi mumkin emas.',
    ru: 'Дата выплаты не может быть в будущем.',
  },
  'salary.payoutCancelled': {
    en: 'This payout is already cancelled.',
    uz: 'Bu to‘lov allaqachon bekor qilingan.',
    ru: 'Эта выплата уже отменена.',
  },
  'salaryAdjustment.amountWhole': {
    en: 'Enter a whole amount in so‘m, greater than zero.',
    uz: 'Summani noldan katta butun so‘mda kiriting.',
    ru: 'Введите сумму в целых сумах, больше нуля.',
  },
  'salaryAdjustment.reasonRequired': {
    en: 'Write the reason.',
    uz: 'Sababini yozing.',
    ru: 'Укажите причину.',
  },
  'salaryAdjustment.beforeStart': {
    en: 'This teacher didn’t work here yet in {month}. If their start date is wrong, correct it first.',
    uz: 'Bu o‘qituvchi {month} oyida hali bu yerda ishlamagan. Ish boshlagan sanasi noto‘g‘ri bo‘lsa, avval uni to‘g‘rilang.',
    ru: 'В {month} этот преподаватель здесь ещё не работал. Если дата начала работы неверна, сначала исправьте её.',
  },
  'salaryAdjustment.lessonOnlyPenalty': {
    en: 'Only a penalty can be given for a skipped lesson.',
    uz: 'Davomati olinmagan dars uchun faqat jarima berish mumkin.',
    ru: 'За занятие без посещаемости можно назначить только штраф.',
  },
  'salaryAdjustment.lessonMonth': {
    en: 'A penalty for a skipped lesson counts in the month of the lesson: {month}.',
    uz: 'Davomati olinmagan dars uchun jarima dars bo‘lgan oyga yoziladi: {month}.',
    ru: 'Штраф за занятие без посещаемости учитывается в месяце этого занятия: {month}.',
  },
  'salaryAdjustment.lessonHasPenalty': {
    en: 'This skipped lesson already has a penalty. Cancel it first to give another.',
    uz: 'Bu dars uchun jarima allaqachon berilgan. Boshqasini berish uchun avval uni bekor qiling.',
    ru: 'За это занятие штраф уже назначен. Чтобы назначить другой, сначала отмените его.',
  },
  'salaryAdjustment.cancelled': {
    en: 'This is already cancelled.',
    uz: 'Bu allaqachon bekor qilingan.',
    ru: 'Это уже отменено.',
  },
  'teacher.hasAdjustments': {
    // Says "salary records" and not which: whoever may delete a teacher need not be allowed to see them.
    en: 'This teacher has salary records, so they can’t be deleted. Mark them inactive instead.',
    uz: 'Bu o‘qituvchining ish haqi bo‘yicha yozuvlari bor, shuning uchun uni o‘chirib bo‘lmaydi. Uning o‘rniga nofaol qiling.',
    ru: 'У этого преподавателя есть записи о зарплате, поэтому его нельзя удалить. Вместо этого сделайте его неактивным.',
  },
  'teacher.hasPayouts': {
    en: 'This teacher has salary payouts on record, so they can’t be deleted. Mark them inactive instead.',
    uz: 'Bu o‘qituvchiga ish haqi to‘langan, shuning uchun uni o‘chirib bo‘lmaydi. Uning o‘rniga nofaol qiling.',
    ru: 'Этому преподавателю выплачивалась зарплата, поэтому его нельзя удалить. Вместо этого сделайте его неактивным.',
  },
  'group.hasPaidLessons': {
    en: 'A teacher has been paid for lessons in this group, so it can’t be deleted. It ends on its own when its lessons end.',
    uz: 'Bu guruhdagi darslar uchun o‘qituvchiga ish haqi to‘langan, shuning uchun uni o‘chirib bo‘lmaydi. Darslari tugaganda guruh o‘zi yakunlanadi.',
    ru: 'Преподавателю уже заплатили за занятия этой группы, поэтому её нельзя удалить. Она завершится сама, когда закончатся занятия.',
  },
  'teacher.leaveBeforeStart': {
    en: 'The last working day can’t be before the start date ({date}).',
    uz: 'Oxirgi ish kuni ish boshlangan sanadan ({date}) oldin bo‘lishi mumkin emas.',
    ru: 'Последний рабочий день не может быть раньше даты начала ({date}).',
  },
  'teacher.leaveInFuture': {
    en: 'The last working day can’t be in the future.',
    uz: 'Oxirgi ish kuni kelajakda bo‘lishi mumkin emas.',
    ru: 'Последний рабочий день не может быть в будущем.',
  },
  'teacher.returnBeforeLeave': {
    en: 'The start date must be after the last working day before it ({date}).',
    uz: 'Ish boshlangan sana undan oldingi oxirgi ish kunidan ({date}) keyin bo‘lishi kerak.',
    ru: 'Дата начала должна быть позже предыдущего последнего рабочего дня ({date}).',
  },
  // ── Students stopped for an unpaid fee (course centres; the owner's decisions of 2026-12-14) ──
  'paymentStop.notStopped': {
    en: 'This student is not stopped in this group any more.',
    uz: 'Bu o‘quvchi endi bu guruhda to‘xtatilmagan.',
    ru: 'Этот ученик уже не остановлен в этой группе.',
  },
  'paymentStop.extraRange': {
    en: 'Choose a day from {from} to {to}.',
    uz: '{from} dan {to} gacha bo‘lgan kunni tanlang.',
    ru: 'Выберите день с {from} по {to}.',
  },
  // The text a payment task is stored with; screens write it from its parts instead.
  'paymentStop.taskText': {
    en: '{student}: fee not paid ({group})',
    uz: '{student}: to‘lov qilinmagan ({group})',
    ru: '{student}: оплата не внесена ({group})',
  },
  'paymentStop.bellTitle': {
    en: 'Stopped for an unpaid fee: {count}',
    uz: 'To‘lov qilinmagani uchun to‘xtatildi: {count}',
    ru: 'Остановлены из-за неоплаты: {count}',
  },
  'paymentStop.bellBody': {
    en: 'There is a task for each student in Tasks.',
    uz: 'Topshiriqlar bo‘limida har bir o‘quvchi uchun topshiriq bor.',
    ru: 'В разделе «Задачи» есть задача по каждому ученику.',
  },
  'attendance.studentStopped': {
    en: '{name} is stopped in this group for an unpaid fee and can’t be marked. Open the lesson again.',
    uz: '{name} to‘lov sababli bu guruhda to‘xtatilgan, uni belgilab bo‘lmaydi. Darsni qaytadan oching.',
    ru: '{name} остановлен в этой группе из-за оплаты, отметить нельзя. Откройте занятие заново.',
  },
  // ── Attendance discipline (course centres; the owner's decisions of 2026-12-12) ──
  'attendance.closed': {
    en: 'Attendance for this lesson is closed: a teacher can take or change it until {time} on the lesson’s day. The director or an administrator can still correct it.',
    uz: 'Bu dars davomati yopilgan: o‘qituvchi uni dars kuni soat {time} gacha olishi yoki o‘zgartirishi mumkin. Direktor yoki administrator hali ham tuzata oladi.',
    ru: 'Посещаемость этого занятия закрыта: преподаватель может отметить или изменить её до {time} в день занятия. Директор или администратор ещё могут её исправить.',
  },
  'teacherBot.notTeacher': {
    en: 'Only a teacher’s own account can connect Telegram for attendance reminders.',
    uz: 'Davomat eslatmalari uchun Telegramni faqat o‘qituvchining o‘z hisobi ulay oladi.',
    ru: 'Подключить Telegram для напоминаний о посещаемости может только аккаунт самого преподавателя.',
  },
  'teacherBot.off': {
    en: 'Attendance reminders in Telegram are switched off at the moment. They come to EduWay’s Notifications.',
    uz: 'Telegramdagi davomat eslatmalari hozircha o‘chirilgan. Ular EduWay’dagi Bildirishnomalarga keladi.',
    ru: 'Напоминания о посещаемости в Telegram сейчас выключены. Они приходят в уведомления EduWay.',
  },
  // Attendance is on another bot than the one they wrote to.
  'teacherBot.elsewhere': {
    en: 'Attendance reminders now come from @{bot}. Open it with the button below and press Start. Until then they come only to EduWay’s Notifications.',
    uz: 'Davomat eslatmalari endi @{bot} orqali keladi. Uni pastdagi tugma bilan oching va Start tugmasini bosing. Ungacha eslatmalar faqat EduWay’dagi Bildirishnomalarga keladi.',
    ru: 'Напоминания о посещаемости теперь приходят от @{bot}. Откройте его кнопкой ниже и нажмите Start. До этого они приходят только в уведомления EduWay.',
  },
  'teacherBot.open': { en: 'Open @{bot}', uz: '@{bot} ni ochish', ru: 'Открыть @{bot}' },
  // A bot that does attendance and not debtors.
  'attendanceBot.instructions': {
    en:
      'Hello! I am the EduWay attendance bot for education centres.\n\n' +
      'I remind teachers to take attendance, send parents’ groups the day’s attendance table at 21:00, and tell the director about lessons without attendance.\n\n' +
      'Are you a teacher or a centre’s director? Open your profile on the EduWay website (top right) and press “Connect Telegram”.\n\n' +
      'To send the table to a parents’ group, add me to that Telegram group and enter its ID in the “Parents’ Telegram group ID” field of the group’s edit window in EduWay.',
    uz:
      'Assalomu alaykum! Men o‘quv markazlari uchun EduWay davomat botiman.\n\n' +
      'O‘qituvchilarga davomatni olishni eslataman, soat 21:00 da ota-onalar guruhlariga kunlik davomat jadvalini yuboraman va davomati olinmagan darslar haqida direktorga xabar beraman.\n\n' +
      'O‘qituvchi yoki markaz direktorimisiz? EduWay saytida profilingizni oching (yuqori o‘ng burchak) va «Telegramni ulash» tugmasini bosing.\n\n' +
      'Jadval ota-onalar guruhiga borishi uchun meni o‘sha Telegram guruhga qo‘shing va uning ID raqamini EduWay’dagi guruhni tahrirlash oynasida «Ota-onalar Telegram guruhi ID» maydoniga kiriting.',
    ru:
      'Здравствуйте! Я бот посещаемости EduWay для учебных центров.\n\n' +
      'Я напоминаю преподавателям отметить посещаемость, в 21:00 отправляю таблицу за день в группы родителей и сообщаю директору о занятиях без посещаемости.\n\n' +
      'Вы преподаватель или директор центра? Откройте свой профиль на сайте EduWay (вверху справа) и нажмите «Подключить Telegram».\n\n' +
      'Чтобы таблица приходила в группу родителей, добавьте меня в эту группу Telegram и введите её ID в поле «ID группы родителей в Telegram» в окне редактирования группы в EduWay.',
  },
  'attendanceBot.directorLinked': {
    en: 'Connected! Lessons without attendance at {centre} will be reported here.',
    uz: 'Ulandi! {centre} markazidagi davomati olinmagan darslar haqida shu yerga xabar keladi.',
    ru: 'Подключено! Сюда будут приходить сообщения о занятиях без посещаемости в центре {centre}.',
  },
  'attendanceBot.menu': {
    en: '{centre}\nLessons whose attendance is not taken by {time} are reported here that evening.\n\nWhat would you like to do?',
    uz: '{centre}\nDavomati soat {time} gacha olinmagan darslar haqida o‘sha kuni kechqurun shu yerga xabar keladi.\n\nNima qilamiz?',
    ru: '{centre}\nО занятиях, где посещаемость не отмечена к {time}, сюда приходит сообщение в тот же вечер.\n\nЧто сделать?',
  },
  'teacherBot.linked': {
    en: 'Connected! EduWay: {name}, {centre}. Attendance reminders will come here.',
    uz: 'Ulandi! EduWay: {name}, {centre}. Davomat eslatmalari shu yerga keladi.',
    ru: 'Подключено! EduWay: {name}, {centre}. Напоминания о посещаемости будут приходить сюда.',
  },
  'teacherBot.status': {
    en: 'This Telegram account gets the attendance reminders of {who}.\n\nTo disconnect it, open your profile on the EduWay website.',
    uz: 'Bu Telegram hisobiga {who} uchun davomat eslatmalari keladi.\n\nUzish uchun EduWay saytida profilingizni oching.',
    ru: 'На этот аккаунт Telegram приходят напоминания о посещаемости: {who}.\n\nЧтобы отключить, откройте свой профиль на сайте EduWay.',
  },
  'attendance.lessonLine': { en: '• {group}, {time}', uz: '• {group}, {time}', ru: '• {group}, {time}' },
  'attendance.remindTitle': { en: 'Take attendance', uz: 'Davomatni oling', ru: 'Отметьте посещаемость' },
  'attendance.remindLesson': {
    en: 'The lesson is over, and its attendance is not taken yet:\n{lessons}\n\nPlease take it. You can until {time} today.',
    uz: 'Dars tugadi, lekin uning davomati hali olinmagan:\n{lessons}\n\nIltimos, davomatni oling. Bugun soat {time} gacha olish mumkin.',
    ru: 'Занятие закончилось, а посещаемость ещё не отмечена:\n{lessons}\n\nПожалуйста, отметьте её. Это можно сделать сегодня до {time}.',
  },
  'attendance.remindDay': {
    en: 'Your lessons for today are over. Attendance is not taken for:\n{lessons}\n\nPlease take it. You can until {time} today.',
    uz: 'Bugungi darslaringiz tugadi. Quyidagi darslar davomati olinmagan:\n{lessons}\n\nIltimos, davomatni oling. Bugun soat {time} gacha olish mumkin.',
    ru: 'Ваши занятия на сегодня закончились. Посещаемость не отмечена:\n{lessons}\n\nПожалуйста, отметьте её. Это можно сделать сегодня до {time}.',
  },
  'attendance.eveningTitle': { en: 'Attendance closes at {time}', uz: 'Davomat soat {time} da yopiladi', ru: 'Посещаемость закроется в {time}' },
  'attendance.evening': {
    en: 'At {time} attendance closes and the reports go to parents. Please take today’s attendance now.',
    uz: 'Soat {time} da davomat yopiladi va ota-onalarga hisobot yuboriladi. Iltimos, bugungi davomatni hozir oling.',
    ru: 'В {time} посещаемость закроется, а родителям уйдут отчёты. Пожалуйста, отметьте сегодняшнюю посещаемость сейчас.',
  },
  'attendance.eveningOpen': {
    en: 'Not taken yet:\n{lessons}',
    uz: 'Hali olinmagan:\n{lessons}',
    ru: 'Ещё не отмечено:\n{lessons}',
  },
  'attendance.eveningDone': {
    en: 'All of today’s lessons are taken. Thank you!',
    uz: 'Bugungi barcha darslar davomati olingan. Rahmat!',
    ru: 'Посещаемость всех сегодняшних занятий отмечена. Спасибо!',
  },
  'attendance.skippedTitle': {
    en: 'Lessons without attendance, {date}',
    uz: 'Davomati olinmagan darslar, {date}',
    ru: 'Занятия без посещаемости, {date}',
  },
  'attendance.skipped': {
    en: '{centre}, {date}\nThese lessons had no attendance by {time}:\n{lines}\n\nTheir groups’ parents got no report today.',
    uz: '{centre}, {date}\nQuyidagi darslar davomati soat {time} gacha olinmadi:\n{lines}\n\nBu guruhlarning ota-onalariga bugun hisobot yuborilmadi.',
    ru: '{centre}, {date}\nУ этих занятий к {time} не было посещаемости:\n{lines}\n\nРодители этих групп сегодня отчёт не получили.',
  },
  'attendance.skippedLine': { en: '• {time} · {group} · {teacher}', uz: '• {time} · {group} · {teacher}', ru: '• {time} · {group} · {teacher}' },
  'attendance.noTeacher': { en: 'no teacher', uz: 'o‘qituvchisiz', ru: 'без преподавателя' },
  // The director's monthly report in the bot.
  'debtorsBot.btnAttendanceAt': { en: '📅 Attendance: @{bot}', uz: '📅 Davomat: @{bot}', ru: '📅 Посещаемость: @{bot}' },
  'debtorsBot.btnDebtorsAt': { en: '📋 Debtors: @{bot}', uz: '📋 Qarzdorlar: @{bot}', ru: '📋 Должники: @{bot}' },
  'debtorsBot.btnAttendance': { en: '📅 Attendance report', uz: '📅 Davomat hisoboti', ru: '📅 Отчёт о посещаемости' },
  'attendanceReport.title': {
    en: '{centre}\nAttendance report, {month}',
    uz: '{centre}\nDavomat hisoboti, {month}',
    ru: '{centre}\nОтчёт о посещаемости, {month}',
  },
  'attendanceReport.empty': {
    en: 'No lesson was closed at 21:00 this month.',
    uz: 'Bu oyda soat 21:00 da yopilgan dars yo‘q.',
    ru: 'В этом месяце в 21:00 не закрывалось ни одного занятия.',
  },
  'attendanceReport.byTeacher': {
    en: 'Skipped / lessons, by teacher:',
    uz: 'O‘qituvchilar bo‘yicha (olinmagan / darslar):',
    ru: 'По преподавателям (без отметки / занятий):',
  },
  'attendanceReport.teacherLine': { en: '{teacher} — {skipped} of {total}', uz: '{teacher} — {total} tadan {skipped} ta', ru: '{teacher} — {skipped} из {total}' },
  'attendanceReport.details': { en: 'Skipped lessons:', uz: 'Davomati olinmagan darslar:', ru: 'Занятия без отметки:' },
  'attendanceReport.detailLine': {
    en: '{date} · {group} · {time} · {teacher}',
    uz: '{date} · {group} · {time} · {teacher}',
    ru: '{date} · {group} · {time} · {teacher}',
  },
  'attendanceReport.filledLater': { en: ' (filled later)', uz: ' (keyin to‘ldirilgan)', ru: ' (заполнено позже)' },
  'attendanceReport.noSkips': { en: 'No lesson was skipped.', uz: 'Davomati olinmagan dars yo‘q.', ru: 'Пропущенных отметок нет.' },
  'attendanceReport.page': { en: 'Page {page} of {pages}', uz: '{pages} sahifadan {page}-sahifa', ru: 'Страница {page} из {pages}' },
  'attendanceReport.btnOlder': { en: '« Back', uz: '« Oldingi', ru: '« Назад' },
  'attendanceReport.btnNewer': { en: 'More »', uz: 'Keyingi »', ru: 'Далее »' },
  // The parents' table, rendered as a picture.
  'attendanceImage.title': { en: 'Attendance', uz: 'Davomat', ru: 'Посещаемость' },
  'attendanceImage.student': { en: 'Student', uz: 'O‘quvchi', ru: 'Ученик' },
  'attendanceImage.present': { en: 'Present', uz: 'Kelgan', ru: 'Был' },
  'attendanceImage.late': { en: 'Late', uz: 'Kechikkan', ru: 'Опоздал' },
  'attendanceImage.absent': { en: 'Absent', uz: 'Kelmagan', ru: 'Не был' },
  'attendanceImage.excused': { en: 'Excused', uz: 'Sababli', ru: 'Уважит.' },
  'attendanceImage.summary': {
    en: '{came} of {total} came',
    uz: '{total} tadan {came} ta keldi',
    ru: 'Пришли {came} из {total}',
  },
  'attendanceImage.caption': { en: '{group}: attendance, {date}', uz: '{group}: davomat, {date}', ru: '{group}: посещаемость, {date}' },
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
