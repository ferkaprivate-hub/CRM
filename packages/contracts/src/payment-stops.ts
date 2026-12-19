import type { DateOnly, MonthKey } from './common';

/**
 * Students stopped in a group for an unpaid fee, at course centres (the
 * owner's decisions of 2026-12-14, work item #21).
 *
 * A **case** runs from the night a student is stopped until they pay
 * everything late, staff let them continue, they leave the group, or the
 * centre turns the whole thing off. One case is one task. Extra time, and
 * being stopped again after it, are the same case.
 */

/** How a case ended. `paid` and `continued` close its task as done, the others as cancelled. */
export const PAYMENT_STOP_OUTCOMES = ['paid', 'continued', 'left', 'off'] as const;
export type PaymentStopOutcome = (typeof PAYMENT_STOP_OUTCOMES)[number];

/** Extra time reaches at most this many days past today (the chosen day included). */
export const PAYMENT_STOP_EXTRA_MAX_DAYS = 60;

/** `stopped`: not studying in this group now. `extraTime`: studying until `extraUntil`, still owing. */
export type PaymentStopState = 'stopped' | 'extraTime';

/** An open case, as the group's and the student's pages show it. */
export interface PaymentStopDto {
  state: PaymentStopState;
  /** Always the unpaid fee. A field, so another reason can be added later. */
  reason: 'payment';
  /** The day this stop began; on extra time, the day the stop before it began. */
  since: DateOnly;
  /** The last day of the extra time, that day included. Null when none was given, or it is over. */
  extraUntil: DateOnly | null;
  /** Who gave the extra time. */
  extraByName: string | null;
  /**
   * What is late now and for which months, oldest first: what Debtors shows
   * for this group. Both are absent for someone who may not see money
   * (`payments.view` or `debtors.view`, and never a teacher account).
   */
  owed?: number;
  months?: MonthKey[];
}

/** A payment task's facts. The sum is shown to whoever can see the task. */
export interface PaymentTaskDto {
  /** Null once the student was removed from the group altogether, or the group was deleted. */
  enrollmentId: string | null;
  courseId: string | null;
  courseName: string;
  /** Who teaches the group: its running schedules' teachers, else the group's own. May be empty. */
  teacherNames: string[];
  /** What is late now, oldest month first; on an ended task, what was last owed before it ended. */
  owed: number;
  months: MonthKey[];
  state: PaymentStopState | 'ended';
  since: DateOnly;
  extraUntil: DateOnly | null;
  extraByName: string | null;
  outcome: PaymentStopOutcome | null;
  endedOn: DateOnly | null;
}

/** `PUT /enrollments/:id/payment-stop/extra-time`. */
export interface GiveExtraTimeInput {
  /** The last day they may study without paying, from today to 60 days ahead. */
  until: DateOnly;
}

/** `GET` and `PUT /settings/payment-stops`. */
export interface PaymentStopsSettingsDto {
  enabled: boolean;
  /** The first day anyone can be stopped. Null while it is off, or not worked out yet. */
  firstStopOn: DateOnly | null;
  /** The next 6th on which a month's fee becomes late; null while it is off. */
  nextStopOn: DateOnly | null;
  /** The person picked for the tasks; null = the director. */
  assigneeId: string | null;
  /** Who is given a task made now: the person picked while they can have one, else the director. */
  taskOwner: PaymentStopsPersonDto | null;
  /** Who can be picked. Empty for someone who may not change these settings. */
  people: PaymentStopsPersonDto[];
  /** Students stopped or on extra time now, for the question before turning it off. */
  openCases: number;
}

export interface PaymentStopsPersonDto {
  id: string;
  fullName: string;
  isDirector: boolean;
}

/** Either field, or both. Changing `enabled` to what it already is does nothing. */
export interface UpdatePaymentStopsSettingsInput {
  enabled?: boolean;
  assigneeId?: string | null;
}
