import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isDateOnly } from '@edu/core';

/**
 * Accepts only `YYYY-MM-DD`.
 *
 * Deliberately not `@IsDateString()`, which also accepts full ISO timestamps.
 * These columns are Postgres `date` — calendar facts with no time and no zone —
 * and letting a timestamp through is how a birthday lands a day early for
 * anyone east of UTC.
 */
export function IsIsoDate(options?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isIsoDate',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) =>
          value === null || (typeof value === 'string' && isDateOnly(value)),
        defaultMessage: () => `${propertyName} must be a date in YYYY-MM-DD form`,
      },
    });
  };
}
