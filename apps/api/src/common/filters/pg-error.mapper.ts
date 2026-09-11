import { HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@edu/contracts';
import type { MessageKey, MessageParams } from '../i18n';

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
  /** Translated by the filter into the caller's language. */
  messageKey: MessageKey;
  params?: MessageParams;
}

/**
 * Wording per constraint (the sentences themselves live in `common/i18n`).
 *
 * Without this table a user sees `ux_payments_monthly`, which tells them
 * nothing. Keyed by the constraint names the migrations create, so a renamed
 * constraint shows up here as a missing entry rather than a wrong message.
 */
const CONSTRAINT_MESSAGES: Record<string, MessageKey> = {
  ux_payments_monthly: 'db.paymentDuplicate',
  ux_chat_messages_telegram_id: 'db.telegramDuplicate',
  uq_settings_org: 'db.settingsDuplicate',
  ck_payments_amounts: 'db.paymentAmounts',
  ck_payments_billing_month_first: 'db.billingMonthFirst',
  ck_discounts_value: 'db.discountValue',
  ck_student_discounts_target: 'db.discountTarget',
  ck_student_discounts_month_first: 'db.discountMonthFirst',
  ck_courses_date_order: 'db.courseDates',
  ck_courses_fee: 'db.courseFee',
  ck_expenses_amount: 'db.expenseAmount',
  ck_enrollments_fee: 'db.enrollmentFee',
  ck_users_language: 'db.language',
  ck_admins_language: 'db.language',
  ck_registration_requests_language: 'db.language',
  fk_enrollments_student_id_org: 'db.foreignStudent',
  fk_enrollments_course_id_org: 'db.foreignGroup',
  fk_payments_student_id_org: 'db.foreignStudent',
  fk_payments_course_id_org: 'db.foreignGroup',
  fk_student_discounts_student_id_org: 'db.foreignStudent',
  fk_student_discounts_course_id_org: 'db.foreignGroup',
  fk_student_discounts_discount_id_org: 'db.foreignDiscount',
  IDX_users_phone: 'account.phoneTaken',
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
        messageKey: known ?? 'generic.conflict',
      };

    case FOREIGN_KEY_VIOLATION:
      return {
        status: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        messageKey: known ?? 'db.fkGeneric',
      };

    case CHECK_VIOLATION:
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_FAILED',
        messageKey: known ?? 'db.checkGeneric',
      };

    case NOT_NULL_VIOLATION:
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_FAILED',
        ...(error.column
          ? { messageKey: 'db.required', params: { column: error.column } }
          : { messageKey: 'db.requiredGeneric' }),
      };

    case INVALID_TEXT_REPRESENTATION:
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_FAILED',
        messageKey: 'db.badFormat',
      };

    default:
      return null;
  }
}
