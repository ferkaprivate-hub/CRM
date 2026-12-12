import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import type { ActorType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { Course } from './course.entity';
import type { Teacher } from './teacher.entity';
import { User } from './user.entity';

/**
 * A course centre teacher account's Telegram account, where the attendance bot
 * sends the reminders (the owner's decisions of 2026-12-12), and the one-time
 * code that links it.
 *
 * One row per account: linking again replaces the Telegram account. The code
 * is stored hashed and lives 10 minutes; once used it is cleared. `chatId` is
 * the teacher's private chat with the bot (their Telegram user id), and
 * `telegramLanguage` the language their Telegram app was in when they linked,
 * used when the account has not chosen one in EduWay.
 */
@Entity('teacher_bot_links')
export class TeacherBotLink extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'varchar', length: 32, nullable: true })
  chatId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  telegramUsername: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  telegramName: string | null;

  @Column({ type: 'varchar', length: 2, nullable: true })
  telegramLanguage: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  linkedAt: Date | null;

  /**
   * The bots this Telegram account has started, by their Telegram ids: a bot
   * can write only to someone who started it. A function that moves to a bot
   * not in here waits until the person opens it.
   */
  @Column({ type: 'varchar', length: 20, array: true, default: () => "'{}'" })
  botIds: string[];

  @Column({ type: 'varchar', length: 64, nullable: true })
  codeHash: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  codeExpiresAt: Date | null;
}

export type AttendanceNoticeKind = 'lesson' | 'day' | 'evening' | 'close' | 'parents' | 'director';

/**
 * Something the attendance sweep has done, so it is done once: a reminder to a
 * teacher, a day's close, a parents' table, the director's skipped list. `key`
 * says which (`lesson:<session>:<date>`, `day:<teacher>:<date>`, …) and is
 * unique per organization.
 */
@Entity('attendance_notices')
export class AttendanceNotice extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 20 })
  kind: AttendanceNoticeKind;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar', length: 200 })
  key: string;
}

/**
 * One lesson as it stood at its day's 21:00 close: taken on time, or skipped.
 * A skipped lesson filled in afterwards keeps `onTime = false` and gets
 * `filledAt`, so the director's statistics still count it as skipped by its
 * teacher, "filled later". Written once, by the close; nothing but `filled*`
 * ever changes. The lesson's identity is `(sessionId, originalDate)`, with no
 * foreign key to the session, so deleting a schedule keeps its record.
 */
@Entity('attendance_checks')
export class AttendanceCheck extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'course_id' })
  course?: Course;

  @Column({ type: 'uuid' })
  sessionId: string;

  @Column({ type: 'date' })
  originalDate: string;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'time' })
  startTime: string;

  @Column({ type: 'time' })
  endTime: string;

  /** Who was to take it: the lesson's own teacher, a substitute included. */
  @Column({ type: 'uuid', nullable: true })
  teacherId: string | null;

  @ManyToOne('Teacher', { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'teacher_id' })
  teacher?: Teacher | null;

  /** Their name at the close, for when the teacher is later deleted. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  teacherName: string | null;

  @Column({ type: 'boolean' })
  onTime: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  filledAt: Date | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  filledByType: ActorType | null;

  @Column({ type: 'uuid', nullable: true })
  filledById: string | null;
}
