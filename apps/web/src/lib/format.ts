import type { Language } from '@edu/contracts';
import { currentLanguage, currentLocale } from '@/i18n/language';

/**
 * Display formatting — the only place the app turns numbers and dates into
 * text. Everything follows the language on screen; stored values (month keys,
 * ISO dates) are never localized.
 *
 * Uzbek is spelled out by hand rather than left to `Intl`: Chrome ships a
 * trimmed ICU without Uzbek date and number data, and silently falls back to
 * raw patterns — months came out as "2026 M09" and money as "2,110,000".
 * Russian and English data are complete, so those go through `Intl`.
 */

const CURRENCY: Record<Language, string> = {
  uz: 'so‘m',
  ru: 'сум',
  en: 'so’m',
};

const UZ_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
];
const UZ_MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const UZ_WEEKDAYS_SHORT = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];

const isUz = () => currentLanguage() === 'uz';
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pad = (n: number) => String(n).padStart(2, '0');

/** `2110000` → `2 110 000` in Uzbek, per locale otherwise. */
export function formatNumber(n: number): string {
  if (isUz()) {
    const [int, frac] = String(Math.abs(n)).split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return `${n < 0 ? '-' : ''}${grouped}${frac ? `,${frac}` : ''}`;
  }
  return new Intl.NumberFormat(currentLocale()).format(n);
}

export function formatCurrency(amount: number): string {
  return `${formatNumber(Math.round(amount))} ${CURRENCY[currentLanguage()]}`;
}

export function formatDate(date: string | null): string {
  if (!date) return '—';
  const d = new Date(date);
  if (isUz()) return `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}, ${d.getFullYear()}`;
  return d.toLocaleDateString(currentLocale(), { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(date: string | null): string {
  if (!date) return '—';
  const d = new Date(date);
  if (isUz()) return `${formatDate(date)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toLocaleDateString(currentLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** An ISO day → `18-noyabr` / `18 ноября` / `November 18`. */
export function formatDayMonth(isoDay: string): string {
  const d = new Date(`${isoDay}T00:00:00`);
  if (isUz()) return `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}`;
  return d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' });
}

/** An ISO day → `18-noy` / `18 нояб.` / `Nov 18`, for a calendar square. */
export function formatDayMonthShort(isoDay: string): string {
  const d = new Date(`${isoDay}T00:00:00`);
  if (isUz()) return `${d.getDate()}-${UZ_MONTHS_SHORT[d.getMonth()]}`;
  return d.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' });
}

/** A `Date` → `Sentabr 2026` / `сентябрь 2026 г.` / `September 2026`. */
export function getMonthLabel(date: Date): string {
  if (isUz()) return `${capitalize(UZ_MONTHS[date.getMonth()])} ${date.getFullYear()}`;
  return date.toLocaleDateString(currentLocale(), { year: 'numeric', month: 'long' });
}

/** A month key (`2026-09`) → its long label. */
export function formatMonth(monthKey: string): string {
  return getMonthLabel(new Date(`${monthKey.slice(0, 7)}-01T00:00:00`));
}

/**
 * Month keys → `yanvar` / `январь` / `January`, as the months a debt is for:
 * `dekabr 2026, yanvar`. A year is said only when it is not `year`.
 */
export function formatMonthNames(monthKeys: readonly string[], year: string): string {
  return monthKeys
    .map((key) => {
      const d = new Date(`${key.slice(0, 7)}-01T00:00:00`);
      const name = isUz() ? UZ_MONTHS[d.getMonth()] : d.toLocaleDateString(currentLocale(), { month: 'long' });
      return key.slice(0, 4) === year ? name : `${name} ${key.slice(0, 4)}`;
    })
    .join(', ');
}

/** A month (0 = January) → `Sen` / `Сент.` / `Sep`, for a month picker. */
export function formatMonthShortName(month: number): string {
  if (isUz()) return capitalize(UZ_MONTHS_SHORT[month]);
  return capitalize(new Date(2000, month, 1).toLocaleDateString(currentLocale(), { month: 'short' }));
}

/** A month key (`2026-09`) → `sen 26` / `сент. 26` / `Sep 26`. */
export function formatShortMonth(monthKey: string): string {
  const d = new Date(`${monthKey.slice(0, 7)}-01T00:00:00`);
  if (isUz()) return `${UZ_MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
  return d.toLocaleDateString(currentLocale(), { month: 'short', year: '2-digit' });
}

/** An ISO day (`2026-09-11`) → its short weekday name. */
export function formatWeekday(isoDay: string): string {
  const d = new Date(`${isoDay}T00:00:00`);
  if (isUz()) return UZ_WEEKDAYS_SHORT[d.getDay()];
  return d.toLocaleDateString(currentLocale(), { weekday: 'short' });
}

export function getMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
