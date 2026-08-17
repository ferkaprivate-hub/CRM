export type StudentStatus = 'active' | 'inactive' | 'graduated';
export type Gender = 'male' | 'female' | 'other';
export type EnrollmentStatus = 'active' | 'completed' | 'withdrawn';
export type PaymentType = 'monthly' | 'one_time';
export type PaymentStatus = 'pending' | 'partial' | 'paid' | 'overdue';
export type ExpenseCategory = 'rent' | 'salaries' | 'supplies' | 'utilities' | 'marketing' | 'other';
export type OrgType = 'private_school' | 'course_center';
export type OrgStatus = 'active' | 'suspended';
export type RegistrationStatus = 'pending' | 'approved' | 'rejected';
export type ProfileRole = 'admin' | 'member';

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

export type TeacherStatus = 'active' | 'inactive';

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

export type TeacherInsert = Omit<Teacher, 'id' | 'created_at'>;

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

export type StudentInsert = Omit<Student, 'id' | 'created_at' | 'office'>;
export type CourseInsert = Omit<Course, 'id' | 'created_at' | 'office' | 'teacher'>;
export type EnrollmentInsert = Omit<Enrollment, 'id' | 'created_at' | 'student' | 'course'>;
export type PaymentInsert = Omit<Payment, 'id' | 'created_at' | 'student' | 'course'>;
export type ExpenseInsert = Omit<Expense, 'id' | 'created_at'>;
export type OfficeInsert = Omit<Office, 'id' | 'created_at'>;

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

export type ActionLogInsert = Omit<ActionLog, 'id' | 'created_at'>;

export type DiscountType = 'amount' | 'percent';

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

export type DiscountInsert = Omit<Discount, 'id' | 'created_at'>;

export type DiscountApplyTo = 'all_months' | 'specific_month';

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

export type StudentDiscountInsert = Omit<StudentDiscount, 'id' | 'created_at' | 'discount' | 'student' | 'course'>;
