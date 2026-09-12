import { Column, Entity } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';

/**
 * The school's subject list. Separate from the course-center `settings.subjects`
 * strings: curriculum, lessons and grades need a row to point at, and renaming
 * a subject must not orphan its history.
 */
@Entity('subjects')
export class Subject extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string;

  /** Archived, never deleted — old grades and Tabels still name it. */
  @Column({ type: 'boolean', default: false })
  archived: boolean;
}
