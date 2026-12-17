import type { DateOnly, MonthKey } from './common';
import type { EnrollmentDto } from './resources';

/**
 * Moving a student to another group at a course centre, with the money
 * following him (the owner's decisions of 2026-12-17, work item #23; design:
 * `board/designs/move-student.md`).
 *
 * `POST /enrollments/:id/move/preview` answers the sums the window shows and
 * changes nothing; `POST /enrollments/:id/move` does it, in one transaction.
 * Both take the same body; `:id` is his enrolment in the group he leaves.
 */
export interface MoveStudentInput {
  /** His last day in the group he leaves: today or earlier, not before he joined it. */
  lastDay: DateOnly;
  /** The group he moves to. */
  courseId: string;
  /** Which of his discounts in the old group (`student_discounts` ids) come along. Empty: none. */
  discountIds: string[];
  /** Whether his own fee in the old group comes along. Ignored when he has none. */
  keepOwnFee: boolean;
}

/** A month split by lessons: those counted for him out of the group's lessons that month. */
export interface MoveLessonsDto {
  counted: number;
  total: number;
}

/** One month of the new group the moved money reaches. */
export interface MoveMonthDto {
  monthKey: MonthKey;
  /** What the month costs him in the new group. */
  cost: number;
  /** Already paid there before the move (only when he was in that group before). */
  paidBefore: number;
  /** What the move puts on it. */
  moved: number;
  /** `paidBefore + moved`. */
  paid: number;
  /** Still to pay for it after the move. */
  owed: number;
  /** Paid beyond what it costs: only on the last month the money may reach. */
  overpaid: number;
}

export interface MoveStudentPreviewDto {
  studentId: string;
  studentName: string;
  fromCourseId: string;
  fromCourseName: string;
  toCourseId: string;
  toCourseName: string;
  lastDay: DateOnly;
  /** His first day in the new group: the day after the last day, or the group's start if later. */
  startDate: DateOnly;
  /** The month of the last day: the one split between the two groups. */
  month: MonthKey;
  /** What the old group keeps for that month: its price per lesson × its lessons up to the last day. */
  oldShare: number;
  /** What he had paid the old group for that month. */
  oldPaid: number;
  oldLessons: MoveLessonsDto | null;
  /** All the money that goes to the new group: that month's rest and every month paid ahead. */
  moving: number;
  /** His first month in the new group. */
  newMonth: MonthKey;
  /** What that month costs him there: its price per lesson × its lessons from his first day. */
  newCharge: number;
  newLessons: MoveLessonsDto | null;
  /** The new group's months the money reaches, in order (at least the first). */
  months: MoveMonthDto[];
  /** Still to pay for those months after the move. */
  owed: number;
  /** What went past the months it was paid for, towards later ones. */
  leftOver: number;
}

/** What the move did: the same sums, and the two enrolments as the group pages list them. */
export interface MoveStudentResultDto extends MoveStudentPreviewDto {
  from: EnrollmentDto;
  to: EnrollmentDto;
}
