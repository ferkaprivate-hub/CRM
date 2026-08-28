/**
 * Compatibility shim over `@edu/contracts`.
 *
 * The pages were written against locally-declared row types named `Student`,
 * `Course` and so on. The wire format is now owned by the contracts package and
 * shared with the API, so those names are aliases onto the DTOs rather than a
 * second, drifting definition of the same shapes.
 *
 * The `*Insert` aliases point at the real `Create*Dto` bodies. That is
 * deliberately stricter than what they replaced: a create body carries no `id`,
 * no `createdAt` and no `organizationId` — the tenant comes from the caller's
 * token — so spreading a whole row back into a create or update no longer
 * type-checks. It used to compile and fail at runtime with a 400.
 */
export type {
  ActionLogDto as ActionLog,
  AdminDto as PlatformAdmin,
  ChatMessageDto as ChatMessage,
  ChatThreadDto as ChatThread,
  CourseDto as Course,
  CreateCourseDto as CourseInsert,
  CreateDiscountDto as DiscountInsert,
  CreateEnrollmentDto as EnrollmentInsert,
  CreateExpenseDto as ExpenseInsert,
  CreateOfficeDto as OfficeInsert,
  CreatePaymentDto as PaymentInsert,
  CreateRegistrationRequestDto as RegistrationRequestInsert,
  CreateStudentDiscountDto as StudentDiscountInsert,
  CreateStudentDto as StudentInsert,
  CreateTeacherDto as TeacherInsert,
  CreateUserDto as ProfileInsert,
  DiscountDto as Discount,
  EnrollmentDto as Enrollment,
  ExpenseDto as Expense,
  NotificationDto as Notification,
  OfficeDto as Office,
  OrganizationDto as Organization,
  PaymentDto as Payment,
  RegistrationRequestDto as RegistrationRequest,
  SettingsDto as Settings,
  StudentDiscountDto as StudentDiscount,
  StudentDto as Student,
  TeacherDto as Teacher,
  UserDto as Profile,
} from '@edu/contracts';

export type {
  DiscountApplyTo,
  DiscountType,
  EnrollmentStatus,
  ExpenseCategory,
  Gender,
  MonthStatus,
  OrgStatus,
  OrgType,
  PaymentStatus,
  PaymentType,
  RegistrationStatus,
  StudentStatus,
  TeacherStatus,
  UserRole as ProfileRole,
  UserStatus,
} from '@edu/contracts';

export {
  DISCOUNT_APPLY_TO,
  DISCOUNT_TYPES,
  ENROLLMENT_STATUSES,
  EXPENSE_CATEGORIES,
  GENDERS,
  ORG_STATUSES,
  ORG_TYPES,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  REGISTRATION_STATUSES,
  STUDENT_STATUSES,
  TEACHER_STATUSES,
  USER_ROLES,
} from '@edu/contracts';

/** A page visit record, kept local — the browser only ever writes these. */
export interface PageVisit {
  id: string;
  path: string;
  visitorHash: string | null;
  createdAt: string;
}
