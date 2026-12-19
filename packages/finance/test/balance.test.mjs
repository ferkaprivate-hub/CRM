// What is late, what a student's page adds up to, and what a centre expects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanceOf, buildPaymentTimeline, isLate, unrecordedFees } from '../dist/index.mjs';

const course = { monthlyFee: 500000, startDate: '2026-10-01', endDate: null };
const student = (change = {}) => ({ studentId: 's', courseId: 'c', enrollmentDate: '2026-10-01', individualMonthlyFee: null, ...change });
const row = (month, amount, amountPaid, change = {}) => ({
  id: `p${month}`, studentId: 's', courseId: 'c', amount, amountPaid, billingMonth: `${month}-01`, dueDate: null,
  status: amountPaid >= amount ? 'paid' : amountPaid > 0 ? 'partial' : 'pending', paymentType: 'monthly', paymentMethod: null, ...change,
});
const months = (payments, today, { who = student(), group = course, centre = true, discounts = [], uncharged = [] } = {}) =>
  buildPaymentTimeline(who, group, payments, today.slice(0, 7), discounts, {
    ...(centre ? { dueDay: 5, today } : {}), unchargedDates: uncharged,
  });

test('a month never recorded is owed after its due date', () => {
  const entries = months([], '2026-12-19');
  assert.deepEqual(balanceOf(entries, '2026-12-19'), { billed: 1500000, paid: 0, outstanding: 1500000, overpaid: 0, lateMonths: 3 });
});

test('days 1 to 5: the new month is neither billed nor owed yet', () => {
  for (const [today, outstanding] of [['2026-12-01', 1000000], ['2026-12-05', 1000000], ['2026-12-06', 1500000]]) {
    const b = balanceOf(months([], today), today);
    assert.deepEqual([b.outstanding, b.billed], [outstanding, outstanding]);
  }
});

test('paid before the due date counts as billed and paid, and nothing is owed', () => {
  const b = balanceOf(months([row('2026-10', 500000, 500000), row('2026-11', 500000, 500000), row('2026-12', 500000, 200000)], '2026-12-03'), '2026-12-03');
  assert.deepEqual([b.billed, b.paid, b.outstanding], [1200000, 1200000, 0]);
  const after = balanceOf(months([row('2026-10', 500000, 500000), row('2026-11', 500000, 500000), row('2026-12', 500000, 200000)], '2026-12-06'), '2026-12-06');
  assert.deepEqual([after.billed, after.paid, after.outstanding], [1500000, 1200000, 300000]);
});

test('an overpaid Kunlik month: the difference is neither billed nor owed', () => {
  const group = { ...course, startDate: '2026-12-01', billingType: 'daily', billingWeekdays: [1, 3, 5] };
  const entries = months([row('2026-12', 400000, 500000, { status: 'paid' })], '2026-12-19', { group, who: student({ enrollmentDate: '2026-12-01' }) });
  assert.deepEqual(balanceOf(entries, '2026-12-19'), { billed: 400000, paid: 500000, outstanding: 0, overpaid: 100000, lateMonths: 0 });
});

test('a month that costs nothing adds nothing', () => {
  const b = balanceOf(months([], '2026-12-19', { who: student({ individualMonthlyFee: 0 }) }), '2026-12-19');
  assert.deepEqual([b.billed, b.paid, b.outstanding, b.lateMonths], [0, 0, 0, 0]);
});

test('a group with an end date: months to come are not owed', () => {
  const entries = months([], '2026-12-19', { group: { ...course, endDate: '2027-06-30' } });
  assert.equal(entries.length, 9);
  assert.equal(balanceOf(entries, '2026-12-19').outstanding, 1500000);
});

test('a school: a month is owed once it is over, recorded or not', () => {
  const entries = months([row('2026-11', 500000, 200000)], '2026-12-19', { centre: false });
  assert.deepEqual(entries.map((e) => [e.monthKey, isLate(e, '2026-12-19')]), [['2026-10', true], ['2026-11', true], ['2026-12', false]]);
  assert.equal(balanceOf(entries, '2026-12-19').outstanding, 800000);
});

test('expected: the months without a record, up to the month asked for', () => {
  const entries = months([row('2026-11', 450000, 450000)], '2026-12-19', { group: { ...course, endDate: '2027-06-30' } });
  assert.equal(unrecordedFees(entries, { from: '2026-12', to: '2026-12' }), 500000);
  assert.equal(unrecordedFees(entries, { to: '2026-12' }), 1000000);
  assert.equal(unrecordedFees(entries, { from: '2026-11', to: '2026-11' }), 0);
});
