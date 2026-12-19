import type { TenantRepository } from '../../common/tenant/tenant.repository';
import type { Enrollment } from '../../database/entities';

/**
 * One student in one group at a time, until the transaction ends.
 *
 * "Is he already in this group?" is a question about a row that does not exist
 * yet, so there is nothing to lock FOR UPDATE: two requests at the same moment
 * both read "no" and both enrolled him, and he was billed twice. Everything
 * that makes an enrolment active takes this lock first and asks afterwards:
 * adding him, bringing an old enrolment back, and moving him here.
 *
 * Order, so that nothing waits in a circle: the schedule clash lock (a move),
 * his enrolment FOR UPDATE, this lock, then payment rows and payment stops.
 */
export async function lockEnrolment(
  enrollments: TenantRepository<Enrollment>,
  studentId: string,
  courseId: string,
): Promise<void> {
  const key = `enrollment:${studentId}:${courseId}`;
  await enrollments.unsafeRepository.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [key]);
}
