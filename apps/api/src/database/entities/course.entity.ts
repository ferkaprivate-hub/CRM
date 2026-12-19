import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { Language } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { NumericTransformer } from '../transformers';
import type { CourseSession } from './course-session.entity';
import { Office } from './office.entity';
import { Teacher } from './teacher.entity';

/**
 * A course — labelled "Group" throughout the UI.
 *
 * The old table also stored a denormalized `teacher_name` alongside
 * `teacher_id`; renaming a teacher left it stale. It is gone: the name is
 * derived from the relation when the DTO is built.
 */
@Entity('courses')
export class Course extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  level: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  subject: string | null;

  @Column({ type: 'uuid', nullable: true })
  teacherId: string | null;

  @ManyToOne(() => Teacher, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'teacher_id' })
  teacher: Teacher | null;

  /**
   * The old free-text schedule. `sessions` replaced it; this now holds only
   * the lines the conversion could not read, as a note for a person to fix.
   */
  @Column({ type: 'text', nullable: true })
  schedule: string | null;

  @OneToMany('CourseSession', (session: CourseSession) => session.course)
  sessions: CourseSession[];

  @Column({ type: 'integer', nullable: true })
  capacity: number | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: NumericTransformer,
  })
  monthlyFee: number;

  /**
   * A course centre group's lesson days, ISO weekdays (1 = Monday), chosen on
   * the group form and used only for money: when the centre bills Kunlik
   * (`Settings.billingType`) they say how many lessons a month has. The
   * group's schedules are a separate thing and may differ (the owner's
   * decision). Required on a new group; a group made before they were asked
   * for has none and bills the whole month until someone picks them.
   */
  @Column({ type: 'smallint', array: true, default: () => `'{}'::smallint[]` })
  billingWeekdays: number[];

  /**
   * The group's Telegram chat, where the debtors bot posts who owes past the
   * due date every morning (`DebtorsTelegramSweep`). A course centre's only.
   */
  @Column({ type: 'varchar', length: 50, nullable: true })
  telegramChatId: string | null;

  /**
   * The day this group's debtor list was last handled: sent, or nothing to
   * send. Cleared when the chat changes, so a newly linked group gets today's.
   */
  @Column({ type: 'date', nullable: true })
  telegramDebtorsSentOn: string | null;

  /**
   * The parents' Telegram chat, separate from `telegramChatId`: at 21:00 the
   * centre bot posts the day's attendance table there, once every lesson of the
   * day is taken (`AttendanceSweep`). A course centre's only.
   */
  @Column({ type: 'varchar', length: 50, nullable: true })
  parentsChatId: string | null;

  /** The language of that table: `uz` (the default), `ru` or `en`. */
  @Column({ type: 'varchar', length: 2, default: 'uz' })
  reportLanguage: Language;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  /**
   * Never typed. A school's group ends with its classes' school year
   * (`SchoolGroupDatesService`), a centre's with its last schedule
   * (`CentreGroupDatesService`); stored because billing reads it everywhere.
   */
  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  /**
   * No longer read: a group's state comes from its dates (`groupPhase`), and
   * the API ignores this on the form. Kept true so the column says the same.
   */
  @Index()
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'uuid', nullable: true })
  officeId: string | null;

  @ManyToOne(() => Office, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'office_id' })
  office: Office | null;
}
