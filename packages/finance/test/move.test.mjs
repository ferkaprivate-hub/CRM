// Moving a student to another group (the owner's decisions of 2026-12-17, work
// item #23, board/designs/move-student.md), run against the built package.
//
// December 2026 starts on a Tuesday. Groups meeting Monday, Friday and Saturday
// have 12 lessons in it: 4, 5, 7, 11, 12, 14, 18, 19, 21, 25, 26, 28. A last day
// of the 14th leaves 6 of them in the old group, and a start on the 15th 6 in the new.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPaymentTimeline, chargeForMonth, planMove, splitLessonDates } from '../dist/index.mjs';

const MON_FRI_SAT = [1, 5, 6];
const group = (monthlyFee, change = {}) => ({
  monthlyFee,
  startDate: '2026-09-01',
  endDate: null,
  billingType: 'monthly',
  billingWeekdays: MON_FRI_SAT,
  ...change,
});
const left = (change = {}) => ({
  studentId: 's', courseId: 'a', enrollmentDate: '2026-09-01', individualMonthlyFee: null,
  endedOn: '2026-12-14', endedByMove: true, ...change,
});
const joined = (change = {}) => ({
  studentId: 's', courseId: 'b', enrollmentDate: '2026-12-15', individualMonthlyFee: null, startedByMove: true, ...change,
});
const paid = (monthKey, amountPaid, change = {}) => ({
  monthKey, amount: 400000, amountPaid, paymentMethod: 'cash', paidAt: `${monthKey}-02T09:00:00.000Z`, ...change,
});
/** The new group's months from December, each at what it costs him there. */
const months = (course, count = 13, enrollment = joined()) =>
  Array.from({ length: count }, (_, i) => {
    const monthKey = i === 0 ? '2026-12' : `${2027 + Math.floor((i - 1) / 12)}-${String(((i - 1) % 12) + 1).padStart(2, '0')}`;
    return { monthKey, cost: chargeForMonth(enrollment, course, monthKey).amount };
  });
/** Nothing created or lost: kept + moved = paid, and every moved so'm landed somewhere. */
const balances = (plan, oldMonths) => {
  const before = oldMonths.reduce((sum, m) => sum + m.amountPaid, 0);
  assert.equal((plan.oldMonth?.amountPaid ?? 0) + plan.moving, before);
  assert.equal(plan.newMonths.reduce((sum, m) => sum + m.moved, 0), plan.moving);
};

const A = group(400000);
const share = chargeForMonth(left(), A, '2026-12');

test('the design: the old group keeps its 6 of 12 December lessons', () => {
  assert.deepEqual(splitLessonDates(A, '2026-12').length, 12);
  assert.deepEqual([share.amount, share.lessons], [200000, { charged: 6, total: 12 }]);
});

test('the design: the new group at the same fee, December is paid and January is the full fee', () => {
  const B = group(400000);
  const oldMonths = [paid('2026-12', 400000)];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(B) });
  assert.deepEqual(plan.oldMonth, { amount: 200000, amountPaid: 200000 });
  assert.equal(plan.moving, 200000);
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.cost, m.paid, m.owed]), [['2026-12', 200000, 200000, 0]]);
  assert.deepEqual([plan.owed, plan.leftOver], [0, 0]);
  assert.equal(chargeForMonth(joined(), B, '2027-01').amount, 400000);
  assert.deepEqual([plan.newMonths[0].paymentMethod, plan.newMonths[0].paidAt], ['cash', '2026-12-02T09:00:00.000Z']);
  balances(plan, oldMonths);
});

test('the design: a dearer new group, December costs 250,000 there and he owes 50,000', () => {
  const B = group(500000);
  const oldMonths = [paid('2026-12', 400000)];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(B) });
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.cost, m.paid, m.owed]), [['2026-12', 250000, 200000, 50000]]);
  assert.deepEqual([plan.owed, plan.leftOver], [50000, 0]);
  // Not fully paid: no date it was paid on.
  assert.equal(plan.newMonths[0].paidAt, null);
  balances(plan, oldMonths);
});

test('the design: a cheaper new group, 50,000 left over goes to January, which then owes 250,000', () => {
  const B = group(300000);
  const oldMonths = [paid('2026-12', 400000)];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(B) });
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.cost, m.paid, m.owed]), [
    ['2026-12', 150000, 150000, 0],
    ['2027-01', 300000, 50000, 250000],
  ]);
  assert.deepEqual([plan.owed, plan.leftOver], [250000, 50000]);
  assert.deepEqual(plan.newMonths[1].fromMonths, ['2026-12']);
  balances(plan, oldMonths);
});

