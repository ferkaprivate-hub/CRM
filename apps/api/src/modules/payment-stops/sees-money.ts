import { can } from '@edu/contracts';
import type { AuthenticatedPrincipal } from '../auth/jwt.types';

/**
 * Whether a person may be told what a stopped student owes. Everyone who can
 * open a group sees that they are stopped and why; the sum is for those who
 * open Payments or Debtors, and never for a teacher account.
 */
export const seesMoney = (who: AuthenticatedPrincipal): boolean =>
  who.role !== 'teacher' && can(who.grants, 'payments.view', 'debtors.view');
