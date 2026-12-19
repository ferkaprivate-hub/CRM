import type { DateOnly, MonthKey, Timestamp } from './common';
import type { PaymentStopDto } from './payment-stops';
import type { CourseSessionDto } from './rooms';
import type {
  ActorType,
  BillingType,
  DiscountApplyTo,
  DiscountType,
  EnrollmentStatus,
  ExpenseCategory,
  Gender,
  Language,
  OrgStatus,
  OrgType,
  PaymentStatus,
  PaymentType,
  RegistrationStatus,
  StudentStatus,
  TeacherStatus,
  UserRole,
  UserStatus,
} from './enums';

/**
 * Wire shapes for the CRM resources.
 *
 * Two rules hold throughout this file, and both are load-bearing:
 *
 *  1. **camelCase.** The database is snake_case; the API translates. Nothing
 *     here mirrors a column name.
 *
 *  2. **`XDto` and `CreateXDto`/`UpdateXDto` are separate types, and no `XDto`
 *     is ever assignable to a create/update body.** A response carries `id`,
 *     `createdAt` and expanded relations; a request body carries none of those.
 *     The API rejects unknown properties, so `PATCH(/courses/:id, {...course})`
 *     would 400 at runtime — keeping the types disjoint turns that into a
 *     compile error instead.
 *
 * `organizationId` never appears in a request body either: it comes from the
 * caller's token, and accepting it from the client would be the tenant boundary
 * asking to be bypassed.
 */

// ── Organization ────────────────────────────────────────────────────────────

