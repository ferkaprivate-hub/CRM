import { HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@edu/contracts';

/** The shape a `pg` driver error arrives in. */
interface PostgresError {
  code?: string;
  constraint?: string;
  table?: string;
  column?: string;
  detail?: string;
  message?: string;
}

export interface MappedPgError {
  status: number;
  code: ApiErrorCode;
  message: string;
}

/**
 * Human wording per constraint.
 *
 * Without this table a user sees `ux_payments_monthly`, which tells them
 * nothing. Keyed by the constraint names the migrations create, so a renamed
 * constraint shows up here as a missing entry rather than a wrong message.
 */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  ux_payments_monthly:
    'A payment for this student, group and month already exists. Refresh and edit the existing one instead of adding a second.',
  ux_chat_messages_telegram_id: 'That Telegram message has already been recorded.',
  uq_settings_org: 'This organization already has a settings row.',
  ck_payments_amounts: 'The amount paid cannot be negative or exceed the amount owed.',
  ck_payments_billing_month_first: 'A billing month must be the first day of the month.',
  ck_discounts_value:
    'A percentage discount must be between 0 and 100, and a fixed discount cannot be negative.',
  ck_student_discounts_target:
    'Choose a target month for a single-month discount, or leave it empty for an all-months discount.',
  ck_student_discounts_month_first: 'A discount target month must be the first day of the month.',
  ck_courses_date_order: 'The start date must not be after the end date.',
  ck_courses_fee: 'A monthly fee cannot be negative.',
  ck_expenses_amount: 'An expense amount cannot be negative.',
  ck_enrollments_fee: 'An individual monthly fee cannot be negative.',
  fk_enrollments_student_id_org: 'That student belongs to a different organization.',
  fk_enrollments_course_id_org: 'That group belongs to a different organization.',
  fk_payments_student_id_org: 'That student belongs to a different organization.',
  fk_payments_course_id_org: 'That group belongs to a different organization.',
  fk_student_discounts_student_id_org: 'That student belongs to a different organization.',
  fk_student_discounts_course_id_org: 'That group belongs to a different organization.',
  fk_student_discounts_discount_id_org: 'That discount belongs to a different organization.',
  'IDX_users_phone': 'An account with that phone number already exists.',
};

const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const NOT_NULL_VIOLATION = '23502';
const CHECK_VIOLATION = '23514';
const INVALID_TEXT_REPRESENTATION = '22P02';

export function isPostgresError(error: unknown): error is PostgresError {
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as PostgresError).code === 'string' &&
    /^[0-9A-Z]{5}$/.test((error as PostgresError).code as string)
  );
}

/**
 * Translate a driver error into a client-safe response.
 *
 * `error.detail` is never used in the message. Postgres puts the offending row's
 * *values* in there — `Key (student_id, course_id, billing_month)=(…)` — so
 * echoing it would hand a caller data from a row they may not be allowed to see.
 * The full error still reaches the logs.
 */
export function mapPostgresError(error: PostgresError): MappedPgError | null {
  const constraint = error.constraint;
  const known = constraint ? CONSTRAINT_MESSAGES[constraint] : undefined;

  switch (error.code) {
    case UNIQUE_VIOLATION:
      return {
        status: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message: known ?? 'That record already exists.',
      };

    case FOREIGN_KEY_VIOLATION:
      return {
        status: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message:
          known ??
          'That change references a record that does not exist, or is still referenced by other records.',
      };

    case CHECK_VIOLATION:
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_FAILED',
        message: known ?? 'That value is not allowed.',
      };

    case NOT_NULL_VIOLATION:
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_FAILED',
        message: error.column ? `"${error.column}" is required.` : 'A required value is missing.',
      };

    case INVALID_TEXT_REPRESENTATION:
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_FAILED',
        message: 'A value was not in the expected format.',
      };

    default:
      return null;
  }
}
