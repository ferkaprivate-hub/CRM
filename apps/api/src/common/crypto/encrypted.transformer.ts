import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { ValueTransformer } from 'typeorm';

/**
 * Transparent AES-256-GCM encryption for a single text column.
 *
 * GCM rather than CBC because it authenticates as well as encrypts: a row
 * tampered with directly in the database fails to decrypt instead of yielding
 * attacker-chosen plaintext. Each write draws a fresh 96-bit IV, so writing the
 * same secret twice produces different ciphertext and the column leaks nothing
 * by comparison.
 *
 * Stored form: `v1.<iv>.<authTag>.<ciphertext>`, each part base64url. The
 * version prefix exists so a future key rotation can recognise and re-wrap old
 * values rather than guessing at their layout.
 *
 * TypeORM instantiates transformers outside the DI container, so the key is
 * read from the environment on first use rather than injected.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEY_BYTES = 32;
const PREFIX = 'v1';

let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;

  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      'ENCRYPTION_KEY is not set. It must be 64 hex characters (32 bytes); ' +
        'generate one with `openssl rand -hex 32`.',
    );
  }
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(
      `ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes), got ${raw.length} characters.`,
    );
  }

  cachedKey = Buffer.from(raw, 'hex');
  if (cachedKey.length !== KEY_BYTES) {
    throw new Error(`ENCRYPTION_KEY decoded to ${cachedKey.length} bytes, expected ${KEY_BYTES}.`);
  }
  return cachedKey;
}

/** Testing seam: drop the memoized key so a changed env var takes effect. */
export function resetEncryptionKeyCache(): void {
  cachedKey = null;
}

export function encryptValue(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    PREFIX,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

export function decryptValue(stored: string): string {
  const parts = stored.split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Encrypted column value is malformed or uses an unknown format version.');
  }

  const [, ivPart, tagPart, ctPart] = parts;
  const decipher = createDecipheriv(ALGORITHM, key(), Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));

  return Buffer.concat([
    decipher.update(Buffer.from(ctPart, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export const EncryptedTransformer: ValueTransformer = {
  to(value: string | null | undefined): string | null {
    if (value === null || value === undefined || value === '') return null;
    return encryptValue(value);
  },
  from(value: string | null): string | null {
    if (value === null || value === undefined || value === '') return null;
    return decryptValue(value);
  },
};
