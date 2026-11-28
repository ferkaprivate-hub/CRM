import { BadRequestException } from '@nestjs/common';
import { msg } from '../../common/i18n';

/**
 * The obvious passwords a chosen password may not be (the owner's decision of
 * 2026-11-26). Length (10+) stays the main rule; these only catch the ones a
 * guesser tries first. Generated passwords never go through here.
 */
const RUNS = [
  '01234567890123456789',
  'abcdefghijklmnopqrstuvwxyz',
  'qwertyuiopqwertyuiop',
  'asdfghjklasdfghjkl',
  'zxcvbnmzxcvbnm',
  'йцукенгшщзхъйцукенгшщзхъ',
  'фывапролджэфывапролджэ',
];

export function assertSafePassword(password: string, phone?: string | null): void {
  const plain = password.toLowerCase();
  if (/^(.)\1*$/u.test(plain)) throw new BadRequestException(msg('validation.passwordRepeated'));
  if (RUNS.some((run) => run.includes(plain) || [...run].reverse().join('').includes(plain))) {
    throw new BadRequestException(msg('validation.passwordRun'));
  }
  const digits = (phone ?? '').replace(/\D/g, '');
  const local = digits.slice(-9);
  if (local.length === 9 && plain.replace(/[\s+()-]/g, '').includes(local)) {
    throw new BadRequestException(msg('validation.passwordIsPhone'));
  }
}
