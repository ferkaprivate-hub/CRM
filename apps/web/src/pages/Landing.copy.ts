/**
 * Landing-page copy in the three languages our customers actually use.
 *
 * It lives beside the page rather than in a general i18n layer on purpose: the
 * marketing copy has nothing in common with the app's own dictionaries.
 * The language itself is the app-wide setting (`@/i18n`).
 */

import type { Language } from '@edu/contracts';

export interface LandingCopy {
  metaTitle: string;
  metaDescription: string;
  nav: {
    features: string;
    how: string;
    contact: string;
    signIn: string;
    register: string;
    dashboard: string;
    menu: string;
    /** The link to the private-schools page, and back from it. */
    schools: string;
    centres: string;
    /** The phone header's language dropdown. */
    language: string;
  };
  hero: {
    badge: string;
    title: string;
    accent: string;
    subtitle: string;
    primary: string;
    secondary: string;
    note: string;
  };
  /** Labels inside the stylised app preview beside the hero. */
  preview: {
    title: string;
    students: string;
    groups: string;
    collected: string;
    debtors: string;
    listTitle: string;
    paid: string;
    pending: string;
    rows: { name: string; group: string; paid: boolean }[];
  };
  features: { title: string; subtitle: string; items: { title: string; body: string }[] };
  /** The band under the features that sends private schools to their own page. */
  schoolsTeaser: { title: string; body: string; link: string };
  how: { title: string; subtitle: string; steps: { title: string; body: string }[] };
  cta: { title: string; body: string; button: string; secondary: string };
  contact: { title: string; body: string; telegram: string; email: string };
  footer: { tagline: string; product: string; account: string; help: string; rights: string };
}

