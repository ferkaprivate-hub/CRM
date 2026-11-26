import { type ArgumentMetadata, BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import { msg } from '../i18n';

/** Types Nest reports for a parameter that has no DTO class behind it. */
const PLAIN = new Set<unknown>([String, Number, Boolean, Array, Object, undefined]);

/**
 * Runs before `ValidationPipe` and refuses two kinds of input that used to
 * reach the database and come back as a 500:
 *
 *  - A NUL character (`\u0000`) anywhere in a string. Postgres text cannot hold
 *    one, so the insert failed with "invalid byte sequence"; it usually arrives
 *    pasted from another program.
 *  - A body that is not an object where the route expects a DTO — `[]` for
 *    instance. class-validator passes an array straight through, and TypeORM
 *    then tried to update a column called "constructor".
 */
@Injectable()
export class InputShapePipe implements PipeTransform {
  transform(value: unknown, meta: ArgumentMetadata): unknown {
    if (meta.type === 'custom') return value;
    if (hasNul(value, 0)) throw new BadRequestException(msg('validation.badCharacter'));
    if (meta.type === 'body' && !PLAIN.has(meta.metatype) && (value === null || typeof value !== 'object' || Array.isArray(value))) {
      throw new BadRequestException(msg('validation.bodyShape'));
    }
    return value;
  }
}

function hasNul(value: unknown, depth: number): boolean {
  if (typeof value === 'string') return value.includes('\u0000');
  if (depth > 20 || value === null || typeof value !== 'object') return false;
  if (Buffer.isBuffer(value)) return false;
  for (const v of Array.isArray(value) ? value : Object.values(value)) {
    if (hasNul(v, depth + 1)) return true;
  }
  return false;
}
