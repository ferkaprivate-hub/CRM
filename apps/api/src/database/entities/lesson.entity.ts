import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import type { Weekday } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import type { LessonType } from './lesson-type.entity';
import type { SchoolClass } from './school-class.entity';
import type { Subject } from './subject.entity';
import type { Teacher } from './teacher.entity';
import type { TimeSlot } from './time-slot.entity';

/**
 * One cell of a weekly timetable. Unique indexes make both conflicts
 * impossible: one lesson per class per slot, one lesson per teacher per slot.
 */
@Entity('schedule_lessons')
export class Lesson extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid' })
  classId: string;

  @ManyToOne('SchoolClass', { onDelete: 'CASCADE' })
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

  @Column({ type: 'uuid' })
  timeSlotId: string;

  @ManyToOne('TimeSlot', { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'time_slot_id' })
  timeSlot: TimeSlot;

  @Column({ type: 'uuid', nullable: true })
  lessonTypeId: string | null;

  @ManyToOne('LessonType', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'lesson_type_id' })
  lessonType: LessonType | null;

  @Column({ type: 'smallint' })
  dayOfWeek: Weekday;

  @Column({ type: 'varchar', length: 50, nullable: true })
  room: string | null;
}
