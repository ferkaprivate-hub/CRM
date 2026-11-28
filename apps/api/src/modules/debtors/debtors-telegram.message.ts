import type { DateOnly, DebtorWarningsDto } from '@edu/contracts';

/**
 * A group's morning debtor list, as the owner asked for it: the heading in
 * Uzbek and Russian, then each student with the month they owe for in one
 * word and the amount in so'm. Plain text, so a name with `_` or `<` cannot
 * make Telegram refuse the message. Phone numbers are never included: the
 * Telegram group is the group's own, and everyone in it reads this.
 *
 * Telegram caps a message at 4096 characters, so a long list comes back as
 * several parts, split between lines.
 */
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const LIMIT = 4000;

const som = (amount: number): string => `${String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;
const monthWord = (monthKey: string): string => MONTHS[Number(monthKey.slice(5, 7)) - 1] ?? monthKey;
const dotted = (date: DateOnly): string => `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;

export function debtorsMessage(group: DebtorWarningsDto['groups'][number], today: DateOnly): string[] {
  const lines = group.students.map(
    (s, i) => `${i + 1}. ${s.studentName} — ${s.months.map((m) => monthWord(m.monthKey)).join(', ')} — ${som(s.owed)}`,
  );
  const parts: string[] = [];
  let current = `Qarzdorlar / Должники\n${group.courseName} · ${dotted(today)}\n`;
  for (const line of lines) {
    if (current.length + line.length + 1 > LIMIT) {
      parts.push(current.trimEnd());
      current = '';
    }
    current += `\n${line}`;
  }
  parts.push(current.trim());
  return parts;
}
