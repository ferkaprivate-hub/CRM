import { Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import type { DateOnly } from '@edu/contracts';
import { billsDaily } from '@edu/finance';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, CourseAttendance, Enrollment, Payment, StudentDiscount } from '../../database/entities';

export interface TimelineInputs {
  enrollments: Enrollment[];
  coursesById: Map<string, Course>;
  paymentsByPair: Map<string, Payment[]>;
  discountsByPair: Map<string, StudentDiscount[]>;
  /** Kunlik groups only: the dates of each pair's lessons marked "to'lanmaydi". */
  unchargedByPair: Map<string, DateOnly[]>;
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
 * Enrolments are the active ones, plus — in a Kunlik group only — a student
 * who has left and is not back: they still owe for the lessons up to the day
 * they left. A monthly group's leavers are not billed, as before.
 */
@Injectable()
export class TimelineInputLoader {
  private readonly enrollments;
  private readonly courses;
  private readonly payments;
  private readonly studentDiscounts;
  private readonly marks;

  constructor(repos: TenantRepositoryFactory) {
    this.enrollments = repos.forEntity(Enrollment);
    this.courses = repos.forEntity(Course);
    this.payments = repos.forEntity(Payment);
    this.studentDiscounts = repos.forEntity(StudentDiscount);
    this.marks = repos.forEntity(CourseAttendance);
  }

  async load(filter: { studentId?: string; courseId?: string } = {}): Promise<TimelineInputs> {
    const where: Record<string, unknown> = {};
    if (filter.studentId) where.studentId = filter.studentId;
    if (filter.courseId) where.courseId = filter.courseId;

    const [active, departed] = await Promise.all([
      this.enrollments.find({ where: { ...where, status: 'active' } }),
      this.enrollments.find({ where: { ...where, status: Not('active'), endedOn: Not(IsNull()) } }),
    ]);

    const candidateCourseIds = [...new Set([...active, ...departed].map((e) => e.courseId))];
    const courses = candidateCourseIds.length
      ? await this.courses.find({ where: { id: In(candidateCourseIds) } })
      : [];
    const coursesById = new Map(courses.map((c) => [c.id, c]));

    // One enrolment per pair: an active one wins, else the latest departure from a Kunlik group.
    const activePairs = new Set(active.map((e) => pairKey(e.studentId, e.courseId)));
    const latestDeparture = new Map<string, Enrollment>();
    for (const e of departed) {
      const course = coursesById.get(e.courseId);
      if (!course || !billsDaily(course)) continue;
      const key = pairKey(e.studentId, e.courseId);
      if (activePairs.has(key)) continue;
      const seen = latestDeparture.get(key);
      if (!seen || (e.endedOn ?? '') > (seen.endedOn ?? '')) latestDeparture.set(key, e);
    }
    const enrollments = [...active, ...latestDeparture.values()];

    const empty: TimelineInputs = {
      enrollments: [],
      coursesById: new Map(),
      paymentsByPair: new Map(),
      discountsByPair: new Map(),
      unchargedByPair: new Map(),
    };
    if (enrollments.length === 0) return empty;

    const studentIds = [...new Set(enrollments.map((e) => e.studentId))];
    const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
    const dailyIds = courseIds.filter((id) => {
      const course = coursesById.get(id);
      return course !== undefined && billsDaily(course);
    });

    const [payments, discounts, uncharged] = await Promise.all([
      this.payments.find({ where: { studentId: In(studentIds), courseId: In(courseIds) } }),
      this.studentDiscounts.find({
        where: { studentId: In(studentIds), courseId: In(courseIds) },
        relations: { discount: true },
      }),
      dailyIds.length
        ? this.marks
            .createQueryBuilder('m')
            .innerJoin('m.lesson', 'l')
            .select('m.student_id', 'studentId')
            .addSelect('l.course_id', 'courseId')
            .addSelect(`to_char(l.date, 'YYYY-MM-DD')`, 'date')
            .andWhere('m.charged = false')
            .andWhere('l.course_id IN (:...dailyIds)', { dailyIds })
            .andWhere('m.student_id IN (:...studentIds)', { studentIds })
            .getRawMany<{ studentId: string; courseId: string; date: string }>()
        : [],
    ]);

    const paymentsByPair = new Map<string, Payment[]>();
    for (const p of payments) push(paymentsByPair, pairKey(p.studentId, p.courseId), p);

    const discountsByPair = new Map<string, StudentDiscount[]>();
    for (const d of discounts) push(discountsByPair, pairKey(d.studentId, d.courseId), d);

    const unchargedByPair = new Map<string, DateOnly[]>();
    for (const m of uncharged) push(unchargedByPair, pairKey(m.studentId, m.courseId), m.date);

    return { enrollments, coursesById, paymentsByPair, discountsByPair, unchargedByPair };
  }
}
