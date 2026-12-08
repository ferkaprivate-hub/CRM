/**
 * Session renewal, against a running API with the seed (`pnpm --filter @edu/api
 * check:sessions`; `API_URL` defaults to http://localhost:3000/api).
 *
 * Two tabs whose access token expired renew at the same moment with the same
 * refresh token. The second arrives just after the first has rotated it, inside
 * the 10-second allowance, and must be let through: before 2026-12-09 the
 * allowance was counted from when the token was issued, so a real token (always
 * older than 10 seconds) revoked the whole session instead. A replay after the
 * allowance must still revoke it. Takes about 25 seconds: the waits are real.
 */
const API = process.env.API_URL ?? 'http://localhost:3000/api';
const PHONE = process.env.CHECK_PHONE ?? '901000001';
const PASSWORD = process.env.CHECK_PASSWORD ?? 'seed-password-123';
const ALLOWANCE_MS = 10_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The refresh cookie from a response, whatever prefix this deployment gives it. */
function refreshCookie(res: Response): string | null {
  const all = (res.headers as Headers & { getSetCookie(): string[] }).getSetCookie();
  const pair = all.map((c) => c.split(';')[0]).find((c) => /^(\w*_)?refresh_token=./.test(c));
  return pair ?? null;
}

const renew = (cookie: string) =>
  fetch(`${API}/auth/refresh`, { method: 'POST', headers: { Cookie: cookie, 'Accept-Language': 'en' } });

let failures = 0;
function expect(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

async function main(): Promise<void> {
  const login = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: PHONE, password: PASSWORD }),
  });
  const original = refreshCookie(login);
  if (login.status !== 200 || !original) throw new Error(`sign-in failed: ${login.status}`);

  // A real refresh token is minutes or days old when it is used.
  await sleep(ALLOWANCE_MS + 1_000);

  const first = await renew(original);
  await sleep(100);
  const second = await renew(original);
  expect('tab 1 renews', first.status === 200, `${first.status}`);
  expect('tab 2 renews 100 ms later with the same token', second.status === 200, `${second.status}`);

  const fromFirst = refreshCookie(first);
  const fromSecond = refreshCookie(second);
  const next1 = fromFirst ? await renew(fromFirst) : null;
  const next2 = fromSecond ? await renew(fromSecond) : null;
  expect("the session still renews with tab 1's new token", next1?.status === 200, `${next1?.status}`);
  expect("the session still renews with tab 2's new token", next2?.status === 200, `${next2?.status}`);

  // Long after the rotation the old token is a replay: the whole session ends.
  await sleep(ALLOWANCE_MS + 1_000);
  const replay = await renew(original);
  expect('a replay after the allowance is refused', replay.status === 401, `${replay.status}`);
  const latest = next1 ? refreshCookie(next1) : null;
  const after = latest ? await renew(latest) : null;
  expect('and the whole session is revoked', after?.status === 401, `${after?.status}`);

  console.log(failures === 0 ? '\nAll session renewal checks passed.' : `\n${failures} check(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 2;
});
