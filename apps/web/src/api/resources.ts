import type {
  ActionLogDto,
  AdminMemberDto,
  CameraLiveDto,
  CameraTestResultDto,
  ContractOptionDto,
  ContractTemplateDto,
  CourseDto,
  DashboardSummaryDto,
  DebtorsMode,
  DebtorsResponseDto,
  DirectorBotCodeDto,
  DirectorBotDto,
  TeacherBotDto,
  UpdateDirectorBotDto,
  UpdatePaymentStopsSettingsInput,
  DiscountDto,
  EnrollmentDto,
  EnrollmentTimelineDto,
  MoveStudentInput,
  MoveStudentPreviewDto,
  MoveStudentResultDto,
  LeadCampaignDto,
  LeadCommentDto,
  CreateOrganizationFromLeadInput,
  CreateOrganizationFromLeadResult,
  LeadDetailDto,
  LeadDto,
  LeadStatusDto,
  RoleDto,
  RoleMemberDto,
  ExpenseDto,
  ExpenseSummaryDto,
  GroupMoneyDto,
  Language,
  NotificationDto,
  OfficeDto,
  OrganizationDto,
  PaymentDto,
  PaymentStopsSettingsDto,
  PaymentTotalsDto,
  RegistrationRequestDto,
  RoomDto,
  TaskDto,
  SettingsDto,
  BillingType,
  BillingTypePreviewDto,
  StudentBalanceDto,
  StudentDiscountDto,
  StudentContractDto,
  StudentDto,
  TeacherDto,
  UserDto,
  DebtorsBotDto,
  AddTelegramBotDto,
  TelegramBotAddedDto,
  TelegramBotsDto,
  TelegramConfirmation,
  TelegramFunction,
  TelegramGroupFunction,
  TelegramSwitchResultDto,
  TelegramTestResultDto,
  UpdateTelegramFunctionDto,
  UpdateTelegramGroupDto,
} from '@edu/contracts';
import { currentLanguage } from '@/i18n/language';
import { downloadFile } from '@/lib/download';
import { announce, http, qs } from './http';

/**
 * One thin function per endpoint.
 *
 * Plain async functions with no React in them, so they can be called from an
 * event handler, a loader or a test. The hooks in `queries/` wrap these.
 */

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  [key: string]: unknown;
}

type Row = Record<string, unknown>;

/**
 * The CRUD shape shared by the collection resources.
 *
 * Typed with the response DTO so pages get real field names, while request
 * bodies stay `unknown` — the create/update shapes are deliberately NOT
 * assignable from a response, which is what stops a whole row being spread back
 * into an update.
 */
function crud<T>(resource: string) {
  return {
    list: (params: ListParams = {}) => http.get<Paginated<T>>(`/${resource}${qs(params)}`),
    get: (id: string) => http.get<T>(`/${resource}/${id}`),
    create: announce('added', (body: unknown) => http.post<T>(`/${resource}`, body)),
    update: announce('saved', (id: string, body: unknown) => http.patch<T>(`/${resource}/${id}`, body)),
    remove: announce('deleted', (id: string) => http.delete<T>(`/${resource}/${id}`)),
  };
}

export const studentsApi = crud<StudentDto>('students');
export const teachersApi = crud<TeacherDto>('teachers');
export const coursesApi = crud<CourseDto>('courses');
export const officesApi = crud<OfficeDto>('offices');
export const expensesApi = {
  ...crud<ExpenseDto>('expenses'),
  /** The same filters as the list, added up: whole and by category. */
  summary: (params: { month?: string; officeId?: string; search?: string } = {}) =>
    http.get<ExpenseSummaryDto>(`/expenses/summary${qs(params)}`),
};
export const enrollmentsApi = {
  ...crud<EnrollmentDto>('enrollments'),
  /** A student stopped for an unpaid fee studies again without paying; 409 when they are not stopped any more. */
  continueStudies: announce('saved', (id: string) => http.post<EnrollmentDto>(`/enrollments/${id}/payment-stop/continue`)),
  /** They may study until `until`, that day included; also changes a day already given. */
  giveExtraTime: announce('saved', (id: string, until: string) =>
    http.put<EnrollmentDto>(`/enrollments/${id}/payment-stop/extra-time`, { until })),
  /** The sums the "Move to another group" window shows (course centres); silent, changes nothing. */
  movePreview: (id: string, input: MoveStudentInput) =>
    http.post<MoveStudentPreviewDto>(`/enrollments/${id}/move/preview`, input),
  /** Moves the student and his money to another group (course centres, work item #23). */
  move: announce('moved', (id: string, input: MoveStudentInput) =>
    http.post<MoveStudentResultDto>(`/enrollments/${id}/move`, input)),
};
export const paymentsApi = crud<PaymentDto>('payments');
export const discountsApi = crud<DiscountDto>('discounts');
export const studentDiscountsApi = crud<StudentDiscountDto>('student-discounts');

