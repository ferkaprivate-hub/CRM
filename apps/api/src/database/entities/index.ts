/**
 * The entity registry.
 *
 * Listed explicitly rather than discovered by glob: globs resolve differently
 * under ts-node (`.ts`) and the compiled build (`.js`), and pnpm's isolated
 * node_modules makes that difference easy to get wrong. An explicit array is
 * the one form that behaves identically for the Nest app, the TypeORM CLI and
 * the migration runner.
 */
import { ActionLog } from './action-log.entity';
import { AcademicYear } from './academic-year.entity';
import { Attendance } from './attendance.entity';
import { ClassSubjectAssignment } from './class-subject-assignment.entity';
import { CurriculumItem } from './curriculum-item.entity';
import { FinalGrade } from './final-grade.entity';
import { Grade } from './grade.entity';
import { GradingPeriod } from './grading-period.entity';
import { Lesson } from './lesson.entity';
import { LessonSession } from './lesson-session.entity';
import { LessonType } from './lesson-type.entity';
import { SchoolClass } from './school-class.entity';
import { StudentClassHistory } from './student-class-history.entity';
import { StudentExit } from './student-exit.entity';
import { Subject } from './subject.entity';
import { TimeSlot } from './time-slot.entity';
import { Transcript } from './transcript.entity';
import { Admin } from './admin.entity';
import { ChatMessage } from './chat-message.entity';
import { ChatThread } from './chat-thread.entity';
import { Course } from './course.entity';
import { CourseAttendance, CourseLesson } from './course-lesson.entity';
import { CourseLessonType } from './course-lesson-type.entity';
import { CourseLessonCategory, CourseLessonGrade, GradingCategory } from './grading.entity';
import { CourseSchedule } from './course-schedule.entity';
import { CourseSession } from './course-session.entity';
import { Discount } from './discount.entity';
import { Enrollment } from './enrollment.entity';
import { Expense } from './expense.entity';
import { Notification } from './notification.entity';
import { Office } from './office.entity';
import { Organization } from './organization.entity';
import { PageVisit } from './page-visit.entity';
import { Payment } from './payment.entity';
import { PaymentStop, PaymentStopPeriod } from './payment-stop.entity';
import { RefreshToken } from './refresh-token.entity';
import { RegistrationRequest } from './registration-request.entity';
import { Room } from './room.entity';
import { Settings } from './settings.entity';
import { Student } from './student.entity';
import { Task } from './task.entity';
import { Lead, LeadCampaign, LeadComment, LeadStatus } from './lead.entity';
import { AdminRole, Role } from './role.entity';
import { ContractTemplate, StudentContract } from './contract.entity';
import { StudentDiscount } from './student-discount.entity';
import { Teacher } from './teacher.entity';
import { TelegramSettings } from './telegram-settings.entity';
import { TelegramBot, TelegramFunctionBot } from './telegram-bot.entity';
import { DebtorsBotLink } from './debtors-bot-link.entity';
import { AttendanceCheck, AttendanceNotice, TeacherBotLink } from './attendance-discipline.entity';
import { SalaryAdjustment, SalaryPayout, SalaryTariff, SalaryTariffRate, TeacherSalaryTerm, TeacherWorkPeriod } from './salary.entity';
import { User } from './user.entity';

export * from './base.entity';
export type { AttendanceNoticeKind } from './attendance-discipline.entity';
export {
  ActionLog,
  AcademicYear,
  Attendance,
  ClassSubjectAssignment,
  CurriculumItem,
  FinalGrade,
  Grade,
  GradingCategory,
  GradingPeriod,
  Lesson,
  LessonSession,
  LessonType,
  SchoolClass,
  StudentClassHistory,
  StudentExit,
  Subject,
  TimeSlot,
  Transcript,
  Admin,
  ChatMessage,
  ChatThread,
  Course,
  CourseAttendance,
  CourseLesson,
  CourseLessonCategory,
  CourseLessonGrade,
  CourseLessonType,
  CourseSchedule,
  CourseSession,
  Discount,
  Enrollment,
  Expense,
  Notification,
  Office,
  Organization,
  PageVisit,
  Payment,
  PaymentStop,
  PaymentStopPeriod,
  RefreshToken,
  RegistrationRequest,
  Room,
  Settings,
  Student,
  Task,
  Lead,
  LeadCampaign,
  LeadComment,
  LeadStatus,
  Role,
  AdminRole,
  ContractTemplate,
  StudentContract,
  StudentDiscount,
  Teacher,
  TelegramSettings,
  TelegramBot,
  TelegramFunctionBot,
  DebtorsBotLink,
  TeacherBotLink,
  AttendanceNotice,
  AttendanceCheck,
  SalaryTariff,
  SalaryTariffRate,
  TeacherSalaryTerm,
  SalaryPayout,
  SalaryAdjustment,
  TeacherWorkPeriod,
  User,
};

export const entities = [
  ActionLog,
  AcademicYear,
  Attendance,
  ClassSubjectAssignment,
  CurriculumItem,
  FinalGrade,
  Grade,
  GradingCategory,
  GradingPeriod,
  Lesson,
  LessonSession,
  LessonType,
  SchoolClass,
  StudentClassHistory,
  StudentExit,
  Subject,
  TimeSlot,
  Transcript,
  Admin,
  ChatMessage,
  ChatThread,
  Course,
  CourseAttendance,
  CourseLesson,
  CourseLessonCategory,
  CourseLessonGrade,
  CourseLessonType,
  CourseSchedule,
  CourseSession,
  Discount,
  Enrollment,
  Expense,
  Notification,
  Office,
  Organization,
  PageVisit,
  Payment,
  PaymentStop,
  PaymentStopPeriod,
  RefreshToken,
  RegistrationRequest,
  Room,
  Settings,
  Student,
  Task,
  Lead,
  LeadCampaign,
  LeadComment,
  LeadStatus,
  Role,
  AdminRole,
  ContractTemplate,
  StudentContract,
  StudentDiscount,
  Teacher,
  TelegramSettings,
  TelegramBot,
  TelegramFunctionBot,
  DebtorsBotLink,
  TeacherBotLink,
  AttendanceNotice,
  AttendanceCheck,
  SalaryTariff,
  SalaryTariffRate,
  TeacherSalaryTerm,
  SalaryPayout,
  SalaryAdjustment,
  TeacherWorkPeriod,
  User,
];

/**
 * Tables that carry `organization_id` and are therefore subject to tenant
 * scoping, RLS and the composite foreign keys. Kept next to the registry so
 * the migrations and the runtime guard iterate the same list.
 */
export const ORG_OWNED_TABLES = [
  'action_logs',
  'courses',
  'discounts',
  'enrollments',
  'expenses',
  'offices',
  'payments',
  'settings',
  'student_discounts',
  'students',
  'teachers',
  'users',
] as const;
