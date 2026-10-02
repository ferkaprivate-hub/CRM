import { Column, Entity } from 'typeorm';
import type { BuiltinLessonType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';

/**
 * A kind of lesson — a plain lesson, a control work, a laboratory — chosen in
 * the curriculum and inherited by the timetable, every dated lesson and every
 * mark given in one.
 *
 * The list belongs to the school: six are created with it so nobody starts
 * from nothing, and those carry a `code` so the interface can show them in the
 * reader's language. A school's own additions have `code` null and are shown
 * exactly as they were typed.
 */
@Entity('lesson_types')
export class LessonType extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 20, nullable: true })
  code: BuiltinLessonType | null;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'smallint', default: 0 })
  sequence: number;

  @Column({ type: 'boolean', default: false })
  archived: boolean;
}
