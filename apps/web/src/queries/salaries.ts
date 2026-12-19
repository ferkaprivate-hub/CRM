import { useQuery } from '@tanstack/react-query';
import { salariesApi, teacherPageApi } from '@/api/salaries';
import { qk } from './keys';

/** One month for every teacher. Stepping through months does not flash empty. */
export const useSalaryMonth = (month: string, enabled = true) =>
  useQuery({
    queryKey: qk.salaries.month({ month }),
    queryFn: () => salariesApi.month(month),
    enabled,
    placeholderData: (previous) => previous,
  });

/** One teacher's month with its lessons, days, payouts, KPI, penalties and skipped lessons. */
export const useSalaryDetail = (teacherId: string | null, month: string) =>
  useQuery({
    queryKey: qk.salaries.detail(teacherId ?? '', { month }),
    queryFn: () => salariesApi.detail(teacherId!, month),
    enabled: Boolean(teacherId),
  });

export const useSalaryTariffs = (enabled = true) =>
  useQuery({ queryKey: qk.salaryTariffs.all, queryFn: salariesApi.tariffs, enabled });

/** A teacher's tariff now and every change to it. */
export const useTeacherSalary = (teacherId: string, enabled = true) =>
  useQuery({
    queryKey: qk.salaries.terms(teacherId),
    queryFn: () => salariesApi.teacherSalary(teacherId),
    enabled,
  });

/** A teacher's months from their first tariff, payout, KPI or penalty to now. */
export const useTeacherSalaryMonths = (teacherId: string, enabled = true) =>
  useQuery({
    queryKey: qk.salaries.teacherMonths(teacherId),
    queryFn: () => salariesApi.teacherMonths(teacherId),
    enabled,
  });

export const useTeacherTeaching = (teacherId: string) =>
  useQuery({ queryKey: qk.teachers.teaching(teacherId), queryFn: () => teacherPageApi.teaching(teacherId) });
