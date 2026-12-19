import { Column, Entity } from 'typeorm';
import type { CentreLessonTypeCode } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';

/**
 * One row of a course centre's Settings → Lesson types (see "The type of a
 * lesson" in CLAUDE.md). A private school's are `lesson_types`, with rules of
 * their own.
 */
@Entity('course_lesson_types')
export class CourseLessonType extends TimestampedOrgOwnedEntity {
  /** Which of the two every centre starts with, renamed or not. Null for one the centre added. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  code: CentreLessonTypeCode | null;

  /** As the centre typed it. Null until one of the two is renamed: it shows in the reader's language. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  name: string | null;

  /** Deleted in Settings. The lessons that have it keep pointing at it. */
  @Column({ type: 'timestamptz', nullable: true })
  archivedAt: Date | null;
}
