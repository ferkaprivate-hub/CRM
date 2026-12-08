let pending = false;

/**
 * Set when a session ends under the person (the owner's decision of
 * 2026-12-09): a request was refused and could not be renewed, so
 * `AuthProvider` takes them to sign-in — the guard keeps the page they were on
 * and `Login` returns them there — and the sign-in page says why, once.
 */
export const sessionEndedNote = {
  set: (): void => {
    pending = true;
  },
  pending: (): boolean => pending,
  clear: (): void => {
    pending = false;
  },
};
