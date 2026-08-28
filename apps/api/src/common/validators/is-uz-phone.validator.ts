import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isUzPhone } from '@edu/core';

/**
 * Validates against the SAME normalizer the API stores with, so a number the
 * form accepts is always a number the unique lookup can find. Duplicating the
 * rule here in a regex is how client and server drift apart.
 */
export function IsUzPhone(options?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isUzPhone',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isUzPhone(value),
        defaultMessage: () =>
          `${propertyName} must be a valid Uzbek phone number, e.g. +998 90 123 45 67`,
      },
    });
  };
}