const uz: LandingCopy = {
  metaTitle: "EduWay — o'quv markazlari va maktablar uchun bepul ERP",
  metaDescription:
    "O'quvchilar, guruhlar, oylik to'lovlar, qarzdorlar va xarajatlar bitta tizimda. O'quv markazlari va xususiy maktablar uchun bepul ERP: o'zbek, rus va ingliz tillarida.",
  nav: {
    features: 'Imkoniyatlar',
    how: 'Qanday ishlaydi',
    contact: 'Bog‘lanish',
    signIn: 'Kirish',
    register: 'Ro‘yxatdan o‘tish',
    dashboard: 'Tizimga o‘tish',
    menu: 'Menyu',
    schools: 'Maktablar uchun',
    centres: 'O‘quv markazlari uchun',
    language: 'Til',
  },
  hero: {
    badge: 'Butunlay bepul',
    title: 'O‘quv markazi va maktab uchun',
    accent: 'eng oson ERP',
    subtitle:
      'EduWay — o‘quvchilar, guruhlar, oylik to‘lovlar va xarajatlarni bitta joyda yuritish uchun tizim. Daftar va Excel jadvallarini unuting: kim qancha to‘lagani va kim qarzdorligi doim ko‘z oldingizda.',
    primary: 'Bepul boshlash',
    secondary: 'Hisobga kirish',
    note: 'Karta talab qilinmaydi. Telefon raqamingiz — login.',
  },
  preview: {
    title: 'Boshqaruv paneli',
    students: 'O‘quvchilar',
    groups: 'Guruhlar',
    collected: 'Bu oygi tushum',
    debtors: 'Qarzdorlar',
    listTitle: 'Bu oygi to‘lovlar',
    paid: 'To‘landi',
    pending: 'Kutilmoqda',
    rows: [
      { name: 'Aziza Karimova', group: 'Ingliz tili · B1', paid: true },
      { name: 'Bekzod Rahimov', group: 'Matematika · 9-sinf', paid: true },
      { name: 'Malika Yusupova', group: 'IT · Python', paid: false },
    ],
  },
  features: {
    title: 'Markazni yuritish uchun kerak bo‘lgan hamma narsa',
    subtitle: 'Bitta tizim — tarqoq jadvallar, daftarlar va yo‘qolgan to‘lovlarsiz.',
    items: [
      {
        title: 'O‘quvchilar',
        body: 'Har bir o‘quvchining ma’lumotlari, guruhlari va to‘lov tarixi bitta kartada.',
      },
      {
        title: 'Guruhlar',
        body: 'Guruhlar, o‘qituvchilar, dars jadvali va oylik to‘lov miqdori — hammasi joyida.',
      },
      {
        title: 'To‘lovlar',
        body: 'Oylik hisob-kitob o‘zi shakllanadi, chegirma va stipendiyalar ham hisobga olinadi.',
      },
      {
        title: 'Qarzdorlar',
        body: 'Kim, qaysi oy uchun va qancha qarzdor — bitta sahifada, qidirib o‘tirmasdan.',
      },
      {
        title: 'Xarajatlar',
        body: 'Ijara, oyliklar, kommunal — barcha chiqimlar hisobda, oylik foyda ko‘rinib turadi.',
      },
      {
        title: 'O‘qituvchi va xodimlar',
        body: 'Jamoangiz, ular o‘qitadigan fanlar va tizimga kirish huquqlari.',
      },
      {
        title: 'Hisobotlar',
        body: 'Tushum, qarzdorlik va o‘quvchilar soni bo‘yicha jonli statistika.',
      },
      {
        title: 'Filiallar va xavfsizlik',
        body: 'Bir nechta filial bilan ishlang. Har bir markaz ma’lumoti to‘liq alohida saqlanadi.',
      },
    ],
  },
  schoolsTeaser: {
    title: 'Xususiy maktabmisiz?',
    body: 'Elektron jurnal, davomat va baholar, dars jadvali, o‘quv reja va tabel — maktablar uchun alohida imkoniyatlar.',
    link: 'Maktablar uchun imkoniyatlar',
  },
  how: {
    title: 'Uch qadamda ishga tushasiz',
    subtitle: 'Siz ariza qoldirasiz — biz hisobingizni ochamiz.',
    steps: [
      {
        title: 'Ariza qoldiring',
        body: 'Markaz nomi, ismingiz va telefon raqamingizni yuboring. Bir daqiqa vaqt oladi.',
      },
      {
        title: 'Tasdiqlashni kuting',
        body: 'Biz arizani ko‘rib chiqamiz va parolingizni SMS orqali yuboramiz.',
      },
      {
        title: 'Ishni boshlang',
        body: 'Telefon raqamingiz bilan kiring, guruh va o‘quvchilarni kiriting, birinchi to‘lovni belgilang.',
      },
    ],
  },
  cta: {
    title: 'Bugundan boshlab tartib bilan ishlang',
    body: 'Ro‘yxatdan o‘tish bepul va hech qanday majburiyat yo‘q.',
    button: 'Ro‘yxatdan o‘tish',
    secondary: 'Hisobim bor',
  },
  contact: {
    title: 'Savolingiz bormi?',
    body: 'Telegram botimizga yozing — savolingizga javob beramiz va tizimni ko‘rsatamiz.',
    telegram: 'Telegramda yozish',
    email: 'Email orqali yozish',
  },
  footer: {
    tagline: 'O‘quv markazlari uchun boshqaruv tizimi.',
    product: 'Mahsulot',
    account: 'Hisob',
    help: 'Yordam',
    rights: 'Barcha huquqlar himoyalangan.',
  },
};

