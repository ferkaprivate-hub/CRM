/**
 * Teacher salaries — course centres only.
 *
 * A centre names its own tariffs in Settings, each of one type with an amount.
 * A teacher is put on one tariff; the tariff's type is the teacher's type.
 * Both the tariff's amount and the teacher's tariff are dated by month: a change
 * applies from the month it is made in, so earlier months keep what they were
 * worked out with. A month's pay is never stored — `@edu/finance` works it out
 * on every read from the lessons and register, the dated terms and the
 * teacher's work periods. Payouts are a ledger of their own, never deleted,
 * and apart from Expenses.
 *
 * KPI and penalties are a second ledger, given by hand for a month: the month's
 * pay is the salary + KPI − penalties, never below 0. The teacher is told
 * nothing: a teacher account gets a month without them (see CLAUDE.md).
 */
import type { DateOnly, MonthKey, Timestamp } from './common';
import type { TeacherStatus } from './enums';

/**
 * `per_lesson`: the amount for each lesson taught with attendance saved.
 * `per_student`: the amount for each student who came (or came late) to such a lesson.
 * `monthly`: the amount for a whole month, pro-rated by the days worked.
 */
export const SALARY_TYPES = ['per_lesson', 'per_student', 'monthly'] as const;
export type SalaryType = (typeof SALARY_TYPES)[number];

/** A sum given by hand on top of a month's salary, or taken off it. */
export const SALARY_ADJUSTMENT_KINDS = ['kpi', 'penalty'] as const;
export type SalaryAdjustmentKind = (typeof SALARY_ADJUSTMENT_KINDS)[number];

/**
 * Worked out from the amounts, never sent. `noTariff`: no tariff in that
 * month and no KPI or penalty either, so nothing can be worked out. `none`: the month is worth nothing and
 * nothing was paid. `overpaid`: more was paid than the month is worth now (a
 * register was corrected after the payout), settled by hand.
 */
export const SALARY_STATUSES = ['noTariff', 'none', 'unpaid', 'partial', 'paid', 'overpaid'] as const;
export type SalaryStatus = (typeof SALARY_STATUSES)[number];

export interface SalaryTariffRateDto {
  fromMonth: MonthKey;
  amount: number;
}

export interface SalaryTariffDto {
  id: string;
  type: SalaryType;
  name: string;
  /** The amount in force this month. */
  amount: number;
  /** The month that amount applies from. */
  amountFrom: MonthKey;
  /** Every amount it has had, newest first. */
  history: SalaryTariffRateDto[];
  /** Teachers on it this month. */
  teacherCount: number;
  createdAt: Timestamp;
}

export interface CreateSalaryTariffInput {
  type: SalaryType;
  name: string;
  amount: number;
}

/** The type never changes; make another tariff instead. */
export interface UpdateSalaryTariffInput {
  name?: string;
  amount?: number;
}

export interface DeleteSalaryTariffResultDto {
  id: string;
  name: string;
  type: SalaryType;
  /** True when past months still name it, so it was hidden rather than deleted. */
  archived: boolean;
}

export interface TeacherSalaryTermDto {
  fromMonth: MonthKey;
  salaryType: SalaryType | null;
  tariffId: string | null;
  tariffName: string | null;
}

export interface TeacherSalaryDto {
  teacherId: string;
  teacherName: string;
  /** The month changes apply from: the organization's current month. */
  currentMonth: MonthKey;
  current: {
    salaryType: SalaryType;
    tariffId: string;
    tariffName: string;
    amount: number;
    fromMonth: MonthKey;
  } | null;
  /** Every change, newest first. */
  history: TeacherSalaryTermDto[];
}

export interface SetTeacherSalaryInput {
  /** Null takes the teacher off any tariff from this month. */
  tariffId: string | null;
}

/** One teacher's month, as the Salaries page lists it. */
export interface SalaryRowDto {
  teacherId: string;
  teacherName: string;
  teacherStatus: TeacherStatus;
  salaryType: SalaryType | null;
  tariffId: string | null;
  tariffName: string | null;
  rate: number | null;
  /** Lessons counted: attendance saved, this teacher on the lesson row. */
  lessonCount: number;
  /** Students who came (or came late) across those lessons. */
  studentCount: number;
  /** Monthly type only. */
  daysWorked: number | null;
  daysInMonth: number | null;
  /** This teacher's lessons before today in the month with no attendance saved: not counted. */
  unmarkedLessons: number;
  /** What the tariff earned, before KPI and penalties. Null when there is no tariff in the month. */
  salary: number | null;
  /** The month's KPI and penalties, cancelled ones left out. Both positive, or 0. */
  kpi: number;
  penalties: number;
  /**
   * The month's pay: salary + KPI − penalties, never below 0. Null when there
   * is no tariff in the month and no KPI or penalty.
   */
  total: number | null;
  paid: number;
  owed: number;
  overpaid: number;
  status: SalaryStatus;
}

export interface SalaryTotalsDto {
  /** KPI and penalties across the rows. They need not add up to `total`: one teacher's penalties can't take their pay below 0. */
  kpi: number;
  penalties: number;
  total: number;
  paid: number;
  owed: number;
  overpaid: number;
}

