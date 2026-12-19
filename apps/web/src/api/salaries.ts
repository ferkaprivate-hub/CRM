import type {
  CancelSalaryAdjustmentInput,
  CancelSalaryPayoutInput,
  CreateSalaryTariffInput,
  DeleteSalaryTariffResultDto,
  GiveSalaryAdjustmentInput,
  RecordSalaryPayoutInput,
  SalaryAdjustmentResultDto,
  SalaryDetailDto,
  SalaryMonthDto,
  SalaryPayoutResultDto,
  SalaryTariffDto,
  SetTeacherSalaryInput,
  TeacherSalaryDto,
  TeacherSalaryMonthsDto,
  TeacherTeachingDto,
  UpdateSalaryTariffInput,
} from '@edu/contracts';
import { announce, http, qs } from './http';

/**
 * Teacher salaries — course centres only. A month's pay is worked out on the
 * server on every read; nothing here sends a total or a status.
 */
export const salariesApi = {
  month: (month?: string | null) => http.get<SalaryMonthDto>(`/salaries${qs({ month })}`),
  detail: (teacherId: string, month?: string | null) =>
    http.get<SalaryDetailDto>(`/salaries/${teacherId}${qs({ month })}`),
  recordPayout: announce('paid', (teacherId: string, body: RecordSalaryPayoutInput) =>
    http.post<SalaryPayoutResultDto>(`/salaries/${teacherId}/payouts`, body)),
  cancelPayout: announce('saved', (id: string, body: CancelSalaryPayoutInput) =>
    http.post<SalaryPayoutResultDto>(`/salaries/payouts/${id}/cancel`, body)),
  giveAdjustment: announce('added', (teacherId: string, body: GiveSalaryAdjustmentInput) =>
    http.post<SalaryAdjustmentResultDto>(`/salaries/${teacherId}/adjustments`, body)),
  cancelAdjustment: announce('saved', (id: string, body: CancelSalaryAdjustmentInput) =>
    http.post<SalaryAdjustmentResultDto>(`/salaries/adjustments/${id}/cancel`, body)),

  tariffs: () => http.get<SalaryTariffDto[]>('/salary-tariffs'),
  createTariff: announce('added', (body: CreateSalaryTariffInput) => http.post<SalaryTariffDto>('/salary-tariffs', body)),
  updateTariff: announce('saved', (id: string, body: UpdateSalaryTariffInput) =>
    http.patch<SalaryTariffDto>(`/salary-tariffs/${id}`, body)),
  removeTariff: announce('deleted', (id: string) => http.delete<DeleteSalaryTariffResultDto>(`/salary-tariffs/${id}`)),

  teacherSalary: (teacherId: string) => http.get<TeacherSalaryDto>(`/teachers/${teacherId}/salary`),
  setTeacherSalary: announce('saved', (teacherId: string, body: SetTeacherSalaryInput) =>
    http.put<TeacherSalaryDto>(`/teachers/${teacherId}/salary`, body)),
  teacherMonths: (teacherId: string) => http.get<TeacherSalaryMonthsDto>(`/teachers/${teacherId}/salary-months`),
};

/** A teacher's page: what they teach and when they worked here. Both kinds of organization. */
export const teacherPageApi = {
  teaching: (teacherId: string) => http.get<TeacherTeachingDto>(`/teachers/${teacherId}/teaching`),
};
