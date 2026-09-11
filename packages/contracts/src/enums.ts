/**
 * Closed value sets shared by the API and the browser.
 *
 * These are the only domain vocabulary the two sides must agree on literally:
 * they are stored in the database and compared by value, so a typo on either
 * side is a silent behaviour change rather than a type error. Field *names*
 * are not shared — the wire format is camelCase and the database is snake_case.
 *
 * Each union is paired with a frozen array so runtime validation (class-validator,
 * a `<select>`, a migration seed) can iterate the same source of truth.
 */

export const STUDENT_STATUSES = ['active', 'inactive', 'graduated'] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const GENDERS = ['male', 'female', 'other'] as const;
export type Gender = (typeof GENDERS)[number];

export const TEACHER_STATUSES = ['active', 'inactive'] as const;
export type TeacherStatus = (typeof TEACHER_STATUSES)[number];

export const ENROLLMENT_STATUSES = ['active', 'completed', 'withdrawn'] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const PAYMENT_TYPES = ['monthly', 'one_time'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const PAYMENT_STATUSES = ['pending', 'partial', 'paid', 'overdue'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const EXPENSE_CATEGORIES = [
  'rent',
  'salaries',
  'supplies',
  'utilities',
  'marketing',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const ORG_TYPES = ['private_school', 'course_center'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

export const ORG_STATUSES = ['active', 'suspended'] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];

export const REGISTRATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/**
 * Stored on every org user but NOT enforced yet — each org member still has
 * full access to their organization, exactly as before the rewrite.
 */
export const USER_ROLES = ['admin', 'member'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const DISCOUNT_TYPES = ['amount', 'percent'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const DISCOUNT_APPLY_TO = ['all_months', 'specific_month'] as const;
export type DiscountApplyTo = (typeof DISCOUNT_APPLY_TO)[number];

export const MONTH_STATUSES = [
  'paid',
  'partial',
  'unpaid',
  'overdue',
  'upcoming',
  'not_enrolled',
] as const;
export type MonthStatus = (typeof MONTH_STATUSES)[number];

export const CHAT_SENDERS = ['visitor', 'staff'] as const;
export type ChatSender = (typeof CHAT_SENDERS)[number];

export const CHAT_THREAD_STATUSES = ['open', 'closed'] as const;
export type ChatThreadStatus = (typeof CHAT_THREAD_STATUSES)[number];

/**
 * Which table an authenticated principal came from. Org users and platform
 * admins live in separate tables, so anything that references "who did this"
 * carries this discriminator alongside the id.
 */
export const ACTOR_TYPES = ['user', 'admin'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/**
 * Interface languages. Stored on users, admins and registration requests, where
 * `null` means "never chosen" and the browser's own language decides. Also sent
 * as `Accept-Language` on every request so the API answers errors in kind.
 */
export const LANGUAGES = ['uz', 'ru', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}
