import { Raw, type FindOperator, type FindOptionsWhere, type ObjectLiteral } from 'typeorm';
import { escapeLike } from '../dto/pagination.dto';

/**
 * A `?search=` term inside a column, whatever the case, in Latin and Cyrillic.
 *
 * Not `ILIKE`: the databases are created with the C locale, where only A–Z has
 * a lower case, so "азиза" would not find "Азиза". `translate` folds the same
 * letters on every server, and the term is folded with the same table here.
 */
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯЎҚҒҲ';
const LOWER = 'abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ';
const FOLD = new Map([...UPPER].map((letter, i) => [letter, LOWER[i]]));

/** The LIKE pattern for a term: folded, its wildcards escaped, spaces trimmed. Null for an empty one. */
export function searchPattern(term: string | undefined): string | null {
  const trimmed = term?.trim();
  if (!trimmed) return null;
  return `%${escapeLike([...trimmed].map((letter) => FOLD.get(letter) ?? letter).join(''))}%`;
}

/** SQL: `expression` contains the folded pattern in `:param`. The expression is ours, never a caller's text. */
export const containsSql = (expression: string, param: string): string =>
  `translate(${expression}, '${UPPER}', '${LOWER}') LIKE :${param}`;

/** A `where` value: the column contains the pattern. */
export const contains = (pattern: string): FindOperator<string> =>
  Raw((column) => containsSql(column, 'searchPattern'), { searchPattern: pattern });

/**
 * A `where` value for a person's `firstName`: the whole name contains the
 * pattern, so "Ali Valiyev" finds him, as it did when the browser searched.
 */
export const fullNameContains = (pattern: string): FindOperator<string> =>
  Raw((column) => containsSql(`(${column} || ' ' || ${column.replace(/firstName$/, 'lastName')} )`, 'searchPattern'), {
    searchPattern: pattern,
  });

const isPlain = (value: unknown): value is ObjectLiteral =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/** Both conditions at once. Two conditions on the same relation are joined, not replaced. */
export function both<T>(a: FindOptionsWhere<T>, b: FindOptionsWhere<T>): FindOptionsWhere<T> {
  const out: ObjectLiteral = { ...a };
  for (const [key, value] of Object.entries(b)) {
    out[key] = isPlain(out[key]) && isPlain(value) ? both(out[key] as FindOptionsWhere<ObjectLiteral>, value) : value;
  }
  return out as FindOptionsWhere<T>;
}
