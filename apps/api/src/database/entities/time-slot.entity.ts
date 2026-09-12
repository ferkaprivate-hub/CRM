import { Column, Entity } from 'typeorm';
import { TimestampedOrgOwnedEntity } from './base.entity';

/** Lesson 1 = 08:00–08:45 and so on. Configured per school, never hard-coded. */
@Entity('schedule_time_slots')
export class TimeSlot extends TimestampedOrgOwnedEntity {
  @Column({ type: 'smallint' })
  lessonNumber: number;

  /** `HH:MM:SS` from Postgres `time`; trimmed to `HH:MM` on the way out. */
  @Column({ type: 'time' })
  startTime: string;

  @Column({ type: 'time' })
  endTime: string;
}
