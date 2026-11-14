import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import type { Weekday } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Course } from './course.entity';
import type { CourseSchedule } from './course-schedule.entity';
import type { Room } from './room.entity';

/**
 * One weekly slot of a schedule: "Monday 15:00–16:30 in room 3".
 *
 * This replaces the free-text `courses.schedule`, which no program could read.
 * The room lives here rather than on the course because a group genuinely
 * moves — the same group can be in the lab on Monday and a classroom on
 * Thursday — and the camera has to follow the lesson, not the group.
 *
 * `room_id` is ON DELETE SET NULL: deleting a room must not delete the
 * timetable, it only leaves the slot without a place.
 */
@Entity('course_sessions')
export class CourseSession extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'course_id' })
  course: Course;

  @Column({ type: 'uuid' })
  scheduleId: string;

  @ManyToOne('CourseSchedule', (schedule: CourseSchedule) => schedule.sessions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'schedule_id' })
  schedule: CourseSchedule;

  /** ISO weekday: 1 = Monday … 7 = Sunday. */
  @Column({ type: 'smallint' })
  dayOfWeek: Weekday;

  /** `HH:MM:SS` from Postgres `time`; trimmed to `HH:MM` on the way out. */
  @Column({ type: 'time' })
  startTime: string;

  @Column({ type: 'time' })
  endTime: string;

  @Column({ type: 'uuid', nullable: true })
  roomId: string | null;

  @ManyToOne('Room', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'room_id' })
  room: Room | null;
}
