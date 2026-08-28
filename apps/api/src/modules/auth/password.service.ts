import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id password hashing.
 *
 * `@node-rs/argon2` rather than the `argon2` package because it ships
 * per-platform prebuilt binaries as optional dependencies, so it installs
 * without a compiler and without a postinstall script — pnpm blocks those by
 * default.
 *
 * Parameters follow the OWASP baseline: 19 MiB of memory, 2 passes, 1 lane.
 * The memory cost is what makes GPU cracking expensive; lowering it to speed up
 * login is the wrong trade.
 */
const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/** Unambiguous alphabet: no O/0, I/l/1 — these get read aloud and retyped. */
const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

@Injectable()
export class PasswordService {
  hash(plain: string): Promise<string> {
    return hash(plain, ARGON2_OPTIONS);
  }

  /**
   * Returns false rather than throwing on a malformed stored hash, so a
   * corrupted row is a failed login instead of a 500 that reveals it exists.
   */
  async verify(storedHash: string, plain: string): Promise<boolean> {
    try {
      return await verify(storedHash, plain, ARGON2_OPTIONS);
    } catch {
      return false;
    }
  }

  /**
   * A one-time password for a newly approved account.
   *
   * `randomInt` is drawn from the CSPRNG; `Math.random()` is predictable and
   * has no business generating a credential. Never persisted — it exists only
   * in the approval response body.
   */
  generateTempPassword(length = 12): string {
    let out = '';
    for (let i = 0; i < length; i++) {
      out += TEMP_PASSWORD_ALPHABET[randomInt(TEMP_PASSWORD_ALPHABET.length)];
    }
    return out;
  }
}
