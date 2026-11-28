import type { Request } from 'express';

const HOST = /^[a-z0-9.-]{1,253}(:\d{1,5})?$/;

/**
 * The site a request arrived on, as the browser reached it (`eduway.uz`,
 * `test.eduway.uz`): Caddy passes the Host header through. Empty when it is
 * not a plain host name, so whatever a caller does with it stays harmless.
 */
export function requestHost(req: Request): string {
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return HOST.test(host) ? host : '';
}
