import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { MonthEntry, MonthKey } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Student } from '../../database/entities';
import { PaymentTimelineService } from '../finance/payment-timeline.service';

export interface DebtorRow {
  studentId: string;
  studentName: string;
  studentPhone: string | null;
  guardianPhone: string | null;
  courseId: string;
  courseName: string;
  monthKey: MonthKey;
  owed: number;
  amount: number;
  amountPaid: number;
  status: MonthEntry['status'];
  paymentId: string | null;
  dueDate: string | null;
}

export interface DebtorsResult {
  summary: { students: number; entries: number; totalOwed: number };
  items: DebtorRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** True when the expansion hit its cap and the list is incomplete. */
  truncated: boolean;
}

/** Hard ceiling on expanded rows, so one request cannot blow up the heap. */
const MAX_EXPANDED_ROWS = 5000;

@Injectable()
export class DebtorsService {
  private readonly students;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly timelines: PaymentTimelineService,
    private readonly clock: ClockService,
  ) {
    this.students = repos.forEntity(Student);
  }

  /**
   * Who owes what.
   *
   * Unpaid months mostly do not exist as rows — they are computed — so this
   * cannot be a plain paginated SQL query. The mitigation is scope, not
   * cleverness: by default only the current month is expanded, which is the
   * view the UI actually shows. `all=true` walks the whole history and is
   * capped, reporting `truncated` rather than silently returning a short list.
   */
  async find(options: {
    month?: MonthKey;
    all?: boolean;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<DebtorsResult> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 25;
    const targetMonth = options.month ?? this.clock.currentMonthKey();

    const timelines = await this.timelines.build({}, targetMonth);

    const rows: DebtorRow[] = [];
    let truncated = false;

    outer: for (const timeline of timelines) {
      const entries = options.all
        ? timeline.entries
        : timeline.entries.filter((e) => e.monthKey === targetMonth);

      for (const entry of entries) {
        // Only genuine arrears: a fully paid month owes nothing, and a future
        // month is not yet due.
        if (entry.owed <= 0 || entry.status === 'upcoming') continue;
        if (rows.length >= MAX_EXPANDED_ROWS) {
          truncated = true;
          break outer;
        }
        rows.push({
          studentId: timeline.studentId,
          studentName: '',
          studentPhone: null,
          guardianPhone: null,
          courseId: timeline.courseId,
          courseName: timeline.courseName,
          monthKey: entry.monthKey,
          owed: entry.owed,
          amount: entry.amount,
          amountPaid: entry.amountPaid,
          status: entry.status,
          paymentId: entry.paymentId,
          dueDate: entry.dueDate,
        });
      }
    }

    // One query for the names, rather than a join per timeline.
    const studentIds = [...new Set(rows.map((r) => r.studentId))];
    const students = studentIds.length
      ? await this.students.find({ where: { id: In(studentIds) } })
      : [];
    const byId = new Map(students.map((s) => [s.id, s]));

    let enriched = rows.map((r) => {
      const s = byId.get(r.studentId);
      return {
        ...r,
        studentName: s ? `${s.firstName} ${s.lastName}` : 'Unknown',
        studentPhone: s?.phone ?? null,
        guardianPhone: s?.guardianPhone ?? null,
      };
    });

    const term = options.search?.trim().toLowerCase();
    if (term) {
      enriched = enriched.filter(
        (r) =>
          r.studentName.toLowerCase().includes(term) ||
          r.courseName.toLowerCase().includes(term) ||
          (r.studentPhone ?? '').includes(term),
      );
    }

    enriched.sort((a, b) => b.owed - a.owed || a.studentName.localeCompare(b.studentName));

    const total = enriched.length;
    const items = enriched.slice((page - 1) * pageSize, page * pageSize);

    return {
      summary: {
        students: new Set(enriched.map((r) => r.studentId)).size,
        entries: total,
        totalOwed: enriched.reduce((sum, r) => sum + r.owed, 0),
      },
      items,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      truncated,
    };
  }
}
