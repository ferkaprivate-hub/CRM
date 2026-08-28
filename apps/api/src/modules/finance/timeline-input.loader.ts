import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, Enrollment, Payment, StudentDiscount } from '../../database/entities';

export interface TimelineInputs {
  enrollments: Enrollment[];
  coursesById: Map<string, Course>;
  paymentsByPair: Map<string, Payment[]>;
  discountsByPair: Map<string, StudentDiscount[]>;
}

/** Key for the (student, course) pair that a timeline is built for. */
export const pairKey = (studentId: string, courseId: string): string => `${studentId}:${courseId}`;

/**
 * Loads everything the billing engine needs, in a fixed number of queries.
 *
 * Four queries regardless of how many enrolments are involved. The obvious
 * alternative — fetch payments and discounts per enrolment — is what turns the
 * debtors page into hundreds of round-trips on a real dataset, and it degrades
 * silently because it is correct, just slow.
 */
@Injectable()
export class TimelineInputLoader {
  private readonly enrollments;
  private readonly courses;
  private readonly payments;
  private readonly studentDiscounts;

  constructor(repos: TenantRepositoryFactory) {
    this.enrollments = repos.forEntity(Enrollment);
    this.courses = repos.forEntity(Course);
    this.payments = repos.forEntity(Payment);
    this.studentDiscounts = repos.forEntity(StudentDiscount);
  }

  async load(filter: { studentId?: string; courseId?: string } = {}): Promise<TimelineInputs> {
    const where: Record<string, unknown> = { status: 'active' };
    if (filter.studentId) where.studentId = filter.studentId;
    if (filter.courseId) where.courseId = filter.courseId;

    const enrollments = await this.enrollments.find({ where });
    if (enrollments.length === 0) {
      return {
        enrollments: [],
        coursesById: new Map(),
        paymentsByPair: new Map(),
        discountsByPair: new Map(),
      };
    }

    const studentIds = [...new Set(enrollments.map((e) => e.studentId))];
    const courseIds = [...new Set(enrollments.map((e) => e.courseId))];

    const [courses, payments, discounts] = await Promise.all([
      this.courses.find({ where: { id: In(courseIds) } }),
      this.payments.find({ where: { studentId: In(studentIds), courseId: In(courseIds) } }),
      this.studentDiscounts.find({
        where: { studentId: In(studentIds), courseId: In(courseIds) },
        relations: { discount: true },
      }),
    ]);

    const coursesById = new Map(courses.map((c) => [c.id, c]));

    const paymentsByPair = new Map<string, Payment[]>();
    for (const p of payments) {
      const key = pairKey(p.studentId, p.courseId);
      const list = paymentsByPair.get(key);
      if (list) list.push(p);
      else paymentsByPair.set(key, [p]);
    }

    const discountsByPair = new Map<string, StudentDiscount[]>();
    for (const d of discounts) {
      const key = pairKey(d.studentId, d.courseId);
      const list = discountsByPair.get(key);
      if (list) list.push(d);
      else discountsByPair.set(key, [d]);
    }

    return { enrollments, coursesById, paymentsByPair, discountsByPair };
  }
}
