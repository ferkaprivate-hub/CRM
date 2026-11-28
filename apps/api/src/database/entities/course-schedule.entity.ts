import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Course } from './course.entity';
import type { CourseSession } from './course-session.entity';
import type { Teacher } from './teacher.entity';

/**
 * A teacher, a date range and weekly slots: one stretch of a group's teaching.
 *
 * A group may run several at once — Mon/Wed/Fri with one teacher and Saturday
 * with another — and the lessons are worked out from them rather than stored.
 *
 * Whether it is upcoming, running or ended is never stored: it is a question
 * about today, and a stored answer would be wrong by the morning. Changing a
 * running schedule ends this row the day before the change and starts a new
 * one, so everything already taught keeps pointing at what was true then.
 *
 * `end_date` null means "until the group ends".
 */
@Entity('course_schedules')
export class CourseSchedule extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'course_id' })
  course: Course;

  @Column({ type: 'uuid', nullable: true })
  teacherId: string | null;

  @ManyToOne('Teacher', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher | null;

  @Column({ type: 'date' })
  startDate: string;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  /** Stable through a change, so a schedule keeps its colour on the calendar. */
  @Column({ type: 'smallint', default: 0 })
  color: number;

  @OneToMany('CourseSession', (session: CourseSession) => session.schedule)
  sessions: CourseSession[];
}
