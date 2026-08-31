import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isMonthKey } from '@edu/core';

/** Accepts only `YYYY-MM`. */
export function IsMonthKey(options?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isMonthKey',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isMonthKey(value),
        defaultMessage: () => `${propertyName} must be a month in YYYY-MM form`,
      },
    });
  };
}
