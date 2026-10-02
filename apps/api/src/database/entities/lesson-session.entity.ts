import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import type { ActorType, LessonSessionStatus, Weekday } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { GradingPeriod } from './grading-period.entity';
import type { Lesson } from './lesson.entity';
import type { LessonType } from './lesson-type.entity';
import type { SchoolClass } from './school-class.entity';
import type { Subject } from './subject.entity';
import type { Teacher } from './teacher.entity';
import type { TimeSlot } from './time-slot.entity';
/**
 * One lesson on one date: what attendance and grades both hang from.
 *
 * A row appears the first time somebody opens the lesson — the timetable
 * already says which dates exist, so materialising every one of them in
 * advance would only create thousands of empty rows that a timetable change
 * then orphans.
 *
 * Class, subject, teacher and slot are copied in rather than read through
 * `lesson_id`, because the timetable is a plan that changes: moving Tuesday's
 * physics to Wednesday must not rewrite what happened in March. That is also
 * why `lesson_id` is ON DELETE SET NULL — removing a timetable cell keeps
 * every lesson already taught from it.
 *
 * `attendance_completed_at` and `grades_completed_at` are deliberately
 * separate: the register is finished during the lesson, the marks can follow
 * days later, and neither waits for the other.
 */
@Entity('lesson_sessions')
export class LessonSession extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid', nullable: true })
  lessonId: string | null;

  @ManyToOne('Lesson', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'lesson_id' })
  lesson: Lesson | null;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'smallint' })
  dayOfWeek: Weekday;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid', nullable: true })
  gradingPeriodId: string | null;

  @ManyToOne('GradingPeriod', { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'grading_period_id' })
  gradingPeriod: GradingPeriod | null;

  @Column({ type: 'uuid' })
  classId: string;

  @ManyToOne('SchoolClass', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'class_id' })
  schoolClass: SchoolClass;

  @Column({ type: 'uuid' })
  subjectId: string;

  @ManyToOne('Subject', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'subject_id' })
  subject: Subject;

  @Column({ type: 'uuid', nullable: true })
  teacherId: string | null;

  @ManyToOne('Teacher', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher | null;

  @Column({ type: 'uuid', nullable: true })
  timeSlotId: string | null;

  @ManyToOne('TimeSlot', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'time_slot_id' })
  timeSlot: TimeSlot | null;

  @Column({ type: 'uuid', nullable: true })
  lessonTypeId: string | null;

  @ManyToOne('LessonType', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'lesson_type_id' })
  lessonType: LessonType | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  room: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  topic: string | null;

  @Column({ type: 'text', nullable: true })
  homework: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', length: 20, default: 'held' })
  status: LessonSessionStatus;

  @Column({ type: 'timestamptz', nullable: true })
  attendanceCompletedAt: Date | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  attendanceCompletedByType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  attendanceCompletedById: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  gradesCompletedAt: Date | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  gradesCompletedByType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  gradesCompletedById: string | null;
}
