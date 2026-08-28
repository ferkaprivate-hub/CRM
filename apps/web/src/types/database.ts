/**
 * Row shapes as Supabase returns them (snake_case).
 *
 * The closed value sets below are NOT declared here: they are stored in the
 * database and compared by value, so the API and the browser have to agree on
 * them literally. They live in `@edu/contracts` and are re-exported so existing
 * imports from this module keep working unchanged.
 *
 * The interfaces in this file are replaced by the camelCase DTOs from
 * `@edu/contracts` when each page moves onto the NestJS API.
 */
export type {
  StudentStatus,
  Gender,
  TeacherStatus,
  EnrollmentStatus,
  PaymentType,
  PaymentStatus,
  ExpenseCategory,
  OrgType,
  OrgStatus,
  RegistrationStatus,
  DiscountType,
  DiscountApplyTo,
  UserRole as ProfileRole,
} from '@edu/contracts';

import type {
  StudentStatus,
  Gender,
  TeacherStatus,
  EnrollmentStatus,
  PaymentType,
  PaymentStatus,
  ExpenseCategory,
  OrgType,
  OrgStatus,
  RegistrationStatus,
  DiscountType,
  DiscountApplyTo,
  UserRole as ProfileRole,
} from '@edu/contracts';

export interface Organization {
  id: string;
  name: string;
  type: OrgType;
  phone: string | null;
  status: OrgStatus;
  created_at: string;
}

export interface RegistrationRequest {
  id: string;
  org_type: OrgType;
  full_name: string;
  phone: string;
  position: string;
  org_name: string;
  status: RegistrationStatus;
  email: string | null;
  temp_password: string | null;
  organization_id: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export type RegistrationRequestInsert = Omit<RegistrationRequest, 'id' | 'status' | 'email' | 'temp_password' | 'organization_id' | 'created_at' | 'reviewed_at'>;

export interface Profile {
  id: string;
  organization_id: string | null;
  full_name: string;
  position: string;
  role: ProfileRole;
  avatar_url: string | null;
  phone: string | null;
  office_id: string | null;
  created_at: string;
  organization?: Organization;
  office?: Office;
}

export interface PageVisit {
  id: string;
  visited_at: string;
  path: string;
  visitor_hash: string | null;
}

export interface PlatformAdmin {
  id: string;
  email: string;
  phone: string | null;
  created_at: string;
}

export interface Office {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  is_active: boolean;
  organization_id: string | null;
  created_at: string;
}

export interface Settings {
  id: number;
  payment_methods: string[];
  group_levels: string[];
  subjects: string[];
  organization_id: string | null;
  updated_at: string;
}

export interface Student {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  date_of_birth: string | null;
  gender: Gender | null;
  address: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  status: StudentStatus;
  notes: string | null;
  office_id: string | null;
  subjects: string[];
  organization_id: string | null;
  created_at: string;
  office?: Office;
}

export interface Teacher {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  subject: string | null;
  subjects: string[];
  status: TeacherStatus;
  notes: string | null;
  organization_id: string | null;
  created_at: string;
}

/**
 * Shape accepted by a form / `.insert()` call.
 *
 * `K` — server-managed columns (`id`, `created_at`) and joined relations — is
 * optional rather than removed, because edit forms are seeded from a full row
 * that still carries those keys and strips them just before the write.
 * `organization_id` is optional because every call site attaches it at the
 * `.insert()` call rather than holding it in form state.
 */
type Insertable<T, K extends keyof T> = Omit<T, K | 'organization_id'> &
  Partial<Pick<T, K>> & { organization_id?: string | null };

export type TeacherInsert = Insertable<Teacher, 'id' | 'created_at'>;

export interface Course {
  id: string;
  name: string;
  description: string | null;
  level: string | null;
  subject: string | null;
  teacher_name: string | null;
  teacher_id: string | null;
  schedule: string | null;
  capacity: number | null;
  monthly_fee: number;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  office_id: string | null;
  organization_id: string | null;
  created_at: string;
  office?: Office;
  teacher?: Teacher;
}

export interface Enrollment {
  id: string;
  student_id: string;
  course_id: string;
  enrollment_date: string;
  status: EnrollmentStatus;
  individual_monthly_fee: number;
  organization_id: string | null;
  created_at: string;
  student?: Student;
  course?: Course;
}

export interface Payment {
  id: string;
  student_id: string;
  course_id: string;
  amount: number;
  amount_paid: number;
  billing_month: string;
  due_date: string | null;
  status: PaymentStatus;
  payment_type: PaymentType;
  payment_method: string | null;
  paid_at: string | null;
  notes: string | null;
  organization_id: string | null;
  created_at: string;
  student?: Student;
  course?: Course;
}

export interface Expense {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  expense_date: string;
  vendor: string | null;
  organization_id: string | null;
  created_at: string;
}

export type StudentInsert = Insertable<Student, 'id' | 'created_at' | 'office'>;
export type CourseInsert = Insertable<Course, 'id' | 'created_at' | 'office' | 'teacher'>;
export type EnrollmentInsert = Insertable<Enrollment, 'id' | 'created_at' | 'student' | 'course'>;
export type PaymentInsert = Insertable<Payment, 'id' | 'created_at' | 'student' | 'course'>;
export type ExpenseInsert = Insertable<Expense, 'id' | 'created_at'>;
export type OfficeInsert = Insertable<Office, 'id' | 'created_at'>;

export interface ActionLog {
  id: string;
  entity_type: string;
  entity_id: string | null;
  entity_name: string | null;
  action: string;
  description: string;
  organization_id: string | null;
  created_at: string;
}

export type ActionLogInsert = Insertable<ActionLog, 'id' | 'created_at'>;

export interface Discount {
  id: string;
  name: string;
  description: string | null;
  type: DiscountType;
  value: number;
  is_active: boolean;
  organization_id: string | null;
  created_at: string;
}

export type DiscountInsert = Insertable<Discount, 'id' | 'created_at'>;

export interface StudentDiscount {
  id: string;
  student_id: string;
  course_id: string;
  discount_id: string;
  apply_to: DiscountApplyTo;
  target_month: string | null;
  created_at: string;
  discount?: Discount;
  student?: Student;
  course?: Course;
}

export type StudentDiscountInsert = Insertable<StudentDiscount, 'id' | 'created_at' | 'discount' | 'student' | 'course'>;