export const roomsApi = crud<RoomDto>('rooms');

export const camerasApi = {
  live: () => http.get<CameraLiveDto>('/cameras/live'),
  /**
   * Ask a camera for one frame. A `cameraUrl` is tried as typed, so a room
   * being created can be checked before it exists; with only a `roomId` the
   * address already saved is re-tested.
   */
  test: (body: { roomId?: string; cameraUrl?: string }) =>
    http.post<CameraTestResultDto>('/cameras/test', body),
  /**
   * The URLs a `<video>` and an `<img>` load directly. Both are same-origin,
   * so the session cookie rides along and the API authorizes them like any
   * other request — there is no token to put in a query string.
   */
  streamUrl: (roomId: string) => `/api/cameras/${roomId}/stream`,
  snapshotUrl: (roomId: string) => `/api/cameras/${roomId}/snapshot`,
};

/**
 * Tasks are not paginated: a list of outstanding work that needs paging is a
 * list nobody is working through. The server caps it.
 */
export const tasksApi = {
  list: (params: ListParams = {}) => http.get<TaskDto[]>(`/tasks${qs(params)}`),
  create: announce('added', (body: unknown) => http.post<TaskDto>('/tasks', body)),
  update: announce('saved', (id: string, body: unknown) => http.patch<TaskDto>(`/tasks/${id}`, body)),
  remove: announce('deleted', (id: string) => http.delete<TaskDto>(`/tasks/${id}`)),
};

/**
 * The platform's sales CRM. Everything here needs a platform account; the
 * server narrows a CRM member to their own leads whatever is asked for.
 */
export const crmApi = {
  statuses: () => http.get<LeadStatusDto[]>('/crm/statuses'),
  createStatus: announce('added', (body: unknown) => http.post<LeadStatusDto>('/crm/statuses', body)),
  updateStatus: announce('saved', (id: string, body: unknown) => http.patch<LeadStatusDto>(`/crm/statuses/${id}`, body)),
  removeStatus: announce('deleted', (id: string) => http.delete<void>(`/crm/statuses/${id}`)),
  reorderStatuses: announce('saved', (ids: string[]) => http.put<LeadStatusDto[]>('/crm/statuses/order', { ids })),

  campaigns: () => http.get<LeadCampaignDto[]>('/crm/campaigns'),
  createCampaign: announce('added', (body: unknown) => http.post<LeadCampaignDto>('/crm/campaigns', body)),
  updateCampaign: announce('saved', (id: string, body: unknown) => http.patch<LeadCampaignDto>(`/crm/campaigns/${id}`, body)),
  removeCampaign: announce('deleted', (id: string) => http.delete<void>(`/crm/campaigns/${id}`)),

  leads: (params: ListParams = {}) => http.get<Paginated<LeadDto>>(`/crm/leads${qs(params)}`),
  lead: (id: string) => http.get<LeadDetailDto>(`/crm/leads/${id}`),
  updateLead: announce('saved', (id: string, body: unknown) => http.patch<LeadDetailDto>(`/crm/leads/${id}`, body)),
  removeLead: announce('deleted', (id: string) => http.delete<void>(`/crm/leads/${id}`)),
  comment: announce('added', (id: string, body: string) => http.post<LeadCommentDto>(`/crm/leads/${id}/comments`, { body })),
  /** Owner only: the organization and its director, made from the lead. */
  createOrganization: announce('added', (id: string, body: CreateOrganizationFromLeadInput) =>
    http.post<CreateOrganizationFromLeadResult>(`/crm/leads/${id}/organization`, body)),

  team: () => http.get<AdminMemberDto[]>('/crm/team'),
  addMember: announce('added', (body: unknown) =>
    http.post<{ member: AdminMemberDto; tempPassword: string }>('/crm/team', body)),
  setMemberStatus: announce('saved', (id: string, status: 'active' | 'disabled') =>
    http.patch<AdminMemberDto>(`/crm/team/${id}/status`, { status })),
  setMemberRole: announce('saved', (id: string, roleId: string) =>
    http.patch<AdminMemberDto>(`/crm/team/${id}/role`, { roleId })),
  resetMemberPassword: announce('passwordReset', (id: string) =>
    http.post<{ tempPassword: string }>(`/crm/team/${id}/reset-password`)),
};