const ru: LandingCopy = {
  metaTitle: 'EduWay — бесплатная ERP для учебных центров и школ',
  metaDescription:
    'Ученики, группы, ежемесячные оплаты, должники и расходы в одной системе. Бесплатная ERP для учебных центров и частных школ Узбекистана на узбекском, русском и английском.',
  nav: {
    features: 'Возможности',
    how: 'Как это работает',
    contact: 'Связаться',
    signIn: 'Войти',
    register: 'Регистрация',
    dashboard: 'Перейти в систему',
    menu: 'Меню',
    schools: 'Для школ',
    centres: 'Для учебных центров',
    language: 'Язык',
  },
  hero: {
    badge: 'Полностью бесплатно',
    title: 'Самая простая ERP',
    accent: 'для учебного центра и школы',
    subtitle:
      'EduWay — система учёта учеников, групп, ежемесячных платежей и расходов в одном месте. Забудьте о тетрадях и таблицах: кто сколько заплатил и кто должен — всегда перед глазами.',
    primary: 'Начать бесплатно',
    secondary: 'Войти в аккаунт',
    note: 'Карта не нужна. Ваш номер телефона — это логин.',
  },
  preview: {
    title: 'Панель управления',
    students: 'Ученики',
    groups: 'Группы',
    collected: 'Доход за месяц',
    debtors: 'Должники',
    listTitle: 'Платежи за месяц',
    paid: 'Оплачено',
    pending: 'Ожидается',
    rows: [
      { name: 'Азиза Каримова', group: 'Английский · B1', paid: true },
      { name: 'Бекзод Рахимов', group: 'Математика · 9 класс', paid: true },
      { name: 'Малика Юсупова', group: 'IT · Python', paid: false },
    ],
  },
  features: {
    title: 'Всё, на чём держится работа центра',
    subtitle: 'Одна система — без разрозненных таблиц, тетрадей и потерянных платежей.',
    items: [
      {
        title: 'Ученики',
        body: 'Все данные ученика, его группы и история платежей — в одной карточке.',
      },
      {
        title: 'Группы',
        body: 'Группы, преподаватели, расписание и размер ежемесячной оплаты — всё на месте.',
      },
      {
        title: 'Платежи',
        body: 'Ежемесячные начисления считаются сами, скидки и стипендии учитываются.',
      },
      {
        title: 'Должники',
        body: 'Кто, за какой месяц и сколько должен — на одной странице, без поисков.',
      },
      {
        title: 'Расходы',
        body: 'Аренда, зарплаты, коммунальные — весь учёт затрат и прибыль за месяц.',
      },
      {
        title: 'Преподаватели и сотрудники',
        body: 'Ваша команда, их предметы и доступ в систему.',
      },
      {
        title: 'Отчёты',
        body: 'Живая статистика по выручке, задолженности и количеству учеников.',
      },
      {
        title: 'Филиалы и безопасность',
        body: 'Работайте с несколькими филиалами. Данные каждого центра полностью изолированы.',
      },
    ],
  },
  schoolsTeaser: {
    title: 'Вы частная школа?',
    body: 'Электронный журнал, посещаемость и оценки, расписание, учебный план и табель — отдельные возможности для школ.',
    link: 'Возможности для школ',
  },
  how: {
    title: 'Запуск в три шага',
    subtitle: 'Вы оставляете заявку — мы открываем аккаунт.',
    steps: [
      {
        title: 'Оставьте заявку',
        body: 'Укажите название центра, своё имя и номер телефона. Это займёт минуту.',
      },
      {
        title: 'Дождитесь подтверждения',
        body: 'Мы рассмотрим заявку и вышлем пароль по SMS.',
      },
      {
        title: 'Начните работать',
        body: 'Войдите по номеру телефона, добавьте группы и учеников, отметьте первый платёж.',
      },
    ],
  },
  cta: {
    title: 'Наведите порядок уже сегодня',
    body: 'Регистрация бесплатная и ни к чему не обязывает.',
    button: 'Зарегистрировать центр',
    secondary: 'У меня есть аккаунт',
  },
  contact: {
    title: 'Остались вопросы?',
    body: 'Напишите нашему Telegram-боту — ответим и покажем систему.',
    telegram: 'Написать в Telegram',
    email: 'Написать на почту',
  },
  footer: {
    tagline: 'Система управления для учебных центров.',
    product: 'Продукт',
    account: 'Аккаунт',
    help: 'Помощь',
    rights: 'Все права защищены.',
  },
};

