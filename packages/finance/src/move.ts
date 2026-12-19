import type { MonthKey } from '@edu/contracts';

/**
 * Where a moved student's money goes (the owner's decisions of 2026-12-17,
 * work item #23). Pure: the caller works out what each month costs
 * (`chargeForMonth`) and reads the rows; this only moves sums between them.
 *
 * - The month of the move: the old group keeps its share, and what he paid it
 *   beyond the share moves (decision 2). Paid less than the share, nothing
 *   moves and the rest stays owed there.
 * - Every month he paid the old group after it moves whole, and its row goes
 *   (decision 3).
 * - The money only flows forward: each sum goes to its own month in the new
 *   group (the month of the move's rest to the new group's first month), never
 *   to an earlier one, so a month paid ahead never pays another month's gap
 *   and never an older debt in the old group.
 * - From there it fills the new group's months in order, each up to what it
 *   costs; what is left counts towards the next one (decision 4), and
 *   whatever the last month allowed cannot take stays on it as overpaid.
 * - Nothing is created or lost: the old group keeps + the new group gets =
 *   what he had paid.
 */

/** One recorded month of the old group, from the month of the move on. */
export interface MovePaidMonth {
  monthKey: MonthKey;
  amount: number;
  amountPaid: number;
  paymentMethod: string | null;
  /** When the money was all in (`paidAt`, else the last time the row changed); an ISO instant, or null. */
  paidAt: string | null;
}

/** One month of the new group, in order from his first. */
export interface MoveTargetMonth {
  monthKey: MonthKey;
  /** What it costs him there. */
  cost: number;
  /** What a row he already has there that month holds (an earlier spell in that group); usually none. */
  row?: { amount: number; amountPaid: number; paymentMethod: string | null } | null;
}

export interface PlanMoveInput {
  /** The month of his last day in the old group. */
  month: MonthKey;
  /** What the old group keeps of that month. */
  oldShare: number;
  /** His recorded months in the old group; those before `month` are left alone. */
  oldMonths: readonly MovePaidMonth[];
  /** The new group's months, in order, as far as the money may reach. At least one. */
  newMonths: readonly MoveTargetMonth[];
}

export interface MoveMonthPlan {
  monthKey: MonthKey;
  /** What the month is billed at: the existing row's amount, else its cost. */
  cost: number;
  paidBefore: number;
  moved: number;
  paid: number;
  owed: number;
  overpaid: number;
  /** For the row: the existing one's method when it held money, else the method of most of the money that came. */
  paymentMethod: string | null;
  /** When it became fully paid, from the money that came; null while it is not. */
  paidAt: string | null;
  /** Which of the old group's months the money came from. */
  fromMonths: MonthKey[];
}

export interface MovePlan {
  month: MonthKey;
  oldShare: number;
  /** What he had paid the old group for the month of the move. */
  oldPaid: number;
  /** The month of the move in the old group afterwards; null when he had no row for it. */
  oldMonth: { amount: number; amountPaid: number } | null;
  /** The old group's later months whose money all moved: their rows go. */
  clearedMonths: MonthKey[];
  /** Everything that goes to the new group. */
  moving: number;
  /** The new group's months up to the last one the money reached (always the first). */
  newMonths: MoveMonthPlan[];
  /** Still to pay for those months. */
  owed: number;
  /** What went on to a month later than the one it was paid for (decision 4). */
  leftOver: number;
}

/** Sums of so'm with tiyin: kept to two decimals so repeated subtraction does not drift. */
const r2 = (n: number): number => Math.round(n * 100) / 100;

interface Source {
  monthKey: MonthKey;
  amount: number;
  paymentMethod: string | null;
  paidAt: string | null;
}

export function planMove(input: PlanMoveInput): MovePlan {
  const { month, oldShare } = input;
  if (input.newMonths.length === 0) throw new Error('planMove needs at least one month of the new group');
  const old = [...input.oldMonths].filter((m) => m.monthKey >= month).sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  const sources: Source[] = [];
  const own = old.find((m) => m.monthKey === month);
  let oldMonth: MovePlan['oldMonth'] = null;
  if (own) {
    const keep = r2(Math.max(0, Math.min(own.amountPaid, oldShare)));
    oldMonth = { amount: oldShare, amountPaid: keep };
    const rest = r2(own.amountPaid - keep);
    if (rest > 0) sources.push({ monthKey: month, amount: rest, paymentMethod: own.paymentMethod, paidAt: own.paidAt });
  }
  const clearedMonths: MonthKey[] = [];
  for (const m of old) {
    if (m.monthKey === month) continue;
    clearedMonths.push(m.monthKey);
    if (m.amountPaid > 0) sources.push({ monthKey: m.monthKey, amount: r2(m.amountPaid), paymentMethod: m.paymentMethod, paidAt: m.paidAt });
  }
  const moving = r2(sources.reduce((sum, s) => sum + s.amount, 0));

  const months = input.newMonths.map((t) => ({
    monthKey: t.monthKey,
    cost: t.row ? t.row.amount : t.cost,
    paidBefore: t.row ? t.row.amountPaid : 0,
    rowMethod: t.row && t.row.amountPaid > 0 ? t.row.paymentMethod : null,
    moved: 0,
    parts: [] as { source: Source; amount: number }[],
  }));

  // Each sum from its own month on, in order; the last month takes whatever is left.
  for (const source of sources) {
    const from = months.findIndex((m) => m.monthKey >= source.monthKey);
    let at = from === -1 ? months.length - 1 : from;
    let left = source.amount;
    while (left > 0) {
      const target = months[at];
      const last = at === months.length - 1;
      const room = r2(Math.max(0, target.cost - target.paidBefore - target.moved));
      if (room <= 0 && !last) {
        at++;
        continue;
      }
      const put = last ? left : Math.min(room, left);
      target.moved = r2(target.moved + put);
      target.parts.push({ source, amount: put });
      left = r2(left - put);
    }
  }

  let reached = 0;
  months.forEach((m, i) => {
    if (m.moved > 0) reached = i;
  });

  const newMonths: MoveMonthPlan[] = months.slice(0, reached + 1).map((m) => {
    const paid = r2(m.paidBefore + m.moved);
    const biggest = [...m.parts].sort((a, b) => b.amount - a.amount)[0];
    const times = m.parts.map((p) => p.source.paidAt).filter((t): t is string => t !== null).sort();
    const full = paid > 0 && paid >= m.cost;
    return {
      monthKey: m.monthKey,
      cost: m.cost,
      paidBefore: m.paidBefore,
      moved: m.moved,
      paid,
      owed: r2(Math.max(0, m.cost - paid)),
      overpaid: r2(Math.max(0, paid - m.cost)),
      paymentMethod: m.rowMethod ?? biggest?.source.paymentMethod ?? null,
      paidAt: full ? (times[times.length - 1] ?? null) : null,
      fromMonths: [...new Set(m.parts.map((p) => p.source.monthKey))],
    };
  });

  return {
    month,
    oldShare,
    oldPaid: own ? own.amountPaid : 0,
    oldMonth,
    clearedMonths,
    moving,
    newMonths,
    owed: r2(newMonths.reduce((sum, m) => sum + m.owed, 0)),
    leftOver: r2(
      months.reduce(
        (sum, m) => sum + m.parts.filter((p) => m.monthKey > p.source.monthKey).reduce((s, p) => s + p.amount, 0),
        0,
      ),
    ),
  };
}
