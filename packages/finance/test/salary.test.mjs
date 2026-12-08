// The salary engine's rules, run with Node's own test runner against the built
// package (`pnpm --filter @edu/finance test` builds first through turbo).
// Plain JavaScript on purpose: no loader, no dependency.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daysWorkedIn, salaryForMonth, salaryStatus, salaryTermsFor } from '../dist/index.mjs';

const perLesson = { type: 'per_lesson', tariffId: 't1', tariffName: 'Standard', rate: 80000 };
const perStudent = { type: 'per_student', tariffId: 't2', tariffName: 'Per head', rate: 25000 };
const monthly = { type: 'monthly', tariffId: 't3', tariffName: 'Full-time', rate: 4000000 };
const counts = (present, late = 0) => ({ present, late, absent: 0, excused: 0, total: present + late });
const lesson = (date, saved, present = 0, late = 0) => ({ date, attendanceSaved: saved, counts: saved ? counts(present, late) : null });
const run = (input, today = '2026-12-31') => salaryForMonth({ periods: [], lessons: [], paid: 0, ...input }, { today });

test('per lesson: only lessons with attendance saved count', () => {
  const r = run({
    month: '2026-11',
    terms: perLesson,
    lessons: [lesson('2026-11-02', true, 5), lesson('2026-11-04', true, 0), lesson('2026-11-06', false), lesson('2026-11-09', true, 3)],
  });
  assert.equal(r.lessonCount, 3);
  assert.equal(r.total, 240000);
  assert.deepEqual(r.counted.map((l) => l.amount), [80000, 80000, 80000]);
});

test('per lesson: a lesson in another month does not count (a moved lesson counts on its real day)', () => {
  const r = run({ month: '2026-11', terms: perLesson, lessons: [lesson('2026-10-31', true, 4), lesson('2026-12-01', true, 4)] });
  assert.equal(r.lessonCount, 0);
  assert.equal(r.total, 0);
  assert.equal(r.status, 'none');
});

test('per student: came and late count, absent and excused do not', () => {
  const marked = { date: '2026-11-02', attendanceSaved: true, counts: { present: 6, late: 2, absent: 3, excused: 1, total: 12 } };
  const r = run({ month: '2026-11', terms: perStudent, lessons: [marked, lesson('2026-11-04', true, 0, 0)] });
  assert.equal(r.studentCount, 8);
  assert.equal(r.total, 200000);
  // A lesson nobody came to is listed, and earns nothing.
  assert.equal(r.lessonCount, 2);
  assert.deepEqual(r.counted.map((l) => [l.came, l.amount]), [[8, 200000], [0, 0]]);
});

test('per student: an unsaved register counts nothing', () => {
  const r = run({ month: '2026-11', terms: perStudent, lessons: [lesson('2026-11-02', false)] });
  assert.equal(r.total, 0);
});

test('monthly: a whole month', () => {
  const r = run({ month: '2026-11', terms: monthly, periods: [{ startedOn: '2026-03-01', endedOn: null }] });
  assert.equal(r.daysWorked, 30);
  assert.equal(r.daysInMonth, 30);
  assert.equal(r.total, 4000000);
});

test('monthly: starting on the 16th of a 30-day month earns 15/30', () => {
  const r = run({ month: '2026-11', terms: monthly, periods: [{ startedOn: '2026-11-16', endedOn: null }] });
  assert.equal(r.daysWorked, 15);
  assert.equal(r.total, 2000000);
});

test('monthly: leaving on the 10th earns 10/30', () => {
  const r = run({ month: '2026-11', terms: monthly, periods: [{ startedOn: '2026-01-10', endedOn: '2026-11-10' }] });
  assert.equal(r.daysWorked, 10);
  assert.equal(r.total, Math.round((4000000 * 10) / 30));
});

test('monthly: starting and leaving in the same month', () => {
  assert.equal(daysWorkedIn('2026-11', [{ startedOn: '2026-11-05', endedOn: '2026-11-20' }]), 16);
});

test('monthly: leaving and coming back in one month counts both periods', () => {
  const periods = [
    { startedOn: '2026-01-01', endedOn: '2026-11-05' },
    { startedOn: '2026-11-20', endedOn: null },
  ];
  assert.equal(daysWorkedIn('2026-11', periods), 5 + 11);
});

test('monthly: a period that ended before the month is worth nothing', () => {
  const r = run({ month: '2026-12', terms: monthly, periods: [{ startedOn: '2026-01-01', endedOn: '2026-11-30' }] });
  assert.equal(r.daysWorked, 0);
  assert.equal(r.total, 0);
  assert.equal(r.status, 'none');
});