const en: LandingCopy = {
  metaTitle: 'EduWay — free ERP for education centres and schools',
  metaDescription:
    'Students, groups, monthly payments, debtors and expenses in one system. A free ERP for education centres and private schools in Uzbekistan, in Uzbek, Russian and English.',
  nav: {
    features: 'Features',
    how: 'How it works',
    contact: 'Contact',
    signIn: 'Sign in',
    register: 'Register',
    dashboard: 'Go to app',
    menu: 'Menu',
    schools: 'For schools',
    centres: 'For education centres',
    language: 'Language',
  },
  hero: {
    badge: 'Completely free',
    title: 'The easiest ERP for',
    accent: 'education centres and schools',
    subtitle:
      'EduWay keeps students, groups, monthly payments and expenses in one place. No more notebooks and spreadsheets — who has paid and who owes is always in front of you.',
    primary: 'Get started free',
    secondary: 'Sign in',
    note: 'No card required. Your phone number is your login.',
  },
  preview: {
    title: 'Dashboard',
    students: 'Students',
    groups: 'Groups',
    collected: 'Collected this month',
    debtors: 'Debtors',
    listTitle: 'This month’s payments',
    paid: 'Paid',
    pending: 'Pending',
    rows: [
      { name: 'Aziza Karimova', group: 'English · B1', paid: true },
      { name: 'Bekzod Rahimov', group: 'Maths · Grade 9', paid: true },
      { name: 'Malika Yusupova', group: 'IT · Python', paid: false },
    ],
  },
  features: {
    title: 'Everything your centre runs on',
    subtitle: 'One system — no scattered spreadsheets, notebooks or lost payments.',
    items: [
      {
        title: 'Students',
        body: 'Every student’s details, groups and payment history on a single card.',
      },
      {
        title: 'Groups',
        body: 'Groups, teachers, the schedule and the monthly fee — all in one place.',
      },
      {
        title: 'Payments',
        body: 'Monthly bills are worked out for you, with discounts and scholarships applied.',
      },
      {
        title: 'Debtors',
        body: 'Who owes what, for which month — on one page, without hunting for it.',
      },
      {
        title: 'Expenses',
        body: 'Rent, salaries, utilities — every cost tracked, with the month’s profit visible.',
      },
      {
        title: 'Teachers and staff',
        body: 'Your team, the subjects they teach and their access to the system.',
      },
      {
        title: 'Reports',
        body: 'Live figures for revenue, outstanding debt and student numbers.',
      },
      {
        title: 'Branches and security',
        body: 'Run several branches. Each centre’s data is kept completely separate.',
      },
    ],
  },
  schoolsTeaser: {
    title: 'Running a private school?',
    body: 'An e-journal, attendance and marks, the timetable, the curriculum and report cards — features made for schools.',
    link: 'See the school features',
  },
  how: {
    title: 'Up and running in three steps',
    subtitle: 'You send a request — we open your account.',
    steps: [
      {
        title: 'Send a request',
        body: 'Tell us your centre’s name, your name and your phone number. It takes a minute.',
      },
      {
        title: 'Wait for approval',
        body: 'We review the request and send your password by SMS.',
      },
      {
        title: 'Start working',
        body: 'Sign in with your phone number, add groups and students, record the first payment.',
      },
    ],
  },
  cta: {
    title: 'Get organised today',
    body: 'Registration is free and commits you to nothing.',
    button: 'Register your centre',
    secondary: 'I already have an account',
  },
  contact: {
    title: 'Still have questions?',
    body: 'Message our Telegram bot — we will answer and walk you through the system.',
    telegram: 'Message us on Telegram',
    email: 'Email us',
  },
  footer: {
    tagline: 'The management system for education centres.',
    product: 'Product',
    account: 'Account',
    help: 'Help',
    rights: 'All rights reserved.',
  },
};

export const COPY: Record<Language, LandingCopy> = { uz, ru, en };