test('a month paid ahead moves whole: paid in the new group at the same fee, its old row goes', () => {
  const oldMonths = [paid('2026-12', 400000), paid('2027-01', 400000, { paymentMethod: 'card' })];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(group(400000)) });
  assert.deepEqual(plan.clearedMonths, ['2027-01']);
  assert.equal(plan.moving, 600000);
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.paid, m.owed, m.paymentMethod]), [
    ['2026-12', 200000, 0, 'cash'],
    ['2027-01', 400000, 0, 'card'],
  ]);
  assert.deepEqual([plan.owed, plan.leftOver], [0, 0]);
  balances(plan, oldMonths);
});

test('a month paid ahead into a dearer group is part paid, the difference owed', () => {
  const oldMonths = [paid('2026-12', 400000), paid('2027-01', 400000)];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(group(500000)) });
  // Forward only: January's money stays on January and never pays December's gap.
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.cost, m.paid, m.owed]), [
    ['2026-12', 250000, 200000, 50000],
    ['2027-01', 500000, 400000, 100000],
  ]);
  assert.deepEqual([plan.owed, plan.leftOver], [150000, 0]);
  balances(plan, oldMonths);
});

test('a month paid ahead into a cheaper group leaves money over for the month after', () => {
  const oldMonths = [paid('2026-12', 400000), paid('2027-01', 400000)];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(group(300000)) });
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.paid, m.owed, m.fromMonths]), [
    ['2026-12', 150000, 0, ['2026-12']],
    ['2027-01', 300000, 0, ['2026-12', '2027-01']],
    ['2027-02', 150000, 150000, ['2027-01']],
  ]);
  // December's 50,000 went on to January, January's 150,000 to February.
  assert.deepEqual([plan.owed, plan.leftOver], [150000, 200000]);
  balances(plan, oldMonths);
});

test('a part-paid month: less than the share, nothing moves and the rest stays owed in the old group', () => {
  const oldMonths = [paid('2026-12', 150000, { paidAt: null })];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(group(400000)) });
  assert.deepEqual(plan.oldMonth, { amount: 200000, amountPaid: 150000 });
  assert.equal(plan.moving, 0);
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.cost, m.paid, m.owed]), [['2026-12', 200000, 0, 200000]]);
  balances(plan, oldMonths);
});

test('a part-paid month: more than the share, the rest moves', () => {
  const oldMonths = [paid('2026-12', 300000, { paidAt: null })];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(group(400000)) });
  assert.deepEqual(plan.oldMonth, { amount: 200000, amountPaid: 200000 });
  assert.deepEqual(plan.newMonths.map((m) => [m.paid, m.owed]), [[100000, 100000]]);
  balances(plan, oldMonths);
});

test('an older month he owes in the old group is never paid by the move', () => {
  const oldMonths = [paid('2026-11', 0, { paidAt: null }), paid('2026-12', 400000)];
  const plan = planMove({ month: '2026-12', oldShare: share.amount, oldMonths, newMonths: months(group(400000)) });
  assert.deepEqual(plan.clearedMonths, []);
  assert.equal(plan.moving, 200000);
});

test("a to'lanmaydi lesson before the last day does not count for the old group", () => {
  const fewer = chargeForMonth(left(), A, '2026-12', [], ['2026-12-11']);
  assert.deepEqual([fewer.amount, fewer.lessons], [166667, { charged: 5, total: 12 }]);
  const oldMonths = [paid('2026-12', 400000)];
  const plan = planMove({ month: '2026-12', oldShare: fewer.amount, oldMonths, newMonths: months(group(400000)) });
  assert.equal(plan.moving, 233333);
  balances(plan, oldMonths);
  // One in the new group after he starts lowers its charge the same way.
  assert.equal(chargeForMonth(joined(), group(400000), '2026-12', [], ['2026-12-18']).amount, 166667);
});

test('a group with no lesson days splits by its real lessons, and with no schedule by the days of the month', () => {
  const none = group(400000, { billingWeekdays: [] });
  // Tuesdays and Thursdays: 10 lessons, 4 of them up to the 14th.
  const real = ['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-15', '2026-12-17', '2026-12-22', '2026-12-24', '2026-12-29', '2026-12-31'];
  assert.deepEqual(chargeForMonth(left(), none, '2026-12', [], [], real).lessons, { charged: 4, total: 10 });
  assert.equal(chargeForMonth(left(), none, '2026-12', [], [], real).amount, 160000);
  assert.equal(chargeForMonth(joined(), none, '2026-12', [], [], real).amount, 240000);
  // Neither: 14 of December's 31 days, and the other 17.
  assert.deepEqual(chargeForMonth(left(), none, '2026-12').lessons, { charged: 14, total: 31 });
  assert.equal(chargeForMonth(left(), none, '2026-12').amount, 180645);
  assert.equal(chargeForMonth(joined(), none, '2026-12').amount, 219355);
});

