/**
 * Ordered migration registry.
 *
 * Explicit, like the entity list, so the TypeORM CLI and the compiled runtime
 * load exactly the same set in exactly the same order.
 */
import { Extensions1787900000000 } from './1787900000000-Extensions';
import { InitialSchema1787905432009 } from './1787905432009-InitialSchema';
import { Constraints1787905500000 } from './1787905500000-Constraints';
import { Language1789000000000 } from './1789000000000-Language';
import { School1789100000000 } from './1789100000000-School';

export const migrations = [
  Extensions1787900000000,
  InitialSchema1787905432009,
  Constraints1787905500000,
  Language1789000000000,
  School1789100000000,
];
