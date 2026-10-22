/**
 * Copy for the private-schools page (`/xususiy-maktablar`, `/ru/chastnye-shkoly`,
 * `/en/private-schools`).
 *
 * Every claim here is something the product does today — the academic side
 * described in CLAUDE.md under "Private schools", plus the course-centre
 * screens a school keeps. Nothing aspirational: a search result that promises
 * a feature we lack costs more than it brings. The header, footer and contact
 * strings are shared with the front page (`Landing.copy.ts`).
 */

import type { Language } from '@edu/contracts';

export interface SchoolsCopy {
  metaTitle: string;
  metaDescription: string;
  hero: {
    badge: string;
    title: string;
    accent: string;
    subtitle: string;
    primary: string;
    secondary: string;
    note: string;
  };
  /** Labels inside the stylised journal beside the hero. */
  preview: {
    title: string;
    lesson: string;
    present: string;
    absent: string;
    rows: { name: string; mark: number | null }[];
  };
  academic: { title: string; subtitle: string; items: { title: string; body: string }[] };
  office: { title: string; subtitle: string; items: string[] };
  how: { title: string; subtitle: string; steps: { title: string; body: string }[] };
  cta: { title: string; body: string; button: string; secondary: string };
  /** Breadcrumb name for structured data. */
  crumb: string;
}

const uz: SchoolsCopy = {
  // The plain apostrophe in the <title> and description is the one people type.
  metaTitle: "Xususiy maktab uchun dastur: elektron jurnal va baholar | EduWay",
  metaDescription:
    "Xususiy maktablar uchun bepul boshqaruv tizimi: elektron jurnal, davomat, baholar, dars jadvali, o'quv reja, tabel va to'lovlar bitta joyda. O'zbek, rus va ingliz tillarida.",
  hero: {
    badge: 'Xususiy maktablar uchun',
    title: 'Xususiy maktab uchun',
    accent: 'elektron jurnal va boshqaruv tizimi',
    subtitle:
      'Davomat va baholar, dars jadvali, o‘quv reja, chorak baholari va tabel — maktabning o‘quv ishi bitta tizimda. Bunga to‘lovlar, qarzdorlar, xarajatlar va xodimlar ham qo‘shiladi. Hammasi bepul.',
    primary: 'Maktabni ro‘yxatdan o‘tkazish',
    secondary: 'Hisobga kirish',
    note: 'Ro‘yxatdan o‘tishda «Xususiy maktab» turini tanlang.',
  },
  preview: {
    title: 'Elektron jurnal',
    lesson: '7-A · Matematika · 2-dars',
    present: 'Keldi',
    absent: 'Kelmadi',
    rows: [
      { name: 'Aziza Karimova', mark: 5 },
      { name: 'Bekzod Rahimov', mark: 4 },
      { name: 'Malika Yusupova', mark: null },
      { name: 'Sardor Aliyev', mark: 5 },
    ],
  },
  academic: {
    title: 'Maktabning o‘quv ishi — bitta joyda',
    subtitle: 'O‘qituvchi darsni ochadi, davomatni belgilaydi va baho qo‘yadi; rahbariyat hammasini o‘sha zahoti ko‘radi.',
    items: [
      {
        title: 'Elektron jurnal',
        body: 'Har bir dars uchun davomat va 1–5 baholar. O‘qituvchi darsni o‘sha zahoti jurnalga kiritadi.',
      },
      {
        title: 'Dars jadvali',
        body: 'Haftalik jadval sinf va o‘qituvchi kesimida. Bir sinfga yoki bir o‘qituvchiga bir vaqtda ikki dars qo‘yib bo‘lmaydi.',
      },
      {
        title: 'O‘quv reja',
        body: 'Har bir sinf uchun fanlar va haftalik soatlar, qaysi fanni kim o‘qitishi.',
      },
      {
        title: 'Sinflar',
        body: '7-A, 9-B kabi sinflar, o‘quvchilar ro‘yxati va sinfdan sinfga o‘tish tarixi.',
      },
      {
        title: 'Chorak va yillik baholar',
        body: 'Tizim o‘rtacha bahodan chorak bahosini taklif qiladi, o‘qituvchi tasdiqlaydi. Yopilgan chorakni o‘zgartirib bo‘lmaydi.',
      },
      {
        title: 'Tabel',
        body: 'O‘quvchi tabelini bir tugma bilan chop eting. Har biri o‘z raqamiga ega va keyin ham aynan shu ko‘rinishda ochiladi.',
      },
      {
        title: 'Monitoring va hisobotlar',
        body: 'Davomat va o‘zlashtirish bo‘yicha hisobotlar har safar eng yangi ma’lumotdan tuziladi.',
      },
      {
        title: 'O‘qituvchi kabineti',
        body: 'Har bir o‘qituvchi o‘z darslari, jurnali va baholarini ko‘radi — boshqa sinflarni emas.',
      },
    ],
  },
  office: {
    title: 'Maktab ma’muriyati uchun ham',
    subtitle: 'O‘quv markazlari ishlatadigan barcha imkoniyatlar maktabda ham bor.',
    items: [
      'Oylik to‘lovlar, chegirmalar va qarzdorlar',
      'Xarajatlar va oylik foyda',
      'Word shablondan tayyor shartnomalar, PDF ko‘rinishida ham',
      'Xodimlar, rollar va ruxsatlar',
      'Bir nechta filial',
      'Sinf xonalaridagi kameralardan jonli video',
      'Xodimlarga vazifalar berish',
      'O‘zbek, rus va ingliz tillarida, kompyuter va telefonda',
    ],
  },
  how: {
    title: 'Uch qadamda ishga tushasiz',
    subtitle: 'Siz ariza qoldirasiz — biz maktabingiz hisobini ochamiz.',
    steps: [
      {
        title: 'Ariza qoldiring',
        body: 'Ro‘yxatdan o‘tishda «Xususiy maktab»ni tanlang, maktab nomi va telefon raqamingizni yozing.',
      },
      {
        title: 'Tasdiqlashni kuting',
        body: 'Biz arizani ko‘rib chiqamiz va parolingizni SMS orqali yuboramiz.',
      },
      {
        title: 'O‘quv yilini sozlang',
        body: 'O‘quv yili va choraklar, dars vaqtlari, sinflar va o‘quv reja — keyin jadval va jurnal ishlay boshlaydi.',
      },
    ],
  },
  cta: {
    title: 'Maktabingizni bugun raqamlashtiring',
    body: 'Ro‘yxatdan o‘tish va foydalanish bepul.',
    button: 'Ro‘yxatdan o‘tish',
    secondary: 'Hisobim bor',
  },
  crumb: 'Xususiy maktablar uchun',
};

