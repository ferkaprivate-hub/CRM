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
  // Private schools
  ux_academic_years_name: 'school.yearExists',
  ck_academic_years_dates: 'school.yearDates',
  ck_grading_periods_dates: 'school.periodDates',
  ux_classes_name: 'school.classExists',
  ck_classes_grade_level: 'school.gradeLevelRange',
  ck_curriculum_grade_level: 'school.gradeLevelRange',
  ck_curriculum_weekly_hours: 'school.weeklyHoursRange',
  uq_curriculum_subject: 'school.curriculumExists',
  ux_subjects_name: 'school.subjectExists',
  uq_schedule_time_slots_number: 'school.slotNumberTaken',
  ck_schedule_time_slots_order: 'school.slotTimeOrder',
  ux_schedule_lessons_class_slot: 'school.classSlotTakenGeneric',
  ux_schedule_lessons_teacher_slot: 'school.teacherSlotTakenGeneric',
  ux_student_class_history_open: 'school.alreadyInClassGeneric',
  ck_grades_value: 'school.gradeRange',
  ck_final_grades_value: 'school.gradeRange',
  ux_teachers_user: 'school.teacherHasLogin',
  // Salaries
  ux_salary_adjustments_check: 'salaryAdjustment.lessonHasPenalty',
  // Grading on a lesson
  ux_grading_categories_name: 'gradingCategory.nameTaken',
  // The type of a lesson
  ux_course_lesson_types_name: 'centreLessonType.nameTaken',
};

/**
 * The same foreign key fires for two opposite problems: inserting a row whose
 * parent does not exist, and deleting a parent that rows still point at. These
 * are the "still in use" wordings, chosen when Postgres says the row is still
 * referenced.
 */
const IN_USE_MESSAGES: Record<string, MessageKey> = {
  fk_classes_academic_year_id_org: 'school.yearInUse',
  fk_curriculum_academic_year_id_org: 'school.yearInUse',
  fk_student_class_history_academic_year_id_org: 'school.yearInUse',
  fk_schedule_lessons_academic_year_id_org: 'school.yearInUse',
  fk_grades_academic_year_id_org: 'school.yearInUse',
  fk_final_grades_academic_year_id_org: 'school.yearInUse',
  fk_transcripts_academic_year_id_org: 'school.yearInUse',
  fk_student_class_history_student_id_org: 'school.studentHasHistory',
  fk_student_exits_student_id_org: 'school.studentHasHistory',
  fk_grades_student_id_org: 'school.studentHasHistory',
  fk_final_grades_student_id_org: 'school.studentHasHistory',
  fk_transcripts_student_id_org: 'school.studentHasHistory',
  fk_student_class_history_class_id_org: 'school.classInUse',
  fk_grades_class_id_org: 'school.classInUse',
  fk_final_grades_class_id_org: 'school.classInUse',
  fk_curriculum_subject_id_org: 'school.subjectInUse',
  fk_class_subject_assignments_subject_id_org: 'school.subjectInUse',
  fk_schedule_lessons_subject_id_org: 'school.subjectInUse',
  fk_grades_subject_id_org: 'school.subjectInUse',
  fk_final_grades_subject_id_org: 'school.subjectInUse',
  fk_schedule_lessons_time_slot_id_org: 'school.slotInUse',
  fk_salary_adjustments_teacher_id_org: 'teacher.hasAdjustments',
};

const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const NOT_NULL_VIOLATION = '23502';
const CHECK_VIOLATION = '23514';
const INVALID_TEXT_REPRESENTATION = '22P02';
// Bad values that reached the database: each used to surface as a 500.
const STRING_TOO_LONG = '22001';
const NUMBER_OUT_OF_RANGE = '22003';
const INVALID_DATETIME_FORMAT = '22007';
const DATETIME_OUT_OF_RANGE = '22008';
const UNTRANSLATABLE_CHARACTER = '22021';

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
        messageKey:
          (constraint && error.detail?.includes('still referenced')
            ? IN_USE_MESSAGES[constraint]
            : undefined) ??
          known ??
          'db.fkGeneric',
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

    case STRING_TOO_LONG:
      return { status: HttpStatus.BAD_REQUEST, code: 'VALIDATION_FAILED', messageKey: 'db.tooLong' };

    case NUMBER_OUT_OF_RANGE:
      return { status: HttpStatus.BAD_REQUEST, code: 'VALIDATION_FAILED', messageKey: 'db.numberTooLarge' };

    case INVALID_DATETIME_FORMAT:
    case DATETIME_OUT_OF_RANGE:
      return { status: HttpStatus.BAD_REQUEST, code: 'VALIDATION_FAILED', messageKey: 'db.badDate' };

    case UNTRANSLATABLE_CHARACTER:
      return { status: HttpStatus.BAD_REQUEST, code: 'VALIDATION_FAILED', messageKey: 'validation.badCharacter' };

    default:
      return null;
  }
}
