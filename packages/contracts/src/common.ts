/** Pagination, sorting and the error envelope — shared by every endpoint. */

export interface PaginationQuery {
  /** 1-based. */
  page?: number;
  /** Server clamps this to a maximum. */
  pageSize?: number;
}

export interface SortQuery {
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/**
 * Every non-2xx response has this body. `code` is a closed set so the client can
 * branch on it without string-matching human-readable messages.
 */
export const API_ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'UNPROCESSABLE',
  'UPSTREAM_UNAVAILABLE',
  'INTERNAL',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorDetail {
  /** Dotted path to the offending field, e.g. `enrollment.monthlyFee`. */
  field?: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: ApiErrorDetail[];
    /** Correlates a client-side report with the server log line. */
    requestId: string;
  };
}

/** A `YYYY-MM` month key. */
export type MonthKey = string;

/** A `YYYY-MM-DD` calendar date. Postgres `date` columns stay strings on the wire. */
export type DateOnly = string;

/** An ISO-8601 instant, always UTC. */
export type Timestamp = string;