const ru: SchoolsCopy = {
  metaTitle: 'Программа для частной школы: электронный журнал | EduWay',
  metaDescription:
    'Бесплатная система управления частной школой: электронный журнал, посещаемость, оценки, расписание, учебный план, табель и оплаты в одном месте. На узбекском, русском и английском.',
  hero: {
    badge: 'Для частных школ',
    title: 'Электронный журнал и система управления',
    accent: 'для частной школы',
    subtitle:
      'Посещаемость и оценки, расписание, учебный план, четвертные оценки и табель — вся учебная работа школы в одной системе. Плюс оплаты, должники, расходы и сотрудники. Всё бесплатно.',
    primary: 'Зарегистрировать школу',
    secondary: 'Войти в аккаунт',
    note: 'При регистрации выберите тип «Частная школа».',
  },
  preview: {
    title: 'Электронный журнал',
    lesson: '7-А · Математика · 2-й урок',
    present: 'Был',
    absent: 'Не был',
    rows: [
      { name: 'Азиза Каримова', mark: 5 },
      { name: 'Бекзод Рахимов', mark: 4 },
      { name: 'Малика Юсупова', mark: null },
      { name: 'Сардор Алиев', mark: 5 },
    ],
  },
  academic: {
    title: 'Вся учебная работа школы — в одном месте',
    subtitle: 'Учитель открывает урок, отмечает посещаемость и ставит оценки, а руководство сразу видит всё.',
    items: [
      {
        title: 'Электронный журнал',
        body: 'Посещаемость и оценки от 1 до 5 по каждому уроку. Учитель заносит урок в журнал сразу.',
      },
      {
        title: 'Расписание уроков',
        body: 'Недельное расписание по классам и учителям. Два урока у одного класса или учителя в одно время поставить нельзя.',
      },
      {
        title: 'Учебный план',
        body: 'Предметы и недельные часы для каждого класса и кто какой предмет ведёт.',
      },
      {
        title: 'Классы',
        body: 'Классы вроде 7-А и 9-Б, списки учеников и история переводов из класса в класс.',
      },
      {
        title: 'Четвертные и годовые оценки',
        body: 'Система предлагает оценку за четверть по среднему баллу, учитель подтверждает. Закрытую четверть изменить нельзя.',
      },
      {
        title: 'Табель',
        body: 'Печать табеля ученика одной кнопкой. У каждого свой номер, и позже он открывается ровно таким, каким был напечатан.',
      },
      {
        title: 'Мониторинг и отчёты',
        body: 'Отчёты по посещаемости и успеваемости всегда строятся по самым свежим данным.',
      },
      {
        title: 'Кабинет учителя',
        body: 'Каждый учитель видит свои уроки, журнал и оценки — и не видит чужие классы.',
      },
    ],
  },
  office: {
    title: 'И для администрации школы',
    subtitle: 'Всё, чем пользуются учебные центры, есть и у школы.',
    items: [
      'Ежемесячные оплаты, скидки и должники',
      'Расходы и прибыль за месяц',
      'Договоры из вашего шаблона Word, в том числе в PDF',
      'Сотрудники, роли и права доступа',
      'Несколько филиалов',
      'Живое видео с камер в классах',
      'Задачи для сотрудников',
      'На узбекском, русском и английском, на компьютере и телефоне',
    ],
  },
  how: {
    title: 'Запуск в три шага',
    subtitle: 'Вы оставляете заявку — мы открываем аккаунт школы.',
    steps: [
      {
        title: 'Оставьте заявку',
        body: 'При регистрации выберите «Частная школа» и укажите название школы и свой телефон.',
      },
      {
        title: 'Дождитесь подтверждения',
        body: 'Мы рассмотрим заявку и вышлем пароль по SMS.',
      },
      {
        title: 'Настройте учебный год',
        body: 'Учебный год и четверти, время уроков, классы и учебный план — и расписание с журналом готовы к работе.',
      },
    ],
  },
  cta: {
    title: 'Переведите школу на электронный учёт уже сегодня',
    body: 'Регистрация и работа в системе бесплатны.',
    button: 'Зарегистрировать школу',
    secondary: 'У меня есть аккаунт',
  },
  crumb: 'Для частных школ',
};

