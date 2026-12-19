import type { DateOnly, Language, MonthKey } from '@edu/contracts';
import { isoWeekday } from '../school/school.dates';

/**
 * Dates and months as a person reads them, in the three languages of the bot
 * and the parents' table. Uzbek is written out by hand; Node has full ICU, so
 * Russian and English come from `Intl`.
 */

const UZ_MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const UZ_WEEKDAYS = ['dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba'];

const utcNoon = (date: DateOnly): Date =>
  new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), 12));

/** `Dekabr 2026`, `Декабрь 2026`, `December 2026`. */
export function monthName(month: MonthKey, language: Language): string {
  const index = Number(month.slice(5, 7)) - 1;
  if (language === 'uz') return `${UZ_MONTHS[index]} ${month.slice(0, 4)}`;
  const date = new Date(Date.UTC(Number(month.slice(0, 4)), index, 15));
  const name = new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-GB', { month: 'long', timeZone: 'UTC' }).format(date);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`;
}

/** `2026-yil 12-dekabr, juma`, `пятница, 12 декабря 2026 г.`, `Friday 12 December 2026`. */
export function longDate(date: DateOnly, language: Language): string {
  if (language === 'uz') {
    const month = UZ_MONTHS[Number(date.slice(5, 7)) - 1].toLowerCase();
    return `${date.slice(0, 4)}-yil ${Number(date.slice(8, 10))}-${month}, ${UZ_WEEKDAYS[isoWeekday(date) - 1]}`;
  }
  return new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcNoon(date));
}

/** `12.12`: a day in a list that already names the month. */
export function dayMonth(date: DateOnly): string {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}`;
}