test('the split is the same in a Kunlik centre', () => {
  const daily = group(400000, { billingType: 'daily' });
  assert.equal(chargeForMonth(left(), daily, '2026-12').amount, 200000);
  assert.equal(chargeForMonth(joined(), daily, '2026-12').amount, 200000);
});

test('in an Oylik centre a new student joining mid-month still pays the whole month', () => {
  assert.equal(chargeForMonth(joined({ startedByMove: false }), group(400000), '2026-12').amount, 400000);
  // And an ordinary leaver is not billed by lessons either.
  assert.equal(chargeForMonth(left({ endedByMove: false }), A, '2026-12').amount, 400000);
});

test('a move into a group that starts later bills its first month like everyone starting with it', () => {
  const later = group(400000, { startDate: '2027-02-08' });
  const enrollment = joined({ enrollmentDate: '2027-02-08' });
  assert.equal(chargeForMonth(enrollment, later, '2027-02').amount, 400000);
});

test('an Oylik month left by a move counts from the month start, also when he joined that month', () => {
  // Joined on the 7th, left on the 14th: the old group keeps 6 of 12, as for anyone there all month.
  assert.equal(chargeForMonth(left({ enrollmentDate: '2026-12-07' }), A, '2026-12').amount, 200000);
});

test('a group that starts later takes the money from its first month on', () => {
  const oldMonths = [paid('2026-12', 400000), paid('2027-01', 400000)];
  const plan = planMove({
    month: '2026-12',
    oldShare: share.amount,
    oldMonths,
    newMonths: [{ monthKey: '2027-02', cost: 400000 }, { monthKey: '2027-03', cost: 400000 }],
  });
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.paid, m.owed]), [
    ['2027-02', 400000, 0],
    ['2027-03', 200000, 200000],
  ]);
  balances(plan, oldMonths);
});

test('the money never goes further than the months given: the rest is overpaid on the last one', () => {
  const oldMonths = [paid('2026-12', 400000), paid('2027-01', 400000), paid('2027-02', 400000)];
  const plan = planMove({
    month: '2026-12',
    oldShare: share.amount,
    oldMonths,
    newMonths: [{ monthKey: '2026-12', cost: 50000 }, { monthKey: '2027-01', cost: 100000 }],
  });
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.paid, m.overpaid]), [
    ['2026-12', 50000, 0],
    ['2027-01', 950000, 850000],
  ]);
  balances(plan, oldMonths);
});

test('a month he already holds a row for in the new group is filled up to that row', () => {
  const plan = planMove({
    month: '2026-12',
    oldShare: share.amount,
    oldMonths: [paid('2026-12', 400000)],
    newMonths: [
      { monthKey: '2026-12', cost: 200000, row: { amount: 400000, amountPaid: 300000, paymentMethod: 'card' } },
      { monthKey: '2027-01', cost: 400000 },
    ],
  });
  assert.deepEqual(plan.newMonths.map((m) => [m.monthKey, m.cost, m.paidBefore, m.paid, m.paymentMethod]), [
    ['2026-12', 400000, 300000, 400000, 'card'],
    ['2027-01', 400000, 0, 100000, 'cash'],
  ]);
});

test('the old group bills a moved student up to his last day, in an Oylik centre too: older debts stay owed', () => {
  const entries = buildPaymentTimeline(left(), A, [], '2027-01', [], { dueDay: 5, today: '2027-01-10' });
  assert.deepEqual(entries.map((e) => [e.monthKey, e.amount, e.status]), [
    ['2026-09', 400000, 'overdue'],
    ['2026-10', 400000, 'overdue'],
    ['2026-11', 400000, 'overdue'],
    ['2026-12', 200000, 'overdue'],
  ]);
  assert.deepEqual(entries.at(-1).lessons, { charged: 6, total: 12 });
  // The new group's December is his share there.
  const theirs = buildPaymentTimeline(joined(), group(400000), [], '2027-01', [], { dueDay: 5, today: '2027-01-10' });
  assert.deepEqual(theirs.map((e) => [e.monthKey, e.amount]), [['2026-12', 200000], ['2027-01', 400000]]);
});

test("a timeline passes a group's real lessons to its split month", () => {
  const none = group(400000, { billingWeekdays: [] });
  const real = ['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-15', '2026-12-17', '2026-12-22', '2026-12-24', '2026-12-29', '2026-12-31'];
  const entries = buildPaymentTimeline(left(), none, [], '2026-12', [], { lessonDates: { '2026-12': real } });
  assert.equal(entries.at(-1).amount, 160000);
});
