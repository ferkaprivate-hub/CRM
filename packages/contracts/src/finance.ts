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
  /** `amount - amountPaid`. */
  owed: number;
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
  totalOwed: number;
  totalBilled: number;
  totalPaid: number;
  totalDiscount: number;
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

export interface DashboardSummaryDto {
  studentCount: number;
  activeStudentCount: number;
  teacherCount: number;
  courseCount: number;
  activeEnrollmentCount: number;
  collectedThisMonth: number;
  expectedThisMonth: number;
  outstandingTotal: number;
  expensesThisMonth: number;
  netThisMonth: number;
}
