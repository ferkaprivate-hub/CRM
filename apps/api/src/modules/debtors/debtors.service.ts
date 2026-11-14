import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type {
  DebtorRowDto,
  DebtorStudentDto,
  DebtorsMode,
  DebtorsResponseDto,
  MonthEntry,
  MonthKey,
} from '@edu/contracts';
import { lastDayOfMonth } from '@edu/core';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Student } from '../../database/entities';
import { PaymentTimelineService } from '../finance/payment-timeline.service';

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
   * Who owes what, one student at a time.
   *
   * Unpaid months mostly do not exist as rows — they are computed — so this
   * cannot be a plain paginated SQL query. The mitigation is scope, not
   * cleverness: `month` expands one billing month, `total` walks the whole
   * history and is capped, reporting `truncated` rather than silently
   * returning a short list.
   *
   * Pages are students, not months, so one person's months never split across
   * two pages and the total on their line is the whole of it.
   */
  async find(options: {
    mode?: DebtorsMode;
    month?: MonthKey;
    courseId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<DebtorsResponseDto> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 25;
    const total = options.mode === 'total';
    const today = this.clock.today();
    // Oylik bills the chosen month as if it were now, so a month ahead shows
    // what will be owed then. Jami looks back from the real today.
    const targetMonth = total
      ? this.clock.currentMonthKey()
      : (options.month ?? this.clock.currentMonthKey());

    const counts = total
      ? (e: MonthEntry) => (e.dueDate ?? lastDayOfMonth(e.monthKey)) < today
      : (e: MonthEntry) => e.monthKey === targetMonth;

    const timelines = await this.timelines.build(
      options.courseId ? { courseId: options.courseId } : {},
      targetMonth,
    );

    const rows: DebtorRowDto[] = [];
    let truncated = false;

    outer: for (const timeline of timelines) {
      for (const entry of timeline.entries) {
        // Only genuine arrears: a fully paid month owes nothing, and a future
        // month is not yet due.
        if (entry.owed <= 0 || entry.status === 'upcoming' || !counts(entry)) continue;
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
          (r.studentPhone ?? '').includes(term) ||
          (r.guardianPhone ?? '').includes(term),
      );
    }

    const byStudent = new Map<string, DebtorStudentDto>();
    for (const r of enriched) {
      let s = byStudent.get(r.studentId);
      if (!s) {
        s = {
          studentId: r.studentId,
          studentName: r.studentName,
          studentPhone: r.studentPhone,
          guardianPhone: r.guardianPhone,
          owed: 0,
          rows: [],
        };
        byStudent.set(r.studentId, s);
      }
      s.owed += r.owed;
      s.rows.push(r);
    }
    const list = [...byStudent.values()];
    for (const s of list) {
      s.rows.sort((a, b) => a.monthKey.localeCompare(b.monthKey) || a.courseName.localeCompare(b.courseName));
    }
    list.sort((a, b) => b.owed - a.owed || a.studentName.localeCompare(b.studentName));

    return {
      summary: {
        students: list.length,
        entries: enriched.length,
        totalOwed: enriched.reduce((sum, r) => sum + r.owed, 0),
      },
      items: list.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      total: list.length,
      totalPages: Math.max(1, Math.ceil(list.length / pageSize)),
      truncated,
    };
  }
}