export interface SalaryMonthDto {
  month: MonthKey;
  today: DateOnly;
  /** The month is today's month: lesson pay is "so far", a monthly salary is the whole month. */
  running: boolean;
  /** The earliest month any teacher had a tariff, a payout, a KPI or a penalty; the current month if none. */
  firstMonth: MonthKey;
  /** The centre has at least one tariff. */
  hasTariffs: boolean;
  rows: SalaryRowDto[];
  totals: SalaryTotalsDto;
}

export interface SalaryLessonDto {
  lessonId: string;
  date: DateOnly;
  startTime: string;
  courseId: string;
  courseName: string;
  /** Students who came or came late. */
  came: number;
  amount: number;
}

export interface SalaryPayoutDto {
  id: string;
  teacherId: string;
  month: MonthKey;
  amount: number;
  paidOn: DateOnly;
  paymentMethod: string | null;
  notes: string | null;
  recordedByName: string | null;
  createdAt: Timestamp;
  cancelledAt: Timestamp | null;
  cancelledByName: string | null;
  cancelReason: string | null;
}

/** The lesson a penalty was given for, as it was then: kept when the group or its schedule is deleted. */
export interface SalaryAdjustmentLessonDto {
  date: DateOnly;
  startTime: string;
  endTime: string;
  courseName: string;
}

/** One KPI or penalty. Never edited or deleted: a mistake is cancelled and given again. */
export interface SalaryAdjustmentDto {
  id: string;
  teacherId: string;
  kind: SalaryAdjustmentKind;
  month: MonthKey;
  /** Whole so'm, always above 0: the kind says which way it goes. */
  amount: number;
  reason: string;
  /** Set on a penalty for a lesson whose attendance was skipped. */
  lesson: SalaryAdjustmentLessonDto | null;
  givenByName: string | null;
  createdAt: Timestamp;
  cancelledAt: Timestamp | null;
  cancelledByName: string | null;
  cancelReason: string | null;
}

/**
 * A lesson of this teacher whose attendance was not taken by its day's 21:00
 * close, from the same record as the director's monthly report.
 */
export interface SkippedLessonDto {
  id: string;
  date: DateOnly;
  startTime: string;
  endTime: string;
  courseId: string;
  courseName: string;
  /** When somebody filled the register in afterwards; it stays skipped. */
  filledAt: Timestamp | null;
  /** The penalty it has now, if any. A cancelled one leaves it free for another. */
  penalty: { id: string; amount: number } | null;
}

export interface SalaryWorkPeriodDto {
  startedOn: DateOnly;
  endedOn: DateOnly | null;
}

/** One teacher's month with everything it was worked out from. */
export interface SalaryDetailDto extends SalaryRowDto {
  month: MonthKey;
  today: DateOnly;
  running: boolean;
  /** Empty for the monthly type. */
  lessons: SalaryLessonDto[];
  /** The work periods that touch the month. */
  workPeriods: SalaryWorkPeriodDto[];
  /** Cancelled ones included, marked. */
  payouts: SalaryPayoutDto[];
  /** The month's KPI and penalties in the order given, cancelled ones included, marked. */
  adjustments: SalaryAdjustmentDto[];
  /** The month's lessons with attendance not taken in time, oldest first. */
  skippedLessons: SkippedLessonDto[];
  /** The earliest month a KPI or a penalty can be given for: when they started here, or earlier if a month on record is. */
  firstMonth: MonthKey;
}

/** A teacher's months from their first salary month to now, newest first. */
export interface TeacherSalaryMonthsDto {
  teacherId: string;
  today: DateOnly;
  months: (SalaryRowDto & { month: MonthKey; running: boolean })[];
}

/** What recording or cancelling a payout answers: the month again, and the payout it touched. */
export interface SalaryPayoutResultDto extends SalaryDetailDto {
  payout: SalaryPayoutDto;
}

export interface RecordSalaryPayoutInput {
  month: MonthKey;
  /** Omit to pay everything still owed. */
  amount?: number;
  /** The day the money was handed over; today when omitted. */
  paidOn?: DateOnly;
  paymentMethod?: string | null;
  notes?: string | null;
}

export interface CancelSalaryPayoutInput {
  reason?: string | null;
}

/** What giving or cancelling a KPI or a penalty answers: the month again, and the one it touched. */
export interface SalaryAdjustmentResultDto extends SalaryDetailDto {
  adjustment: SalaryAdjustmentDto;
}

export interface GiveSalaryAdjustmentInput {
  kind: SalaryAdjustmentKind;
  /** The month it counts in. A penalty for a skipped lesson always counts in the lesson's month. */
  month: MonthKey;
  /** Whole so'm above 0. */
  amount: number;
  reason: string;
  /** Penalties only: the skipped lesson it is for (`SkippedLessonDto.id`). */
  skippedLessonId?: string | null;
}

export interface CancelSalaryAdjustmentInput {
  reason?: string | null;
}