const en: SchoolsCopy = {
  metaTitle: 'Private school management system and e-journal | EduWay',
  metaDescription:
    'A free management system for private schools: e-journal, attendance, marks, timetable, curriculum, report cards (Tabel) and payments in one place. In Uzbek, Russian and English.',
  hero: {
    badge: 'For private schools',
    title: 'An e-journal and management system',
    accent: 'for your private school',
    subtitle:
      'Attendance and marks, the timetable, the curriculum, term grades and report cards — all of a school’s academic work in one system, plus payments, debtors, expenses and staff. All free.',
    primary: 'Register your school',
    secondary: 'Sign in',
    note: 'When you register, choose the “Private school” type.',
  },
  preview: {
    title: 'E-journal',
    lesson: '7-A · Maths · Lesson 2',
    present: 'Present',
    absent: 'Absent',
    rows: [
      { name: 'Aziza Karimova', mark: 5 },
      { name: 'Bekzod Rahimov', mark: 4 },
      { name: 'Malika Yusupova', mark: null },
      { name: 'Sardor Aliyev', mark: 5 },
    ],
  },
  academic: {
    title: 'All of the school’s academic work in one place',
    subtitle: 'A teacher opens the lesson, takes the register and gives marks; the management sees it all straight away.',
    items: [
      {
        title: 'E-journal',
        body: 'Attendance and marks from 1 to 5 for every lesson, entered by the teacher as it happens.',
      },
      {
        title: 'Timetable',
        body: 'A weekly timetable by class and by teacher. A class or a teacher can never be given two lessons at once.',
      },
      {
        title: 'Curriculum',
        body: 'Subjects and weekly hours for each grade, and who teaches which subject.',
      },
      {
        title: 'Classes',
        body: 'Classes such as 7-A and 9-B, their students, and every move from one class to another.',
      },
      {
        title: 'Term and year grades',
        body: 'The system suggests the term grade from the average and the teacher confirms it. A closed term cannot be changed.',
      },
      {
        title: 'Report cards (Tabel)',
        body: 'Print a student’s report card in one click. Each has its own number and opens later exactly as it was printed.',
      },
      {
        title: 'Monitoring and reports',
        body: 'Attendance and achievement reports are always built from the latest data.',
      },
      {
        title: 'Teacher accounts',
        body: 'Each teacher sees their own lessons, journal and marks — not other classes.',
      },
    ],
  },
  office: {
    title: 'For the school office, too',
    subtitle: 'Everything education centres use is there for schools as well.',
    items: [
      'Monthly fees, discounts and debtors',
      'Expenses and the month’s profit',
      'Contracts from your own Word template, also as PDF',
      'Staff, roles and permissions',
      'Several branches',
      'Live video from classroom cameras',
      'Tasks for staff',
      'In Uzbek, Russian and English, on computer and phone',
    ],
  },
  how: {
    title: 'Up and running in three steps',
    subtitle: 'You send a request — we open your school’s account.',
    steps: [
      {
        title: 'Send a request',
        body: 'Choose “Private school” when you register, and give the school’s name and your phone number.',
      },
      {
        title: 'Wait for approval',
        body: 'We review the request and send your password by SMS.',
      },
      {
        title: 'Set up the school year',
        body: 'The school year and terms, lesson times, classes and the curriculum — then the timetable and the journal are ready.',
      },
    ],
  },
  cta: {
    title: 'Take your school’s records digital today',
    body: 'Registering and using EduWay is free.',
    button: 'Register your school',
    secondary: 'I already have an account',
  },
  crumb: 'For private schools',
};

export const SCHOOLS_COPY: Record<Language, SchoolsCopy> = { uz, ru, en };
