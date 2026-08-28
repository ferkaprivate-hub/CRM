import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatMonth } from '@/lib/format';
import { PageHeader, Spinner, Badge } from '@/components/ui';
import { Users, BookOpen, Wallet, TrendingUp, AlertCircle, GraduationCap, Building2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import type { Payment, Expense, Student, Enrollment, Office, Course } from '@/types/database';

export function Dashboard() {
  const { organization } = useAuth();
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [officeFilter, setOfficeFilter] = useState<string>('all');

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [studentsRes, coursesRes, enrollmentsRes, paymentsRes, expensesRes, officesRes] = await Promise.all([
        supabase.from('students').select('*, office:offices(*)').eq('organization_id', organization?.id),
        supabase.from('courses').select('*, office:offices(*)').eq('organization_id', organization?.id),
        supabase.from('enrollments').select('*').eq('organization_id', organization?.id),
        supabase.from('payments').select('*, student:students(*), course:courses(*)').eq('organization_id', organization?.id),
        supabase.from('expenses').select('*').eq('organization_id', organization?.id),
        supabase.from('offices').select('*').eq('is_active', true).eq('organization_id', organization?.id).order('name'),
      ]);
      setStudents(studentsRes.data ?? []);
      setCourses(coursesRes.data ?? []);
      setEnrollments(enrollmentsRes.data ?? []);
      setPayments(paymentsRes.data ?? []);
      setExpenses(expensesRes.data ?? []);
      setOffices(officesRes.data ?? []);
      setLoading(false);
    })();
  }, []);

  if (loading) return <Spinner />;

  // Filter by office
  const officeStudentIds = officeFilter === 'all' ? null : new Set(students.filter((s) => s.office_id === officeFilter).map((s) => s.id));
  const officeCourseIds = officeFilter === 'all' ? null : new Set(courses.filter((c) => c.office_id === officeFilter).map((c) => c.id));

  const filteredStudents = officeStudentIds ? students.filter((s) => officeStudentIds.has(s.id)) : students;
  const filteredCourses = officeCourseIds ? courses.filter((c) => officeCourseIds.has(c.id)) : courses;
  const filteredEnrollments = officeStudentIds ? enrollments.filter((e) => officeStudentIds.has(e.student_id)) : enrollments;
  const filteredPayments = officeStudentIds ? payments.filter((p) => officeStudentIds.has(p.student_id)) : payments;

  const activeStudents = filteredStudents.filter((s) => s.status === 'active');
  const activeEnrollments = filteredEnrollments.filter((e) => e.status === 'active');

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthPayments = filteredPayments.filter((p) => p.billing_month.startsWith(currentMonthKey));
  const monthExpenses = expenses.filter((e) => e.expense_date.startsWith(currentMonthKey));

  const totalExpected = monthPayments.reduce((sum, p) => sum + Number(p.amount), 0);
  const totalCollected = monthPayments.reduce((sum, p) => sum + Number(p.amount_paid), 0);
  const totalExpenses = monthExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
  const netIncome = totalCollected - totalExpenses;

  const overduePayments = filteredPayments.filter((p) => p.status === 'overdue');
  const pendingPayments = filteredPayments.filter((p) => p.status === 'pending' || p.status === 'partial');

  const stats = [
    { label: 'Active Students', value: activeStudents.length.toString(), icon: <Users size={22} />, color: 'bg-sky-50 text-sky-600' },
    { label: 'Active Groups', value: filteredCourses.length.toString(), icon: <BookOpen size={22} />, color: 'bg-teal-50 text-teal-600' },
    { label: 'Active Enrollments', value: activeEnrollments.length.toString(), icon: <GraduationCap size={22} />, color: 'bg-indigo-50 text-indigo-600' },
    { label: `Collected — ${formatMonth(currentMonthKey)}`, value: formatCurrency(totalCollected), icon: <Wallet size={22} />, color: 'bg-emerald-50 text-emerald-600' },
  ];

  const selectedOffice = offices.find((o) => o.id === officeFilter);

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={selectedOffice ? `${selectedOffice.name} — overview of activity and finances.` : "Overview of your education center's activity and finances."} />

      {/* Office filter */}
      <div className="mb-6 flex items-center gap-2">
        <Building2 size={18} className="text-slate-400" />
        <select value={officeFilter} onChange={(e) => setOfficeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500">
          <option value="all">All Offices</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${stat.color}`}>{stat.icon}</div>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{stat.value}</p>
            <p className="mt-1 text-sm text-slate-500">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Finance summary */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <TrendingUp size={18} className="text-emerald-600" />
            <span className="text-sm font-medium">Expected Revenue</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(totalExpected)}</p>
          <p className="mt-1 text-sm text-slate-500">{formatMonth(currentMonthKey)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <Wallet size={18} className="text-sky-600" />
            <span className="text-sm font-medium">Collected</span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(totalCollected)}</p>
          <p className="mt-1 text-sm text-slate-500">{totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0}% of expected</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <Wallet size={18} className="text-slate-500" />
            <span className="text-sm font-medium">Net Income</span>
          </div>
          <p className={`mt-3 text-2xl font-bold ${netIncome >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{formatCurrency(netIncome)}</p>
          <p className="mt-1 text-sm text-slate-500">{formatCurrency(totalCollected)} in — {formatCurrency(totalExpenses)} out</p>
        </div>
      </div>

      {/* Payment alerts */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-rose-600" />
            <h3 className="text-sm font-semibold text-rose-900">Overdue Payments</h3>
          </div>
          {overduePayments.length === 0 ? (
            <p className="mt-3 text-sm text-rose-600">No overdue payments. Everything is on track.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {overduePayments.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                  <span className="text-sm text-slate-700">{p.student?.first_name} {p.student?.last_name}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</span>
                    <Badge status="overdue" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
          <div className="flex items-center gap-2">
            <AlertCircle size={18} className="text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-900">Pending Payments</h3>
          </div>
          {pendingPayments.length === 0 ? (
            <p className="mt-3 text-sm text-amber-600">No pending payments this period.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {pendingPayments.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                  <span className="text-sm text-slate-700">{p.student?.first_name} {p.student?.last_name} — {formatMonth(p.billing_month.slice(0, 7))}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">{formatCurrency(Number(p.amount))}</span>
                    <Badge status={p.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
