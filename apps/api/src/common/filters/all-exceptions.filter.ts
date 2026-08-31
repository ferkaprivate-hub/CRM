import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorBody, ApiErrorCode, ApiErrorDetail } from '@edu/contracts';
import { TenantContext } from '../tenant/tenant-context';
import { isPostgresError, mapPostgresError } from './pg-error.mapper';

const STATUS_TO_CODE: Record<number, ApiErrorCode> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_FAILED',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHENTICATED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.BAD_GATEWAY]: 'UPSTREAM_UNAVAILABLE',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'UPSTREAM_UNAVAILABLE',
};

/**
 * Renders every failure as the single `ApiErrorBody` shape the client knows.
 *
 * Two rules drive this filter:
 *
 *  - The client sees one shape, always, so `http.ts` has exactly one error path
 *    to parse rather than guessing between Nest's default body, a driver error
 *    and a bare string.
 *  - Nothing internal escapes in production. Driver details, stack traces and
 *    unrecognised messages are logged with the request id and replaced with a
 *    generic sentence, because a Postgres error carries row values.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly tenant: TenantContext) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const isProduction = process.env.NODE_ENV === 'production';
    const requestId = this.tenant.requestId ?? (request.headers['x-request-id'] as string) ?? '-';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ApiErrorCode = 'INTERNAL';
    let message = 'Something went wrong.';
    let details: ApiErrorDetail[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_TO_CODE[status] ?? 'INTERNAL';
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const body = payload as { message?: string | string[]; error?: string };
        if (Array.isArray(body.message)) {
          // class-validator's default: an array of human sentences.
          message = 'Some of the submitted values are not valid.';
          details = body.message.map((m) => ({ message: m }));
        } else if (typeof body.message === 'string') {
          message = body.message;
        } else if (body.error) {
          message = body.error;
        }
      }
    } else if (isPostgresError(exception)) {
      const mapped = mapPostgresError(exception);
      if (mapped) {
        status = mapped.status;
        code = mapped.code;
        message = mapped.message;
      }
      // Logged in full — including `detail`, which is exactly what must not be
      // sent to the client.
      this.logger.error(
        `[${requestId}] postgres ${exception.code} on ${exception.constraint ?? exception.table ?? 'unknown'}: ${exception.detail ?? exception.message}`,
      );
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`[${requestId}] ${request.method} ${request.url}\n${stack}`);
      if (isProduction) {
        message = 'Something went wrong.';
        details = undefined;
      } else if (exception instanceof Error) {
        message = exception.message;
      }
    }

    const body: ApiErrorBody = { error: { code, message, details, requestId } };
    response.status(status).json(body);
  }
}
