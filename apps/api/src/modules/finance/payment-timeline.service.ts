import { Injectable } from '@nestjs/common';
import {
  buildPaymentTimeline,
  summarizeTimeline,
  type TimelineStudentDiscount,
} from '@edu/finance';
import type { MonthEntry, MonthKey, TimelineSummary } from '@edu/contracts';
import { ClockService } from '../../common/services/clock.service';
import type { Course, Enrollment, Payment, StudentDiscount } from '../../database/entities';
import { pairKey, TimelineInputLoader, type TimelineInputs } from './timeline-input.loader';

export interface EnrollmentTimeline {
  enrollmentId: string;
  studentId: string;
  courseId: string;
  courseName: string;
  entries: MonthEntry[];
  summary: TimelineSummary;
}

/**
 * Runs the pure engine against database rows.
 *
 * All the impurity — the clock, the queries — lives here, so `@edu/finance`
 * stays a set of functions that can be run over a fixture and diffed against
 * the old browser implementation.
 */
@Injectable()
export class PaymentTimelineService {
  constructor(
    private readonly loader: TimelineInputLoader,
    private readonly clock: ClockService,
  ) {}

  /** Discounts carry a relation; the engine wants a flat structural shape. */
  private toEngineDiscounts(rows: StudentDiscount[] | undefined): TimelineStudentDiscount[] {
    return (rows ?? []).map((sd) => ({
      studentId: sd.studentId,
      courseId: sd.courseId,
      applyTo: sd.applyTo,
      targetMonth: sd.targetMonth,
      discount: sd.discount
        ? { name: sd.discount.name, type: sd.discount.type, value: sd.discount.value }
        : null,
    }));
  }

  buildOne(
    enrollment: Enrollment,
    course: Course | undefined,
    payments: Payment[],
    discounts: StudentDiscount[],
    currentMonthKey: MonthKey,
  ): MonthEntry[] {
    return buildPaymentTimeline(
      enrollment,
      course,
      payments,
      currentMonthKey,
      this.toEngineDiscounts(discounts),
    );
  }

  private expand(inputs: TimelineInputs, currentMonthKey: MonthKey): EnrollmentTimeline[] {
    return inputs.enrollments.map((enrollment) => {
      const key = pairKey(enrollment.studentId, enrollment.courseId);
      const course = inputs.coursesById.get(enrollment.courseId);
      const entries = this.buildOne(
        enrollment,
        course,
        inputs.paymentsByPair.get(key) ?? [],
        inputs.discountsByPair.get(key) ?? [],
        currentMonthKey,
      );
      return {
        enrollmentId: enrollment.id,
        studentId: enrollment.studentId,
        courseId: enrollment.courseId,
        courseName: course?.name ?? 'Unknown group',
        entries,
        summary: summarizeTimeline(entries),
      };
    });
  }

  /** Timelines for every active enrolment matching the filter. */
  async build(
    filter: { studentId?: string; courseId?: string } = {},
    monthKey?: MonthKey,
  ): Promise<EnrollmentTimeline[]> {
    const inputs = await this.loader.load(filter);
    return this.expand(inputs, monthKey ?? this.clock.currentMonthKey());
  }

  /**
   * What a single month should be billed at, whether or not a payments row
   * exists yet. This is what lets the server materialise a virtual month with
   * the right discounted figure instead of the client guessing.
   */
  async resolveMonth(
    studentId: string,
    courseId: string,
    monthKey: MonthKey,
  ): Promise<MonthEntry | null> {
    const timelines = await this.build({ studentId, courseId }, monthKey);
    for (const t of timelines) {
      const hit = t.entries.find((e) => e.monthKey === monthKey);
      if (hit) return hit;
    }
    return null;
  }
}
