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
import {
  decodeValidationMessage,
  isLocalizedMessage,
  languageFromHeader,
  type MessageKey,
  translate,
} from '../i18n';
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

/** An `http-errors` error the client caused, as body-parser throws them. */
function isClientHttpError(error: unknown): error is { status: number } {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { status?: unknown; expose?: unknown };
  return typeof e.status === 'number' && e.status >= 400 && e.status < 500 && e.expose === true;
}

/** The sentence to fall back on when a failure carries no translatable key. */
const CODE_TO_GENERIC: Record<ApiErrorCode, MessageKey> = {
  VALIDATION_FAILED: 'generic.validation',
  UNAUTHENTICATED: 'generic.unauthenticated',
  FORBIDDEN: 'generic.forbidden',
  NOT_FOUND: 'generic.notFound',
  CONFLICT: 'generic.conflict',
  PAYLOAD_TOO_LARGE: 'generic.payloadTooLarge',
  UNPROCESSABLE: 'generic.unprocessable',
  RATE_LIMITED: 'generic.rateLimited',
  UPSTREAM_UNAVAILABLE: 'generic.unavailable',
  INTERNAL: 'generic.internal',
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
 *
 * Messages are answered in the caller's language (`Accept-Language`, which the
 * web client sets to the language on screen). A failure thrown with `msg(key)`
 * is translated exactly; one without a key — the framework's own, such as the
 * throttler's — keeps its English text for English readers and falls back to
 * the status's generic sentence for everyone else, so a Russian screen never
 * shows an English error.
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
    const lang = languageFromHeader(request.headers['accept-language']);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ApiErrorCode = 'INTERNAL';
    let message = translate(lang, 'generic.internal');
    let localized = true;
    let details: ApiErrorDetail[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_TO_CODE[status] ?? 'INTERNAL';
      const payload = exception.getResponse();
      localized = false;

      if (isLocalizedMessage(payload)) {
        message = translate(lang, payload.messageKey, payload.params);
        localized = true;
      } else if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const body = payload as { message?: string | string[]; error?: string };
        if (Array.isArray(body.message)) {
          // class-validator's default: an array of sentences. Ours are keyed
          // (`i18n:…`) and get translated; its built-in ones stay as details.
          const keys = body.message.map(decodeValidationMessage);
          details = body.message.map((m, i) => ({
            message: keys[i] ? translate(lang, keys[i]) : m,
          }));
          // The first sentence we can translate is more useful than a generic
          // "something is invalid" — the client only shows `message`.
          const first = keys.find((k): k is MessageKey => k !== null);
          message = translate(lang, first ?? 'generic.validation');
          localized = true;
        } else if (typeof body.message === 'string') {
          message = body.message;
        } else if (body.error) {
          message = body.error;
        }
      }
    } else if (isClientHttpError(exception)) {
      // body-parser's own refusals (a body over the size limit, malformed
      // JSON) are plain http-errors, not HttpExceptions; without this they
      // fell through to a 500.
      status = exception.status;
      code = STATUS_TO_CODE[status] ?? 'VALIDATION_FAILED';
      message = translate(lang, CODE_TO_GENERIC[code]);
    } else if (isPostgresError(exception)) {
      const mapped = mapPostgresError(exception);
      if (mapped) {
        status = mapped.status;
        code = mapped.code;
        message = translate(lang, mapped.messageKey, mapped.params);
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
        message = translate(lang, 'generic.internal');
        localized = true;
        details = undefined;
      } else if (exception instanceof Error) {
        // Development only: the raw text is what you need while debugging.
        message = exception.message;
        localized = true;
      }
    }

    if (!localized && lang !== 'en') {
      message = translate(lang, CODE_TO_GENERIC[code]);
    }

    const body: ApiErrorBody = { error: { code, message, details, requestId } };
    response.status(status).json(body);
  }
}