/** Contract templates (the Contracts menu) and the contracts made for students. */
export const contractsApi = {
  templates: () => http.get<ContractTemplateDto[]>('/contract-templates'),
  /** A ready-made contract: its file, title, and the class + subject (school) or subject (centre) it is for. */
  upload: announce('added', (file: File, fields: { name?: string; classId?: string; subjectId?: string; subjectName?: string }) => {
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(fields)) if (value) form.append(key, value);
    return http.upload<ContractTemplateDto>('/contract-templates', form);
  }),
  update: announce('saved', (id: string, body: { name?: string; classId?: string; subjectId?: string; subjectName?: string }) =>
    http.patch<ContractTemplateDto>(`/contract-templates/${id}`, body)),
  options: (studentId: string) => http.get<ContractOptionDto[]>(`/students/${studentId}/contract-options`),
  replaceFile: announce('saved', (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return http.upload<ContractTemplateDto>(`/contract-templates/${id}/file`, form);
  }),
  removeTemplate: announce('deleted', (id: string) => http.delete<void>(`/contract-templates/${id}`)),
  /** Saves the file on this device (see `downloadFile`, which also serves the Telegram Mini App). */
  templateFile: (id: string, fileName: string) => downloadFile(`/contract-templates/${id}/file`, fileName),
  sample: () => downloadFile(`/contract-templates/sample?lang=${currentLanguage()}`, 'contract-template.docx'),

  forStudent: (studentId: string) => http.get<StudentContractDto[]>(`/students/${studentId}/contracts`),
  make: announce('added', (studentId: string, templateId: string) =>
    http.post<StudentContractDto>(`/students/${studentId}/contracts`, { templateId })),
  download: (id: string, format: 'pdf' | 'docx', fileName: string) =>
    downloadFile(`/student-contracts/${id}/download?format=${format}`, fileName),
  remove: announce('deleted', (id: string) => http.delete<void>(`/student-contracts/${id}`)),
};

/** An organization's roles. Shaping them is the director's alone. */
export const rolesApi = {
  list: () => http.get<RoleDto[]>('/roles'),
  create: announce('added', (body: unknown) => http.post<RoleDto>('/roles', body)),
  update: announce('saved', (id: string, body: unknown) => http.patch<RoleDto>(`/roles/${id}`, body)),
  remove: announce('deleted', (id: string) => http.delete<void>(`/roles/${id}`)),
  people: () => http.get<RoleMemberDto[]>('/roles/people'),
  assign: announce('saved', (userId: string, roleId: string) => http.patch<RoleMemberDto[]>(`/roles/people/${userId}`, { roleId })),
};

/** The platform team's roles. Shaping them is the owner's alone. */
export const platformRolesApi = {
  list: () => http.get<RoleDto[]>('/platform-roles'),
  create: announce('added', (body: unknown) => http.post<RoleDto>('/platform-roles', body)),
  update: announce('saved', (id: string, body: unknown) => http.patch<RoleDto>(`/platform-roles/${id}`, body)),
  remove: announce('deleted', (id: string) => http.delete<void>(`/platform-roles/${id}`)),
};

export const staffApi = {
  ...crud<UserDto>('staff'),
  /**
   * Creating a staff member returns the generated password ONCE. It is never
   * stored: the old schema kept it in plaintext in the database indefinitely.
   */
  create: announce('added', (body: unknown) =>
    http.post<{ user: UserDto; tempPassword: string }>('/staff', body)),
  resetPassword: announce('passwordReset', (id: string) =>
    http.post<{ user: UserDto; tempPassword: string }>(`/staff/${id}/reset-password`)),
};

export const settingsApi = {
  get: () => http.get<SettingsDto>('/settings'),
  update: announce('saved', (body: unknown) => http.patch<SettingsDto>('/settings', body)),
  /** A course centre: how many recorded months switching to `billingType` would rewrite. */
  billingPreview: (billingType: BillingType) =>
    http.get<BillingTypePreviewDto>(`/settings/billing-type/preview${qs({ billingType })}`),
  /** A course centre: switch every group to Oylik or Kunlik and work recorded months out again. */
  setBillingType: announce('saved', (billingType: BillingType) =>
    http.put<{ from: BillingType; billingType: BillingType; months: number; students: number }>('/settings/billing-type', {
      billingType,
    })),
  /** A course centre: whether students with a late fee are stopped, and who is given the tasks. */
  paymentStops: () => http.get<PaymentStopsSettingsDto>('/settings/payment-stops'),
  setPaymentStops: announce('saved', (body: UpdatePaymentStopsSettingsInput) =>
    http.put<PaymentStopsSettingsDto>('/settings/payment-stops', body)),
};

