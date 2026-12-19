import type {
  CourseDto,
  GroupPhase,
  CourseSessionDto,
  EnrollmentDto,
  ExpenseDto,
  OfficeDto,
  OrganizationDto,
  Paginated,
  PaymentDto,
  PaymentTaskDto,
  RoomDto,
  TaskDto,
  SettingsDto,
  StudentDto,
  TeacherDto,
  UserDto,
} from '@edu/contracts';
import type {
  Course,
  CourseSession,
  Enrollment,
  Expense,
  Office,
  Organization,
  Payment,
  Room,
  Task,
  Settings,
  Student,
  Teacher,
  User,
} from '../database/entities';

/**
 * Entity to wire shape.
 *
 * Relations are flattened to `studentName` / `courseName` / `officeName` rather
 * than nested. Two reasons: the client never needs the whole related row to
 * render a list, and a nested entity is exactly the thing that gets spread back
 * into an update body — which the API then rejects. Flattening removes the
 * temptation at the source.
 *
 * `organizationId` is deliberately absent from every DTO. It is not a secret,
 * but the client has no legitimate use for it: the tenant comes from the
 * caller's token, so echoing it back only invites someone to send it.
 */

const name = (first?: string | null, last?: string | null): string =>
  [first, last].filter(Boolean).join(' ');

export function toStudentDto(s: Student): StudentDto {
  return {
    id: s.id,
    firstName: s.firstName,
    lastName: s.lastName,
    fullName: name(s.firstName, s.lastName),
    email: s.email,
    phone: s.phone,
    dateOfBirth: s.dateOfBirth,
    gender: s.gender,
    address: s.address,
    guardianName: s.guardianName,
    guardianPhone: s.guardianPhone,
    status: s.status,
    notes: s.notes,
    officeId: s.officeId,
    officeName: s.office?.name ?? null,
    subjects: s.subjects ?? [],
    studentNumber: s.studentNumber,
    photoUrl: s.photoUrl ?? null,
    createdAt: s.createdAt?.toISOString?.() ?? String(s.createdAt),
  };
}

export function toTeacherDto(t: Teacher): TeacherDto {
  return {
    id: t.id,
    firstName: t.firstName,
    lastName: t.lastName,
    fullName: name(t.firstName, t.lastName),
    email: t.email,
    phone: t.phone,
    subjects: t.subjects ?? [],
    status: t.status,
    notes: t.notes,
    userId: t.userId ?? null,
    loginPhone: t.user?.phone ?? null,
    loginStatus: t.user?.status ?? null,
    startedOn: latestPeriod(t)?.startedOn ?? null,
    leftOn: latestPeriod(t)?.endedOn ?? null,
    createdAt: t.createdAt?.toISOString?.() ?? String(t.createdAt),
  };
}

/** The teacher's latest work period, when the relation was loaded. */
function latestPeriod(t: Teacher): { startedOn: string; endedOn: string | null } | null {
  const periods = t.workPeriods ?? [];
  return periods.reduce<(typeof periods)[number] | null>(
    (latest, p) => (latest === null || p.startedOn > latest.startedOn ? p : latest),
    null,
  );
}

export function toCourseDto(c: Course, phase: GroupPhase, enrolledCount = 0): CourseDto {
  const scheduled = (c.sessions ?? []).flatMap((s) => (s.schedule ? [s.schedule] : []));
  const teacher = c.teacher ?? scheduled.find((s) => s.teacher)?.teacher ?? null;
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    level: c.level,
    subject: c.subject,
    teacherId: c.teacherId,
    // Derived from the relation. The old schema also stored a `teacher_name`
    // column, which went stale the moment a teacher was renamed.
    // A group with no teacher of its own is taught by whoever its schedule names.
    teacherName: teacher ? name(teacher.firstName, teacher.lastName) : null,
    teacherIds: [
      ...new Set([c.teacherId, ...scheduled.map((s) => s.teacherId)].filter((id): id is string => Boolean(id))),
    ],
    schedule: c.schedule,
    // Ordered here rather than relied on from the relation: TypeORM gives no
    // ordering guarantee on a one-to-many, and a schedule in random order
    // reads as a bug on every screen that shows it.
    sessions: [...(c.sessions ?? [])]
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
      .map(toCourseSessionDto),
    capacity: c.capacity,
    monthlyFee: Number(c.monthlyFee),
    startDate: c.startDate,
    endDate: c.endDate,
    isActive: c.isActive,
    phase,
    billingWeekdays: c.billingWeekdays ?? [],
    telegramChatId: c.telegramChatId ?? null,
    parentsChatId: c.parentsChatId ?? null,
    reportLanguage: c.reportLanguage ?? 'uz',
    officeId: c.officeId,
    officeName: c.office?.name ?? null,
    enrolledCount,
    createdAt: c.createdAt?.toISOString?.() ?? String(c.createdAt),
  };
}

/** `HH:MM:SS` from Postgres `time`, trimmed to what a person reads. */
const hhmm = (t: string): string => t.slice(0, 5);

export function toCourseSessionDto(s: CourseSession): CourseSessionDto {
  return {
    id: s.id,
    dayOfWeek: s.dayOfWeek,
    officeId: s.room?.officeId ?? null,
    startTime: hhmm(s.startTime),
    endTime: hhmm(s.endTime),
    roomId: s.roomId,
    roomName: s.room?.name ?? null,
    roomHasCamera: s.room?.cameraConfigured ?? false,
  };
}

/**
 * The camera's source URL is absent on purpose — it carries the camera's own
 * credentials. `hasCamera` is all the browser needs to decide whether to offer
 * a picture, and it comes from a generated column rather than the secret.
 */
