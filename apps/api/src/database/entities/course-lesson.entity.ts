import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { ActorType, AttendanceStatus } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Course } from './course.entity';
import type { CourseLessonType } from './course-lesson-type.entity';
import { CourseSchedule } from './course-schedule.entity';
import { CourseSession } from './course-session.entity';
import type { Room } from './room.entity';
import { Student } from './student.entity';
import type { Teacher } from './teacher.entity';

/**
 * One lesson of a group on one date, written only once something has happened
 * to it: attendance was saved, or it was moved.
 *
 * The schedule already says which dates exist, so generating a row for each
 * would only leave thousands of empty ones for the next change to orphan, and
 * "a row exists" would then mean nothing.
 *
 * `(session_id, original_date)` is the lesson's identity: which weekly slot, on
 * the date the plan put it. It stays the same through a move. Date, time, room
 * and teacher are copied here rather than read through the slot, so changing a
 * schedule later cannot rewrite a lesson that already happened.
 */
@Entity('course_lessons')
export class CourseLesson extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'course_id' })
  course: Course;

  @Column({ type: 'uuid' })
  scheduleId: string;

  @ManyToOne(() => CourseSchedule, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'schedule_id' })
  schedule: CourseSchedule;

  @Column({ type: 'uuid' })
  sessionId: string;

  @ManyToOne(() => CourseSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'session_id' })
  session: CourseSession;

  @Column({ type: 'date' })
  originalDate: string;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'time' })
  startTime: string;

  @Column({ type: 'time' })
  endTime: string;

  @Column({ type: 'uuid', nullable: true })
  roomId: string | null;

  @ManyToOne('Room', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'room_id' })
  room: Room | null;

  @Column({ type: 'uuid', nullable: true })
  teacherId: string | null;

  @ManyToOne('Teacher', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher | null;

  /** The type chosen with its attendance. Null is the centre's default, Dars. */
  @Column({ type: 'uuid', nullable: true })
  lessonTypeId: string | null;

  @ManyToOne('CourseLessonType', { onDelete: 'NO ACTION', nullable: true })
  @JoinColumn({ name: 'lesson_type_id' })
  lessonType: CourseLessonType | null;

  /** Set when this lesson differs from what the plan said. */
  @Column({ type: 'timestamptz', nullable: true })
  movedAt: Date | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  moveReason: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  movedByType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  movedById: string | null;

  /** Set once attendance is saved. A lesson with this set can no longer be moved. */
  @Column({ type: 'timestamptz', nullable: true })
  attendanceCompletedAt: Date | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  attendanceCompletedByType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  attendanceCompletedById: string | null;

  @OneToMany('CourseAttendance', (mark: CourseAttendance) => mark.lesson)
  marks: CourseAttendance[];
}

/** One student's mark on one lesson. The vocabulary is the school journal's. */
@Entity('course_attendance')
export class CourseAttendance extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  lessonId: string;

  @ManyToOne(() => CourseLesson, (lesson) => lesson.marks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lesson_id' })
  lesson: CourseLesson;

  @Column({ type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ type: 'varchar', length: 20 })
  status: AttendanceStatus;

  @Column({ type: 'varchar', length: 300, nullable: true })
  reason: string | null;

  /**
   * A missed lesson in a Kunlik group: `true` "to'lanadi" (still billed),
   * `false` "to'lanmaydi" (its price comes off the month). Null for a student
   * who came. Kelmadi defaults to true and Sababli to false; staff may switch
   * it, teacher accounts get the default.
   */
  @Column({ type: 'boolean', nullable: true })
  charged: boolean | null;

  @Column({ type: 'varchar', length: 10 })
  recordedByType: ActorType;

  @Column({ type: 'uuid' })
  recordedById: string;
}
