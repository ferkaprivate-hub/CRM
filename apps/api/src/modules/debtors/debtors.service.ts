import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type {
  DebtorRowDto,
  DebtorStudentDto,
  DebtorWarningsDto,
  DebtorsMode,
  DebtorsResponseDto,
  MonthEntry,
  MonthKey,
} from '@edu/contracts';
import { isLate } from '@edu/finance';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, Student } from '../../database/entities';
import { lateMonths } from '../finance/late-months';
import { type EnrollmentTimeline, PaymentTimelineService } from '../finance/payment-timeline.service';

/** Hard ceiling on expanded rows, so one request cannot blow up the heap. */
const MAX_EXPANDED_ROWS = 5000;

@Injectable()
export class DebtorsService {
  private readonly students;

  private readonly courses;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly timelines: PaymentTimelineService,
    private readonly clock: ClockService,
    private readonly tenant: TenantContext,
  ) {
    this.students = repos.forEntity(Student);
    this.courses = repos.forEntity(Course);
  }

  /**
   * Who a course centre warns: every student with a month still owed after
   * its due date, grouped by the group the money is for, with that group's
   * Telegram chat. A school gets nothing — it has no due-on-the-5th rule.
   */
  async warnings(): Promise<DebtorWarningsDto> {
    const today = this.clock.today();
    if (this.tenant.orgType !== 'course_center') return { today, groups: [] };

    const timelines = await this.timelines.build({});
    type Group = DebtorWarningsDto['groups'][number];
    const groups = new Map<string, Group>();
    for (const timeline of timelines) {
      const months = lateMonths(timeline.entries, today);
      if (months.length === 0) continue;
      let group = groups.get(timeline.courseId);
      if (!group) {
        group = { courseId: timeline.courseId, courseName: timeline.courseName, telegramChatId: null, owed: 0, students: [] };
        groups.set(timeline.courseId, group);
      }
      const owed = months.reduce((sum, m) => sum + m.owed, 0);
      group.owed += owed;
      group.students.push({ studentId: timeline.studentId, studentName: '', studentPhone: null, guardianPhone: null, owed, months });
    }
    if (groups.size === 0) return { today, groups: [] };

    const studentIds = [...new Set([...groups.values()].flatMap((g) => g.students.map((s) => s.studentId)))];
    const [students, courses] = await Promise.all([
      this.students.find({ where: { id: In(studentIds) } }),
      this.courses.find({ where: { id: In([...groups.keys()]) } }),
    ]);
    const studentById = new Map(students.map((s) => [s.id, s]));
    for (const course of courses) {
      const group = groups.get(course.id);
      if (group) group.telegramChatId = course.telegramChatId;
    }
    for (const group of groups.values()) {
      for (const s of group.students) {
        const row = studentById.get(s.studentId);
        s.studentName = row ? `${row.firstName} ${row.lastName}` : 'Unknown';
        s.studentPhone = row?.phone ?? null;
        s.guardianPhone = row?.guardianPhone ?? null;
      }
      group.students.sort((a, b) => b.owed - a.owed || a.studentName.localeCompare(b.studentName));
    }
    return {
      today,
      groups: [...groups.values()].sort((a, b) => a.courseName.localeCompare(b.courseName)),
    };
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
    /** The students of one branch only (the dashboard's branch filter). */
    officeId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
    /** Already built for this filter, up to the month asked for: the dashboard needs them more than once. */
    timelines?: EnrollmentTimeline[];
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

    // A month is owed only once its due date has passed. At a course centre
    // that is the 5th — "they pay, then study", so days 1–5 are for paying and
    // nobody is a debtor for the month yet — or, for a student who started
    // after the 5th, their 3rd lesson (the owner's decisions of 2026-11-27,
    // superseding "from the 1st"); in both views, so earlier months still owed
    // show on days 1–5 while the new one does not. A school's Jami counts the
    // same way; its Oylik still shows the month before it is due.
    const centre = this.tenant.orgType === 'course_center';
    const due = (e: MonthEntry) => isLate(e, today);
    const counts = !total
      ? centre
        ? (e: MonthEntry) => e.monthKey === targetMonth && due(e)
        : (e: MonthEntry) => e.monthKey === targetMonth
      : due;

    const timelines =
      options.timelines ??
      (await this.timelines.build({ courseId: options.courseId, officeId: options.officeId }, targetMonth));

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