export function toRoomDto(r: Room): RoomDto {
  return {
    id: r.id,
    name: r.name,
    officeId: r.officeId,
    officeName: r.office?.name ?? '',
    isActive: r.isActive,
    hasCamera: r.cameraConfigured,
    cameraNote: r.cameraNote,
    createdAt: r.createdAt?.toISOString?.() ?? String(r.createdAt),
  };
}

/**
 * `overdue` is passed in rather than worked out here: it depends on today in
 * the organization's zone, which a pure serializer has no business knowing.
 * `payment` is a payment task's facts (`PaymentStopsReader.forTasks`); an
 * ordinary task has none.
 */
export function toTaskDto(t: Task, overdue: boolean, payment: PaymentTaskDto | null = null): TaskDto {
  return {
    id: t.id,
    description: t.description,
    dueDate: t.dueDate,
    status: t.status,
    assigneeId: t.assigneeId,
    assigneeName: t.assignee?.fullName ?? '',
    studentId: t.studentId,
    studentName: t.student ? name(t.student.firstName, t.student.lastName) : null,
    createdById: t.createdById,
    createdByName: t.createdBy?.fullName ?? null,
    overdue,
    completedAt: t.completedAt?.toISOString?.() ?? null,
    createdAt: t.createdAt?.toISOString?.() ?? String(t.createdAt),
    kind: t.kind,
    payment,
  };
}

export function toOfficeDto(o: Office): OfficeDto {
  return {
    id: o.id,
    name: o.name,
    address: o.address,
    phone: o.phone,
    isActive: o.isActive,
    createdAt: o.createdAt?.toISOString?.() ?? String(o.createdAt),
  };
}

export function toEnrollmentDto(e: Enrollment): EnrollmentDto {
  return {
    id: e.id,
    studentId: e.studentId,
    studentName: e.student ? name(e.student.firstName, e.student.lastName) : '',
    studentPhone: e.student ? (e.student.phone ?? e.student.guardianPhone ?? null) : null,
    courseId: e.courseId,
    courseName: e.course?.name ?? '',
    enrollmentDate: e.enrollmentDate,
    status: e.status,
    // Nullable, not 0-as-absent: a genuine zero is a full scholarship.
    individualMonthlyFee:
      e.individualMonthlyFee === null || e.individualMonthlyFee === undefined
        ? null
        : Number(e.individualMonthlyFee),
    createdAt: e.createdAt?.toISOString?.() ?? String(e.createdAt),
    endedOn: e.endedOn ?? null,
    endedByMove: Boolean(e.endedByMove),
    movedToCourseName: e.endedByMove ? (e.movedToCourse?.name ?? null) : null,
    startedByMove: Boolean(e.startedByMove),
  };
}

export function toPaymentDto(p: Payment): PaymentDto {
  return {
    id: p.id,
    studentId: p.studentId,
    studentName: p.student ? name(p.student.firstName, p.student.lastName) : '',
    courseId: p.courseId,
    courseName: p.course?.name ?? '',
    amount: Number(p.amount),
    amountPaid: Number(p.amountPaid),
    billingMonth: String(p.billingMonth).slice(0, 7),
    dueDate: p.dueDate,
    status: p.status,
    paymentType: p.paymentType,
    paymentMethod: p.paymentMethod,
    paidAt: p.paidAt?.toISOString?.() ?? null,
    notes: p.notes,
    createdAt: p.createdAt?.toISOString?.() ?? String(p.createdAt),
  };
}

export function toExpenseDto(e: Expense): ExpenseDto {
  return {
    id: e.id,
    category: e.category,
    description: e.description,
    amount: Number(e.amount),
    expenseDate: e.expenseDate,
    vendor: e.vendor,
    officeId: e.officeId,
    officeName: e.office?.name ?? null,
    createdAt: e.createdAt?.toISOString?.() ?? String(e.createdAt),
  };
}

export function toUserDto(u: User): UserDto {
  return {
    id: u.id,
    phone: u.phone,
    email: u.email,
    fullName: u.fullName,
    position: u.position,
    role: u.role,
    isDirector: u.isDirector ?? false,
    roleId: u.roleId ?? null,
    roleName: u.assignedRole?.name ?? null,
    officeId: u.officeId,
    officeName: u.office?.name ?? null,
    avatarUrl: u.avatarImageId,
    status: u.status,
    mustChangePassword: u.mustChangePassword,
    language: u.language,
    lastLoginAt: u.lastLoginAt?.toISOString?.() ?? null,
    createdAt: u.createdAt?.toISOString?.() ?? String(u.createdAt),
  };
}

export function toSettingsDto(s: Settings): SettingsDto {
  return {
    id: s.id,
    paymentMethods: s.paymentMethods ?? [],
    groupLevels: s.groupLevels ?? [],
    subjects: s.subjects ?? [],
    billingType: s.billingType ?? 'monthly',
    updatedAt: s.updatedAt?.toISOString?.() ?? String(s.updatedAt),
  };
}

export function toOrganizationDto(o: Organization): OrganizationDto {
  return {
    id: o.id,
    name: o.name,
    type: o.type,
    phone: o.phone,
    status: o.status,
    logoUpdatedAt: o.logoUpdatedAt?.toISOString() ?? null,
    createdAt: o.createdAt?.toISOString?.() ?? String(o.createdAt),
  };
}

/** Map the items of a paginated result, leaving the page metadata alone. */
export function mapPage<T, R>(page: Paginated<T>, fn: (item: T) => R): Paginated<R> {
  return { ...page, items: page.items.map(fn) };
}