/** An organization row in the platform-admin list, with its counts. */
export interface AdminOrganizationRow extends OrganizationDto {
  userCount: number;
  studentCount: number;
  courseCount: number;
}

export const financeApi = {
  /**
   * The endpoint that replaced the client's insert-vs-update branching. The
   * caller names the student, group and month; the server decides whether a row
   * exists and what the month is worth after discounts.
   */
  record: announce('paid', (body: {
    studentId: string;
    courseId: string;
    billingMonth: string;
    amount: number;
    paymentMethod?: string;
    paymentType?: 'monthly' | 'one_time';
    notes?: string;
  }) => http.post<PaymentDto>('/payments/record', body)),

  markPaid: announce('paid', (id: string, paymentMethod?: string) =>
    http.post<PaymentDto>(`/payments/${id}/mark-paid`, { paymentMethod })),

  timeline: (params: { studentId?: string; courseId?: string }) =>
    http.get<EnrollmentTimelineDto[]>(`/payments/timeline${qs(params)}`),

  debtors: (params: {
    mode?: DebtorsMode;
    month?: string;
    courseId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  } = {}) => http.get<DebtorsResponseDto>(`/debtors${qs(params)}`),

  /** Payment records added up, whatever page of them is on screen. */
  totals: (params: { studentId?: string; courseId?: string; month?: string; paymentType?: 'monthly' | 'one_time' }) =>
    http.get<PaymentTotalsDto>(`/payments/summary${qs(params)}`),

  /** A student's billed, paid and outstanding, by the Debtors rule. */
  balance: (studentId: string) => http.get<StudentBalanceDto>(`/payments/balance${qs({ studentId })}`),

  /** A group's expected (every student's fee up to this month) and collected. */
  groupMoney: (courseId: string) => http.get<GroupMoneyDto>(`/payments/group-summary${qs({ courseId })}`),

  dashboard: (officeId?: string) =>
    http.get<DashboardSummaryDto>(`/dashboard/summary${qs({ officeId })}`),
  revenueTrend: (months = 6, officeId?: string) =>
    http.get<{ monthKey: string; collected: number; billed: number }[]>(
      `/dashboard/revenue-trend${qs({ months, officeId })}`,
    ),
};

export const activityApi = {
  list: (params: { entityType?: string; entityId?: string; page?: number; pageSize?: number } = {}) =>
    http.get<Paginated<ActionLogDto>>(`/activity${qs(params)}`),
};

export const searchApi = {
  query: (q: string) =>
    http.get<{ kind: string; id: string; title: string; subtitle: string | null }[]>(
      `/search${qs({ q })}`,
    ),
};

export const notificationsApi = {
  list: (params: ListParams = {}) =>
    http.get<Paginated<NotificationDto> & { unread: number }>(`/notifications${qs(params)}`),
  markRead: (id: string) => http.post<void>(`/notifications/${id}/read`),
  markAllRead: () => http.post<{ updated: number }>('/notifications/read-all'),
};

export const chatApi = {
  openThread: (body: {
    visitorId?: string;
    visitorName?: string;
    visitorPhone?: string;
    userRole?: string;
  }) => http.post<Row>('/chat/threads', body),
  /** The conversation this person already has, or null. Creates nothing. */
  mine: () => http.get<Row | null>('/chat/threads/mine'),
  messages: (threadId: string) => http.get<Row[]>(`/chat/threads/${threadId}/messages`),
  send: (threadId: string, text: string) =>
    http.post<Row>(`/chat/threads/${threadId}/messages`, { text }),
};

