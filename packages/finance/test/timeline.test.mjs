// When a month falls due (the owner's decisions of 2026-11-27 and 2026-12-15),
// run against the built package like salary.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPaymentTimeline } from '../dist/index.mjs';

const course = { monthlyFee: 400000, startDate: '2026-09-01', endDate: null };
const student = (enrollmentDate) => ({ studentId: 's', courseId: 'c', enrollmentDate, individualMonthlyFee: null });
const row = (billingMonth, change = {}) => ({
  id: 'p', studentId: 's', courseId: 'c', amount: 400000, amountPaid: 0, billingMonth, dueDate: null,
  status: 'pending', paymentType: 'monthly', paymentMethod: null, ...change,
});
/** January 2027 as a centre sees it on `today`; `options` replaces the centre's own. */
const january = (payment, today, { start = '2026-09-01', options = { dueDay: 5 } } = {}) =>
  buildPaymentTimeline(student(start), course, [payment], '2027-01', [], { ...options, ...(options.dueDay ? { today } : {}) })
    .find((e) => e.monthKey === '2027-01');

test('a centre: a row without a due date is due on the 5th, like a month without a row', () => {
  const before = january(row('2027-01-01'), '2027-01-05');
  assert.equal(before.dueDate, '2027-01-05');
  assert.equal(before.status, 'unpaid');
  const after = january(row('2027-01-01'), '2027-01-06');
  assert.equal(after.dueDate, '2027-01-05');
  assert.equal(after.status, 'overdue');
  const noRow = buildPaymentTimeline(student('2026-09-01'), course, [], '2027-01', [], { dueDay: 5, today: '2027-01-06' }).at(-1);
  assert.deepEqual([noRow.dueDate, noRow.status], [after.dueDate, after.status]);
});

test('a centre: part paid without a due date is due on the 5th too, and stays "partial"', () => {
  const paid = { amountPaid: 100000, status: 'partial' };
  for (const today of ['2027-01-05', '2027-01-06']) {
    const entry = january(row('2027-01-01', paid), today);
    assert.deepEqual([entry.dueDate, entry.status, entry.owed], ['2027-01-05', 'partial', 300000]);
  }
});

test('a centre: a due date that was typed counts as typed, a later one too', () => {
  const typed = row('2027-01-01', { dueDate: '2027-01-20' });
  assert.deepEqual([january(typed, '2027-01-06').dueDate, january(typed, '2027-01-06').status], ['2027-01-20', 'unpaid']);
  assert.equal(january(typed, '2027-01-20').status, 'unpaid');
  assert.equal(january(typed, '2027-01-21').status, 'overdue');
});

test('a centre: the first month of someone who started after the 5th is due after the 3rd lesson, row or no row', () => {
  const options = { dueDay: 5, firstMonthDueDate: '2027-01-15' };
  const on = (today) => january(row('2027-01-01'), today, { start: '2027-01-11', options });
  assert.deepEqual([on('2027-01-15').dueDate, on('2027-01-15').status], ['2027-01-15', 'unpaid']);
  assert.equal(on('2027-01-16').status, 'overdue');
  // Only the first month moves.
  const february = buildPaymentTimeline(student('2027-01-11'), course, [row('2027-02-01')], '2027-02', [], { ...options, today: '2027-02-06' }).at(-1);
  assert.deepEqual([february.dueDate, february.status], ['2027-02-05', 'overdue']);
});

test('a school: a row without a due date keeps none, and is not overdue by itself', () => {
  const entry = january(row('2027-01-01'), '2027-03-01', { options: {} });
  assert.deepEqual([entry.dueDate, entry.status], [null, 'unpaid']);
  const typed = january(row('2027-01-01', { dueDate: '2027-01-20' }), '2027-03-01', { options: {} });
  assert.deepEqual([typed.dueDate, typed.status], ['2027-01-20', 'unpaid']);
});

test('a one-time payment is never a month', () => {
  const entry = january(row('2027-01-01', { paymentType: 'one_time' }), '2027-01-06');
  assert.deepEqual([entry.paymentId, entry.dueDate], [null, '2027-01-05']);
});
