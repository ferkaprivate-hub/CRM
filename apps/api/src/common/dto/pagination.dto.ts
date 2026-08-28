import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@edu/contracts';

/**
 * Query parameters shared by every list endpoint.
 *
 * `pageSize` is clamped server-side rather than trusted: the old client fetched
 * whole tables, and an unbounded `pageSize` would just move that problem behind
 * an API.
 */
export class PaginationQueryDto {
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => Math.min(Number(value) || DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE))
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize?: number = DEFAULT_PAGE_SIZE;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  sortBy?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir?: 'asc' | 'desc';
}

export function paginate<T>(items: T[], total: number, page: number, pageSize: number) {
  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/**
 * Escape a user-supplied search term for use inside a parameterised LIKE.
 *
 * The parameter itself stops SQL injection, but `%` and `_` are still wildcards
 * *within* the pattern — an unescaped `%` turns a filter into "match
 * everything". The pre-rewrite global search interpolated raw input straight
 * into PostgREST filter syntax, which was worse than either.
 */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}
