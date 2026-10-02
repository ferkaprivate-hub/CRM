import { Column, Entity } from 'typeorm';
import type { ActorType, TranscriptSnapshot } from '@edu/contracts';
import { OrgOwnedEntity } from './base.entity';

/**
 * A generated Tabel. The snapshot is exactly what was printed, so the school
 * can later prove what document `TR-2026-000123` said — even if grades change.
 */
@Entity('transcripts')
export class Transcript extends OrgOwnedEntity {
  @Column({ type: 'uuid' })
  studentId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid', nullable: true })
  gradingPeriodId: string | null;

  @Column({ type: 'varchar', length: 30 })
  documentNumber: string;

  @Column({ type: 'jsonb' })
  snapshot: TranscriptSnapshot;

  @Column({ type: 'varchar', length: 10 })
  generatedByType: ActorType;

  @Column({ type: 'uuid' })
  generatedById: string;
}