export interface OrganizationDto {
  id: string;
  name: string;
  type: OrgType;
  phone: string | null;
  status: OrgStatus;
  /** Null = no logo of its own, so EduWay's is shown. Also the logo's cache version. */
  logoUpdatedAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface UpdateOrganizationDto {
  name?: string;
  phone?: string | null;
  status?: OrgStatus;
}

// ── Identity ────────────────────────────────────────────────────────────────

/** An organization-side user. Was `auth.users` + `profiles`, now one table. */
export interface UserDto {
  id: string;
  phone: string;
  email: string | null;
  fullName: string;
  position: string | null;
  role: UserRole;
  /** The organization's one unrestricted account. Holds no role. */
  isDirector: boolean;
  roleId: string | null;
  roleName: string | null;
  status: UserStatus;
  officeId: string | null;
  officeName: string | null;
  avatarUrl: string | null;
  mustChangePassword: boolean;
  /** `null` until the user picks one; the client then follows the browser. */
  language: Language | null;
  lastLoginAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface CreateUserDto {
  phone: string;
  fullName: string;
  position: string;
  role: UserRole;
  officeId?: string | null;
  email?: string | null;
  /** Omit to have the server generate one and return it once. */
  password?: string;
}

export interface UpdateUserDto {
  fullName?: string;
  position?: string;
  role?: UserRole;
  officeId?: string | null;
  email?: string | null;
  status?: UserStatus;
}

/** A platform admin. Separate table, separate credentials, no organization. */
export interface AdminDto {
  id: string;
  phone: string;
  email: string | null;
  fullName: string;
  avatarUrl: string | null;
  language: Language | null;
  lastLoginAt: Timestamp | null;
  createdAt: Timestamp;
}

// ── Office / settings ───────────────────────────────────────────────────────

export interface OfficeDto {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: Timestamp;
}

export interface CreateOfficeDto {
  name: string;
  address?: string | null;
  phone?: string | null;
  isActive?: boolean;
}

export type UpdateOfficeDto = Partial<CreateOfficeDto>;

export interface SettingsDto {
  id: string;
  paymentMethods: string[];
  groupLevels: string[];
  subjects: string[];
  /**
   * How a course centre bills every group: Oylik (the whole month) or Kunlik
   * (by lessons, counted on each group's lesson days). Always `monthly` at a
   * private school. Changed only through `PUT /settings/billing-type`.
   */
  billingType: BillingType;
  /**
   * A course centre: whether students with a late fee are stopped in their
   * group, the first day that can happen (null while it has not been worked
   * out yet), and who is given the tasks (null = the director). Changed only
   * through `PUT /settings/payment-stops`. Added 2026-12-14; absent from older
   * servers.
   */
  paymentStopsEnabled?: boolean;
  paymentStopsFrom?: DateOnly | null;
  paymentStopsAssigneeId?: string | null;
  updatedAt: Timestamp;
}

/** `GET /settings/billing-type/preview`: what switching would rewrite. */
export interface BillingTypePreviewDto {
  billingType: BillingType;
  /** Recorded months whose amount would change. */
  months: number;
  /** Students those months belong to. */
  students: number;
}

export interface UpdateBillingTypeDto {
  billingType: BillingType;
}

/** Idempotent whole-list replacement — one call, not one per array element. */
export interface UpdateSettingsDto {
  paymentMethods?: string[];
  groupLevels?: string[];
  subjects?: string[];
}

// ── Student ─────────────────────────────────────────────────────────────────

export interface StudentDto {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: DateOnly | null;
  gender: Gender | null;
  address: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  status: StudentStatus;
  notes: string | null;
  officeId: string | null;
  officeName: string | null;
  subjects: string[];
  /** Per-organization running number, shown as ST-000123. */
  studentNumber: number;
  photoUrl: string | null;
  createdAt: Timestamp;
}

export interface CreateStudentDto {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  dateOfBirth?: DateOnly | null;
  gender?: Gender | null;
  address?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  status?: StudentStatus;
  notes?: string | null;
  officeId?: string | null;
  subjects?: string[];
  photoUrl?: string | null;
}

export type UpdateStudentDto = Partial<CreateStudentDto>;

// ── Teacher ─────────────────────────────────────────────────────────────────

export interface TeacherDto {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  subjects: string[];
  status: TeacherStatus;
  notes: string | null;
  /** Private schools: the teacher's own sign-in account, if one was created. */
  userId: string | null;
  loginPhone: string | null;
  loginStatus: UserStatus | null;
  /** The start of the teacher's latest work period (`teacher_work_periods`). */
  startedOn: DateOnly | null;
  /** The last working day of that period; null while it is open. */
  leftOn: DateOnly | null;
  createdAt: Timestamp;
}

export interface CreateTeacherDto {
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  subjects?: string[];
  status?: TeacherStatus;
  notes?: string | null;
  /** The first working day; today when omitted. */
  startedOn?: DateOnly;
  /**
   * Course centres: the salary tariff, from this month. Absent leaves it as it
   * is, null takes the teacher off any tariff. Needs `salaries.tariffs`.
   */
  salaryTariffId?: string | null;
}

export interface UpdateTeacherDto extends Partial<CreateTeacherDto> {
  /** The last working day, when the teacher is set inactive (today when omitted). */
  leftOn?: DateOnly;
}

/** A group a teacher teaches: as the group's own teacher, or on one of its schedules. */
export interface TeacherGroupDto {
  id: string;
  name: string;
  subject: string | null;
  phase: GroupPhase;
  /** The group's own teacher (`courses.teacher_id`). */
  isMain: boolean;
  /** On a schedule of the group that has not ended. */
  onSchedule: boolean;
}

/** Private schools: a class and subject a teacher is assigned to, in a year that has not ended. */
export interface TeacherClassSubjectDto {
  classId: string;
  className: string;
  subjectName: string;
  academicYearName: string;
}

/** What a teacher teaches, for their page: groups everywhere, classes and subjects at a school. */
export interface TeacherTeachingDto {
  groups: TeacherGroupDto[];
  classSubjects: TeacherClassSubjectDto[];
  /** Every work period, newest first. */
  workPeriods: TeacherWorkPeriodDto[];
  /**
   * A course centre only: whether the teacher's account has linked a Telegram
   * account to the centre bot, for the attendance reminders. Null at a school.
   */
  telegram?: TeacherTelegramDto | null;
}

/** A teacher's link to the centre bot, as their page shows it. */
export interface TeacherTelegramDto {
  /** False when the teacher has no sign-in, or has not linked Telegram. */
  linked: boolean;
  /** The teacher has a sign-in, without which nothing can be linked. */
  hasAccount: boolean;
  username: string | null;
  name: string | null;
  linkedAt: Timestamp | null;
}

export interface TeacherWorkPeriodDto {
  startedOn: DateOnly;
  endedOn: DateOnly | null;
}

// ── Course (the UI calls these "Groups") ────────────────────────────────────

export interface CourseDto {
  id: string;
  name: string;
  description: string | null;
  level: string | null;
  subject: string | null;
  /** Derived from the teacher relation — never a denormalized column. */
  teacherId: string | null;
  teacherName: string | null;
  /**
   * The old free-text schedule, kept only where it could not be read as
   * weekday + times. `sessions` is the real schedule.
   */
  schedule: string | null;
  /**
   * The weekly lessons running now, or those of the next schedule if none is
   * running yet. A summary for cards and pickers; the schedules themselves come
   * from `/courses/:id/schedules`.
   */
  sessions: CourseSessionDto[];
  /** Everyone teaching this group now: its own teacher and its schedules'. */
  teacherIds: string[];
  capacity: number | null;
  monthlyFee: number;
  startDate: DateOnly | null;
  /**
   * Never typed. At a private school it is the last day of the school year of
   * the classes connected to the group; at a course centre the day its last
   * schedule ends, and null while one has no end or it has none (see `GroupPhase`).
   */
  endDate: DateOnly | null;
  /** Always true; nobody switches a group off. Read `phase`. */
  isActive: boolean;
  /** Where the group is, by its dates and today's. */
  phase: GroupPhase;
  /**
   * A course centre group's lesson days (1 = Monday), chosen on the group form
   * and used only for money: under Kunlik they count the month's lessons. Empty
   * on a group made before they were asked for, which bills the whole month
   * until someone picks them. Always empty at a school.
   */
  billingWeekdays: number[];
  /** The group's Telegram chat for overdue warnings. Null when not set, and always at a school. */
  telegramChatId: string | null;
  /**
   * The parents' Telegram chat, a separate chat from `telegramChatId`, where the
   * centre bot posts the day's attendance table at 21:00. Null when not set, and
   * always at a school.
   */
  parentsChatId: string | null;
  /** The language of that table. `uz` until changed, and at a school. */
  reportLanguage: Language;
  officeId: string | null;
  officeName: string | null;
  /**
   * The students in the group now: its active enrolments, as its own page counts
   * them. Always 0 before 2026-12-18; 0 on a group just made or deleted.
   */
  enrolledCount: number;
  createdAt: Timestamp;
}

/**
 * Where a group is in its life, worked out from its dates on every read, so it
 * changes on the day itself with nothing having to happen. A group that has not
 * started still takes students and payments in advance; one that has ended
 * takes no new payments.
 */
export type GroupPhase = 'notStarted' | 'active' | 'ended';

export interface CreateCourseDto {
  name: string;
  description?: string | null;
  level?: string | null;
  subject?: string | null;
  teacherId?: string | null;
  schedule?: string | null;
  capacity?: number | null;
  monthlyFee: number;
  /** Required at a course centre, where the group's status comes from it. */
  startDate?: DateOnly | null;
  /** Ignored: the server sets it, from the school year or the last schedule. */
  endDate?: DateOnly | null;
  /** Ignored: every group follows its dates. */
  isActive?: boolean;
  officeId?: string | null;
  /** A course centre's lesson days: at least one when a group is made; ignored at a school. */
  billingWeekdays?: number[];
  /** A course centre only: a Telegram chat id such as `-1001234567890`. */
  telegramChatId?: string | null;
  /** A course centre only: the parents' Telegram chat id. Empty clears it. */
  parentsChatId?: string | null;
  /** A course centre only: the language of the parents' attendance table. */
  reportLanguage?: Language;
}

export type UpdateCourseDto = Partial<CreateCourseDto>;

// ── Enrollment ──────────────────────────────────────────────────────────────

export interface EnrollmentDto {
  id: string;
  studentId: string;
  studentName: string;
  /** The student's own number, else the guardian's; for the group's roster. */
  studentPhone: string | null;
  courseId: string;
  courseName: string;
  enrollmentDate: DateOnly;
  status: EnrollmentStatus;
  /**
   * Null means "use the course fee". It is nullable rather than 0-as-absent so
   * a genuine zero — a full scholarship — is expressible and stays zero.
   */
  individualMonthlyFee: number | null;
  createdAt: Timestamp;
  /**
   * The student is stopped in this group for an unpaid fee, or studies on
   * extra time; null when neither. Only on `GET /enrollments`,
   * `GET /enrollments/:id` and the two `payment-stop` actions. Added
   * 2026-12-14; absent from older servers.
   */
  paymentStop?: PaymentStopDto | null;
  /** The last day in the group; null while still in it. Added 2026-12-17. */
  endedOn?: DateOnly | null;
  /**
   * Left for another group by a move (course centres, work item #23): the
   * group he went to, or null when that group has since been deleted. Absent
   * or false for an ordinary leaver. Added 2026-12-17.
   */
  endedByMove?: boolean;
  movedToCourseName?: string | null;
  /** Joined this group by a move from another. Added 2026-12-17. */
  startedByMove?: boolean;
}

export interface CreateEnrollmentDto {
  studentId: string;
  courseId: string;
  enrollmentDate: DateOnly;
  status?: EnrollmentStatus;
  individualMonthlyFee?: number | null;
  /**
   * A course centre: a discount to give the student in this group as they
   * join, every month. Needs `students.update`, like giving one later.
   */
  discountId?: string | null;
  /**
   * Whether that discount covers the month they join too. Defaults to true;
   * false starts it the month after.
   */
  discountThisMonth?: boolean;
}

export type UpdateEnrollmentDto = Partial<
  Omit<CreateEnrollmentDto, 'studentId' | 'courseId' | 'discountId' | 'discountThisMonth'>
>;

// ── Payment ─────────────────────────────────────────────────────────────────

export interface PaymentDto {
  id: string;
  studentId: string;
  studentName: string;
  courseId: string;
  courseName: string;
  amount: number;
  amountPaid: number;
  billingMonth: MonthKey;
  dueDate: DateOnly | null;
  status: PaymentStatus;
  paymentType: PaymentType;
  /** Validated against this organization's configured methods, not a DB enum. */
  paymentMethod: string | null;
  paidAt: Timestamp | null;
  notes: string | null;
  createdAt: Timestamp;
}

export interface CreatePaymentDto {
  studentId: string;
  courseId: string;
  amount: number;
  amountPaid?: number;
  billingMonth: MonthKey;
  dueDate?: DateOnly | null;
  paymentType?: PaymentType;
  paymentMethod?: string | null;
  notes?: string | null;
}

export type UpdatePaymentDto = Partial<Omit<CreatePaymentDto, 'studentId' | 'courseId'>>;

// ── Expense ─────────────────────────────────────────────────────────────────

export interface ExpenseDto {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  expenseDate: DateOnly;
  vendor: string | null;
  /** The branch it belongs to. Null: none, so it counts only for all offices together. */
  officeId: string | null;
  officeName: string | null;
  createdAt: Timestamp;
}

/** What the Expenses list's `officeId` filter takes for the ones with no branch. */
export const NO_OFFICE = 'none';

/** `GET /expenses/summary`: a month's expenses added up, however many there are. */
export interface ExpenseSummaryDto {
  total: number;
  count: number;
  /** Only the categories that have any. */
  byCategory: { category: ExpenseCategory; total: number; count: number }[];
}

export interface CreateExpenseDto {
  category: ExpenseCategory;
  description: string;
  amount: number;
  expenseDate: DateOnly;
  vendor?: string | null;
  officeId?: string | null;
}

export type UpdateExpenseDto = Partial<CreateExpenseDto>;

// ── Discounts ───────────────────────────────────────────────────────────────

export interface DiscountDto {
  id: string;
  name: string;
  description: string | null;
  type: DiscountType;
  /** Percent discounts are constrained to 0–100 by the database. */
  value: number;
  isActive: boolean;
  createdAt: Timestamp;
}

export interface CreateDiscountDto {
  name: string;
  description?: string | null;
  type: DiscountType;
  value: number;
  isActive?: boolean;
}

export type UpdateDiscountDto = Partial<CreateDiscountDto>;

export interface StudentDiscountDto {
  id: string;
  studentId: string;
  courseId: string;
  discountId: string;
  discountName: string;
  discountType: DiscountType;
  discountValue: number;
  applyTo: DiscountApplyTo;
  /** Set when and only when `applyTo === 'specific_month'`. */
  targetMonth: MonthKey | null;
  /** An every-month discount that starts with this month rather than the first one billed. */
  fromMonth: MonthKey | null;
  createdAt: Timestamp;
}

export interface CreateStudentDiscountDto {
  studentId: string;
  courseId: string;
  discountId: string;
  applyTo: DiscountApplyTo;
  targetMonth?: MonthKey | null;
}

// ── Audit log ───────────────────────────────────────────────────────────────

export interface ActionLogDto {
  id: string;
  entityType: string;
  entityId: string | null;
  entityName: string | null;
  action: string;
  description: string;
  actorType: ActorType | null;
  actorId: string | null;
  actorName: string | null;
  /**
   * The values the sentence was built from (amount, month, discount name…), so
   * the client can render the entry in the reader's language. `null` on rows
   * written before this existed; those fall back to `description`.
   */
  metadata: Record<string, unknown> | null;
  createdAt: Timestamp;
}

// ── Registration ────────────────────────────────────────────────────────────

export interface RegistrationRequestDto {
  id: string;
  orgType: OrgType;
  orgName: string;
  fullName: string;
  phone: string;
  position: string;
  status: RegistrationStatus;
  organizationId: string | null;
  rejectionReason: string | null;
  /** The language the form was filled in; the approval SMS is sent in it. */
  language: Language | null;
  smsStatus: string | null;
  reviewedAt: Timestamp | null;
  createdAt: Timestamp;
  /** A pending request whose phone already belongs to an account; approving it will be refused. */
  phoneHasAccount: boolean;
}

export interface CreateRegistrationRequestDto {
  orgType: OrgType;
  orgName: string;
  fullName: string;
  phone: string;
  position: string;
  language?: Language;
}

/**
 * The approval response is the ONLY place the generated password ever appears.
 * It is not stored — the old `registration_requests.temp_password` column is
 * gone — so if the admin loses this response it must be reset, not looked up.
 */
export interface ApproveRegistrationResultDto {
  organization: OrganizationDto;
  user: UserDto;
  tempPassword: string;
  smsDelivered: boolean;
}

export interface RejectRegistrationDto {
  reason?: string;
}

// ── Notifications & chat ────────────────────────────────────────────────────

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface ChatMessageDto {
  id: string;
  threadId: string;
  sender: 'visitor' | 'staff';
  text: string;
  createdAt: Timestamp;
}

export interface ChatThreadDto {
  id: string;
  status: 'open' | 'closed';
  userName: string | null;
  orgName: string | null;
  lastMessageAt: Timestamp;
  createdAt: Timestamp;
}

// ── Integrations ────────────────────────────────────────────────────────────

/**
 * What the browser is allowed to know about the Telegram integration.
 *
 * The bot token and webhook secret are encrypted at rest and never serialized:
 * there is deliberately no field for them here, in either direction of reading.
 * They can only be written.
 */
export interface TelegramSettingsDto {
  configured: boolean;
  groupChatId: string | null;
  webhookUrl: string | null;
}

export interface UpdateTelegramSettingsDto {
  /** Write-only. Omit to leave the stored token untouched. */
  botToken?: string;
  groupChatId?: string;
}

// ── Search ──────────────────────────────────────────────────────────────────

export interface SearchHitDto {
  type: 'student' | 'teacher' | 'course' | 'staff';
  id: string;
  title: string;
  subtitle: string | null;
}

export interface SearchResultsDto {
  hits: SearchHitDto[];
}
