import { Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import type { BillingType, DateOnly } from '@edu/contracts';
import { billsDaily } from '@edu/finance';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, CourseAttendance, Enrollment, Payment, StudentDiscount } from '../../database/entities';
import { BillingTypeService } from './billing-type.service';

/** A group with the centre's billing type on it, which is what the engine reads. */
export type BilledCourse = Course & { billingType: BillingType };

export interface TimelineInputs {
  /** The centre's Oylik or Kunlik these timelines were worked out under. */
  billingType: BillingType;
  enrollments: Enrollment[];
  coursesById: Map<string, BilledCourse>;
  paymentsByPair: Map<string, Payment[]>;
  discountsByPair: Map<string, StudentDiscount[]>;
  /** Kunlik groups only: the dates of each pair's lessons marked "to'lanmaydi". */
  unchargedByPair: Map<string, DateOnly[]>;
}

/** Whose timelines: one student's, one group's, or those of a branch's own students. Nothing: everyone's. */
export interface TimelineFilter {
  studentId?: string;
  courseId?: string;
  /** The student's own branch, not the group's. */
  officeId?: string;
}

/** Key for the (student, course) pair that a timeline is built for. */
export const pairKey = (studentId: string, courseId: string): string => `${studentId}:${courseId}`;

const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

/**
 * Loads everything the billing engine needs, in a fixed number of queries.
 *
 * A handful of queries regardless of how many enrolments are involved. The
 * obvious alternative — fetch payments and discounts per enrolment — is what
 * turns the debtors page into hundreds of round-trips on a real dataset, and
 * it degrades silently because it is correct, just slow.
 *
 * Enrolments are the active ones, plus — in a group billed by lessons, or
 * whatever the group when he left it by a move (work item #23) — a student who
 * has left and is not back: they still owe for the lessons up to the day they
 * left. A monthly group's ordinary leavers are not billed, as before.
 *
 * Oylik or Kunlik is the centre's (`BillingTypeService`), put on every group
 * here; `billingType` overrides it, which is how a switch is previewed before
 * it is saved.
 */
@Injectable()
export class TimelineInputLoader {
  private readonly enrollments;
  private readonly courses;
  private readonly payments;
  private readonly studentDiscounts;
  private readonly marks;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly billing: BillingTypeService,
  ) {
    this.enrollments = repos.forEntity(Enrollment);
    this.courses = repos.forEntity(Course);
    this.payments = repos.forEntity(Payment);
    this.studentDiscounts = repos.forEntity(StudentDiscount);
    this.marks = repos.forEntity(CourseAttendance);
  }

  async load(
    filter: TimelineFilter = {},
    options: { billingType?: BillingType } = {},
  ): Promise<TimelineInputs> {
    const billingType = options.billingType ?? (await this.billing.current());
    const where: Record<string, unknown> = {};
    if (filter.studentId) where.studentId = filter.studentId;
    if (filter.courseId) where.courseId = filter.courseId;
    if (filter.officeId) where.student = { officeId: filter.officeId };

    const [active, departed] = await Promise.all([
      this.enrollments.find({ where: { ...where, status: 'active' } }),
      this.enrollments.find({ where: { ...where, status: Not('active'), endedOn: Not(IsNull()) } }),
    ]);

    const candidateCourseIds = [...new Set([...active, ...departed].map((e) => e.courseId))];
    const courses = candidateCourseIds.length
      ? await this.courses.find({ where: { id: In(candidateCourseIds) } })
      : [];
    const coursesById = new Map<string, BilledCourse>(courses.map((c) => [c.id, Object.assign(c, { billingType })]));

    // One enrolment per pair: an active one wins, else the latest departure,
    // when it is from a Kunlik group or by a move (an Oylik group's ordinary
    // leaver is not billed, even if an earlier spell there ended in a move).
    const activePairs = new Set(active.map((e) => pairKey(e.studentId, e.courseId)));
    const latestDeparture = new Map<string, Enrollment>();
    for (const e of departed) {
      const key = pairKey(e.studentId, e.courseId);
      if (activePairs.has(key)) continue;
      const seen = latestDeparture.get(key);
      if (!seen || (e.endedOn ?? '') > (seen.endedOn ?? '')) latestDeparture.set(key, e);
    }
    const billedDepartures = [...latestDeparture.values()].filter((e) => {
      const course = coursesById.get(e.courseId);
      return course !== undefined && (billsDaily(course) || e.endedByMove);
    });
    const enrollments = [...active, ...billedDepartures];

    const empty: TimelineInputs = {
      billingType,
      enrollments: [],
      coursesById: new Map(),
      paymentsByPair: new Map(),
      discountsByPair: new Map(),
      unchargedByPair: new Map(),
    };
    if (enrollments.length === 0) return empty;

    const studentIds = [...new Set(enrollments.map((e) => e.studentId))];
    const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
    // A moved student's split month counts his "to'lanmaydi" lessons in any group.
    const movedIds = enrollments.filter((e) => e.startedByMove || e.endedByMove).map((e) => e.courseId);
    const markedIds = [
      ...new Set([
        ...courseIds.filter((id) => {
          const course = coursesById.get(id);
          return course !== undefined && billsDaily(course);
        }),
        ...movedIds,
      ]),
    ];

    const [payments, discounts, uncharged] = await Promise.all([
      this.payments.find({ where: { studentId: In(studentIds), courseId: In(courseIds) } }),
      this.studentDiscounts.find({
        where: { studentId: In(studentIds), courseId: In(courseIds) },
        relations: { discount: true },
      }),
      this.unchargedMarks(studentIds, markedIds),
    ]);

    const paymentsByPair = new Map<string, Payment[]>();
    for (const p of payments) push(paymentsByPair, pairKey(p.studentId, p.courseId), p);

    const discountsByPair = new Map<string, StudentDiscount[]>();
    for (const d of discounts) push(discountsByPair, pairKey(d.studentId, d.courseId), d);

    const unchargedByPair = new Map<string, DateOnly[]>();
    for (const m of uncharged) push(unchargedByPair, pairKey(m.studentId, m.courseId), m.date);

    return { billingType, enrollments, coursesById, paymentsByPair, discountsByPair, unchargedByPair };
  }

  /** The dates of these students' lessons in these groups marked "to'lanmaydi", one row per lesson. */
  unchargedMarks(studentIds: string[], courseIds: string[]): Promise<{ studentId: string; courseId: string; date: DateOnly }[]> {
    if (studentIds.length === 0 || courseIds.length === 0) return Promise.resolve([]);
    return this.marks
      .createQueryBuilder('m')
      .innerJoin('m.lesson', 'l')
      .select('m.student_id', 'studentId')
      .addSelect('l.course_id', 'courseId')
      .addSelect(`to_char(l.date, 'YYYY-MM-DD')`, 'date')
      .andWhere('m.charged = false')
      .andWhere('l.course_id IN (:...courseIds)', { courseIds })
      .andWhere('m.student_id IN (:...studentIds)', { studentIds })
      .getRawMany<{ studentId: string; courseId: string; date: DateOnly }>();
  }
}