test('monthly: February, 28 and 29 days', () => {
  assert.equal(daysWorkedIn('2027-02', [{ startedOn: '2027-02-15', endedOn: null }]), 14);
  assert.equal(run({ month: '2027-02', terms: monthly, periods: [{ startedOn: '2027-02-15', endedOn: null }] }).total, 2000000);
  assert.equal(daysWorkedIn('2028-02', [{ startedOn: '2028-01-01', endedOn: null }]), 29);
});

test('monthly: rounds to whole so‘m', () => {
  const r = run({ month: '2026-12', terms: { ...monthly, rate: 1000000 }, periods: [{ startedOn: '2026-12-17', endedOn: null }] });
  assert.equal(r.daysWorked, 15);
  assert.equal(r.total, 483871);
});

test('monthly: lessons do not matter', () => {
  const r = run({ month: '2026-11', terms: monthly, periods: [{ startedOn: '2026-01-01', endedOn: null }], lessons: [lesson('2026-11-02', true, 9)] });
  assert.equal(r.lessonCount, 0);
  assert.equal(r.total, 4000000);
});

test('terms: a new amount from March leaves February alone', () => {
  const tariffs = new Map([['a', { id: 'a', type: 'per_lesson', name: 'Standard', rates: [{ fromMonth: '2026-01', amount: 70000 }, { fromMonth: '2026-03', amount: 80000 }] }]]);
  const terms = [{ fromMonth: '2026-01', tariffId: 'a' }];
  assert.equal(salaryTermsFor('2026-02', terms, tariffs).rate, 70000);
  assert.equal(salaryTermsFor('2026-03', terms, tariffs).rate, 80000);
  assert.equal(salaryTermsFor('2026-07', terms, tariffs).rate, 80000);
});

test('terms: tariff A, then B from April; then none', () => {
  const tariffs = new Map([
    ['a', { id: 'a', type: 'per_lesson', name: 'A', rates: [{ fromMonth: '2026-01', amount: 70000 }] }],
    ['b', { id: 'b', type: 'monthly', name: 'B', rates: [{ fromMonth: '2026-01', amount: 3000000 }] }],
  ]);
  const terms = [
    { fromMonth: '2026-01', tariffId: 'a' },
    { fromMonth: '2026-04', tariffId: 'b' },
    { fromMonth: '2026-09', tariffId: null },
  ];
  assert.equal(salaryTermsFor('2026-03', terms, tariffs).tariffName, 'A');
  assert.equal(salaryTermsFor('2026-04', terms, tariffs).type, 'monthly');
  assert.equal(salaryTermsFor('2026-09', terms, tariffs), null);
});

test('terms: a month before the first tariff has none', () => {
  const tariffs = new Map([['a', { id: 'a', type: 'per_lesson', name: 'A', rates: [{ fromMonth: '2026-05', amount: 1 }] }]]);
  assert.equal(salaryTermsFor('2026-04', [{ fromMonth: '2026-05', tariffId: 'a' }], tariffs), null);
  const r = run({ month: '2026-04', terms: null, paid: 0 });
  assert.equal(r.total, null);
  assert.equal(r.status, 'noTariff');
  assert.equal(r.owed, 0);
});

test('status follows the amounts', () => {
  assert.equal(salaryStatus(null, 0), 'noTariff');
  assert.equal(salaryStatus(0, 0), 'none');
  assert.equal(salaryStatus(100, 0), 'unpaid');
  assert.equal(salaryStatus(100, 40), 'partial');
  assert.equal(salaryStatus(100, 100), 'paid');
  assert.equal(salaryStatus(100, 140), 'overpaid');
  assert.equal(salaryStatus(0, 10), 'overpaid');
});

test('a month paid above what it is worth now shows overpaid, nothing owed', () => {
  const r = run({ month: '2026-11', terms: perLesson, lessons: [lesson('2026-11-02', true, 3)], paid: 100000 });
  assert.equal(r.total, 80000);
  assert.equal(r.owed, 0);
  assert.equal(r.overpaid, 20000);
  assert.equal(r.status, 'overpaid');
});

test('a partly paid month owes the rest', () => {
  const r = run({ month: '2026-11', terms: perLesson, lessons: [lesson('2026-11-02', true), lesson('2026-11-03', true)], paid: 50000 });
  assert.equal(r.owed, 110000);
  assert.equal(r.status, 'partial');
});

test('running is true only for today’s month; the monthly figure is the whole month', () => {
  const periods = [{ startedOn: '2026-01-01', endedOn: null }];
  const now = run({ month: '2026-12', terms: monthly, periods }, '2026-12-08');
  assert.equal(now.running, true);
  assert.equal(now.total, 4000000);
  assert.equal(run({ month: '2026-11', terms: monthly, periods }, '2026-12-08').running, false);
});