export const adminApi = {
  stats: () => http.get<Row>('/admin/stats'),
  visits: (days = 7) =>
    http.get<{ day: string; visits: number; uniqueVisitors: number }[]>(
      `/admin/analytics/visits${qs({ days })}`,
    ),
  registrations: (params: ListParams = {}) =>
    http.get<Paginated<RegistrationRequestDto>>(`/admin/registrations${qs(params)}`),
  approve: announce('approved', (id: string) =>
    http.post<{
      organization: OrganizationDto;
      user: UserDto;
      tempPassword: string;
      sms: { status: 'sent' | 'skipped' | 'failed' };
    }>(`/admin/registrations/${id}/approve`)),
  reject: announce('rejected', (id: string, reason?: string) =>
    http.post<RegistrationRequestDto>(`/admin/registrations/${id}/reject`, { reason })),
  organizations: (params: ListParams = {}) =>
    http.get<Paginated<AdminOrganizationRow>>(`/admin/organizations${qs(params)}`),
  updateOrganization: announce('saved', (id: string, body: unknown) =>
    http.patch<OrganizationDto>(`/admin/organizations/${id}`, body)),
  uploadOrganizationLogo: announce('saved', (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return http.upload<OrganizationDto>(`/admin/organizations/${id}/logo`, form);
  }),
  removeOrganizationLogo: announce('deleted', (id: string) => http.delete<OrganizationDto>(`/admin/organizations/${id}/logo`)),
  /**
   * The owner's bots. Tokens are write-only and never come back. Switching and
   * connecting may answer with a warning instead of doing anything, so the
   * screen says when it was done, not `announce`.
   */
  telegramBots: () => http.get<TelegramBotsDto>('/integrations/telegram/bots'),
  addTelegramBot: announce('added', (body: AddTelegramBotDto) =>
    http.post<TelegramBotAddedDto>('/integrations/telegram/bots', body)),
  removeTelegramBot: announce('deleted', (id: string) => http.delete<void>(`/integrations/telegram/bots/${id}`)),
  testTelegramBot: (id: string) => http.post<TelegramTestResultDto>(`/integrations/telegram/bots/${id}/test`, {}),
  connectTelegramBot: (id: string, confirmed: TelegramConfirmation[]) =>
    http.post<TelegramSwitchResultDto>(`/integrations/telegram/bots/${id}/connect`, { confirmed }),
  setTelegramFunction: (id: string, fn: TelegramFunction, body: UpdateTelegramFunctionDto) =>
    http.put<TelegramSwitchResultDto>(`/integrations/telegram/bots/${id}/functions/${fn}`, body),
  setTelegramGroup: announce('saved', (fn: TelegramGroupFunction, body: UpdateTelegramGroupDto) =>
    http.put<void>(`/integrations/telegram/functions/${fn}/group`, body)),
};

export const telegramApi = {
  /** The debtors bot's @name, for the "start the bot" link on a group's form. */
  debtorsBot: () => http.get<DebtorsBotDto>('/integrations/telegram/debtors-bot'),
};

/** A course centre director's control of the debtors bot (their profile window). */
export const directorBotApi = {
  status: () => http.get<DirectorBotDto>('/debtors-bot'),
  /** A fresh one-time code — no popup: the code itself is what appears. */
  code: () => http.post<DirectorBotCodeDto>('/debtors-bot/code'),
  disconnect: announce('saved', () => http.delete<DirectorBotDto>('/debtors-bot/link')),
  update: announce('saved', (body: UpdateDirectorBotDto) => http.patch<DirectorBotDto>('/debtors-bot', body)),
};

/** A course centre teacher's own Telegram link, for the attendance reminders (their profile window). */
export const teacherBotApi = {
  status: () => http.get<TeacherBotDto>('/my-telegram'),
  /** A fresh one-time code — no popup: the code itself is what appears. */
  code: () => http.post<DirectorBotCodeDto>('/my-telegram/code'),
  disconnect: announce('saved', () => http.delete<TeacherBotDto>('/my-telegram/link')),
};

export const publicApi = {
  /** The advert form. The answer is always the same empty success. */
  submitLead: (body: {
    orgType: string;
    name: string;
    position: string;
    phone: string;
    message: string;
    campaign?: string;
    website?: string;
  }) => http.post<{ ok: true }>('/leads', body),
  bootstrap: () => http.get<{ needsSetup: boolean }>('/auth/bootstrap'),
  register: (body: {
    orgType: string;
    fullName: string;
    phone: string;
    position?: string;
    orgName: string;
    /** The approval SMS is sent in this language. */
    language?: Language;
  }) => http.post<Row>('/registrations', body),
  recordVisit: (path: string, visitorHash?: string) =>
    http.post<void>('/visits', { path, visitorHash }),
};

export const filesApi = {
  upload: (file: File, kind: 'image' | 'document' = 'image', folder = 'uploads') => {
    const fd = new FormData();
    fd.append('file', file);
    return http.upload<{ key: string; url: string; size: number; contentType: string }>(
      `/files/upload${qs({ kind, folder })}`,
      fd,
    );
  },
  remove: (key: string) => http.delete<{ deleted: boolean }>(`/files${qs({ key })}`),
};
