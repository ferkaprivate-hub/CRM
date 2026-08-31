import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** Anonymous landing-page analytics. Not tenant-owned. */
@Entity('page_visits')
export class PageVisit extends BaseEntity {
  @Index()
  @Column({ type: 'varchar', length: 300 })
  path: string;

  /** Opaque browser-generated id; used only to approximate unique visitors. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  visitorHash: string | null;
}
