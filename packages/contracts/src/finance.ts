import type { DateOnly, MonthKey } from './common';
import type { MonthStatus, PaymentType } from './enums';

/**
 * One month of an enrolment's billing history.
 *
 * Note there is no `monthLabel`: the engine returns `monthKey` and the browser
 * formats it. Formatting on the server would bake `en-US` month names and the
 * server's locale into a financial record, and it is the one impurity that kept
 * the original engine from being shareable.
 */
export interface MonthEntry {
  monthKey: MonthKey;
  status: MonthStatus;
  /** What is billed for this month, after discounts. */
  amount: number;
  amountPaid: number;
  /** `amount - amountPaid`, never below zero. */
  owed: number;
  /**
   * What was paid beyond the month's amount. Only a Kunlik month can have it:
   * a lesson marked "to'lanmaydi" after the month was paid lowers the amount
   * under what was handed over. Staff settle it by hand.
   */
  overpaid: number;
  /** A Kunlik month: the lessons it charges for out of the month's lessons. Null otherwise. */
  lessons: { charged: number; total: number } | null;
  /** The undiscounted monthly fee this month was derived from. */
  baseFee: number;
  discountAmount: number;
  /** Comma-joined names of every discount applied, or null. */
  discountName: string | null;
  /** Null when the month has no `payments` row yet — a "virtual" month. */
  paymentId: string | null;
  paymentMethod: string | null;
  dueDate: DateOnly | null;
}

export interface TimelineSummary {
  paid: number;
  partial: number;
  unpaid: number;
  overdue: number;
  upcoming: number;
  /** Months that cost nothing. */
  free: number;
  totalOwed: number;
  totalBilled: number;
  totalPaid: number;
  totalDiscount: number;
}

/**
 * What an enrolment comes to today (`balanceOf` in `@edu/finance`).
 * `outstanding` is what is late, as Debtors' "Total" counts it, and
 * billed = paid + outstanding − overpaid.
 */
export interface TimelineBalance {
  /** What has fallen due so far, plus what was paid ahead. */
  billed: number;
  paid: number;
  outstanding: number;
  /** Paid beyond what its month costs now (Kunlik). */
  overpaid: number;
  /** How many months `outstanding` is for. */
  lateMonths: number;
}

/** `GET /payments/balance?studentId=`: a student's three sums over every group, and what is beside them. */
export interface StudentBalanceDto extends TimelineBalance {
  /** Still unpaid on one-time payments. Billed, but not a monthly debt, so Debtors does not list it. */
  oneTimeLeft: number;
}

/** `GET /payments/summary`: payment records added up, however many there are. */
export interface PaymentTotalsDto {
  count: number;
  billed: number;
  collected: number;
}

/**
 * `GET /payments/group-summary?courseId=`. `expected` counts every student's
 * fee up to this month, recorded or not, plus any later month already recorded.
 */
export interface GroupMoneyDto {
  expected: number;
  collected: number;
}

export interface EnrollmentTimelineDto {
  enrollmentId: string;
  studentId: string;
  courseId: string;
  courseName: string;
  /** The fee the timeline was built from — individual override, else course fee. */
  monthlyFee: number;
  hasEndDate: boolean;
  entries: MonthEntry[];
  summary: TimelineSummary;
  balance: TimelineBalance;
}

/**
 * Record a payment for one billing month.
 *
 * The server decides insert-vs-update: if a `payments` row already exists for
 * (student, course, billingMonth) it is updated, otherwise one is created with
 * `amount` recomputed from the timeline so the discount-adjusted fee is used.
 * The client never has to distinguish a real month from a virtual one.
 */
export interface RecordPaymentDto {
  studentId: string;
  courseId: string;
  billingMonth: MonthKey;
  /** Amount handed over now. Omit to settle the month in full. */
  amountPaid?: number;
  paymentMethod: string;
  paymentType?: PaymentType;
  notes?: string | null;
}

/** One unpaid month of one student in one group. */
export interface DebtorRowDto {
  studentId: string;
  studentName: string;
  studentPhone: string | null;
  guardianPhone: string | null;
  courseId: string;
  courseName: string;
  monthKey: MonthKey;
  status: MonthStatus;
  amount: number;
  amountPaid: number;
  owed: number;
  dueDate: DateOnly | null;
  /** Null when no `payments` row backs this month yet. */
  paymentId: string | null;
}

/**
 * How the Debtors page counts.
 *
 * `month` (Oylik): what is unpaid for one billing month, the current one
 * included before its due date. `total` (Jami): every month whose due date has
 * already passed, added up per student.
 */
export type DebtorsMode = 'month' | 'total';

/** A student and their unpaid months: the unit the Debtors page lists and pages by. */
export interface DebtorStudentDto {
  studentId: string;
  studentName: string;
  studentPhone: string | null;
  guardianPhone: string | null;
  /** The sum of `rows[].owed`. */
  owed: number;
  /** Oldest month first. */
  rows: DebtorRowDto[];
}

/**
 * Who a course centre's overdue warning is for: students with a month still
 * owed after its due date (the 5th), per group, with the group's Telegram
 * chat. Worked out now; sending it through the bot comes later.
 */
export interface DebtorWarningsDto {
  today: DateOnly;
  groups: {
    courseId: string;
    courseName: string;
    /** Where the warning will go. Null: the group has not named its chat yet. */
    telegramChatId: string | null;
    owed: number;
    students: {
      studentId: string;
      studentName: string;
      studentPhone: string | null;
      guardianPhone: string | null;
      owed: number;
      months: { monthKey: MonthKey; owed: number; dueDate: DateOnly | null }[];
    }[];
  }[];
}

export interface DebtorsResponseDto {
  summary: { students: number; entries: number; totalOwed: number };
  items: DebtorStudentDto[];
  page: number;
  pageSize: number;
  /** Students, not months. */
  total: number;
  totalPages: number;
  /** True when the expansion hit its cap and the list is incomplete. */
  truncated: boolean;
}

export interface DebtorsSummaryDto {
  studentCount: number;
  monthCount: number;
  totalOwed: number;
}

/**
 * `GET /dashboard/summary`. With a branch chosen every number is that
 * branch's: the student's own branch for students and money, the group's for
 * groups, the expense's for expenses.
 */
export interface DashboardSummaryDto {
  monthKey: MonthKey;
  students: { total: number; active: number };
  enrollments: { active: number };
  /** `overdue` counts the months Debtors shows as owed after their due date; the oldest five come along. */
  payments: { overdue: number; overdueItems: DebtorRowDto[]; pending: number };
  teachers: { active: number };
  courses: { total: number; active: number };
  finance: {
    /** The month's payment records added up. The screen shows `expectedThisMonth`. */
    billedThisMonth: number;
    /** Every student's fee this month, recorded or not (the owner's decision of 2026-12-19). */
    expectedThisMonth: number;
    collectedThisMonth: number;
    expensesThisMonth: number;
    /** A branch is chosen: this month's expenses with no branch, which no branch counts. 0 for all offices. */
    expensesWithoutOffice: number;
    netThisMonth: number;
    outstanding: number;
    debtorCount: number;
  };
}
