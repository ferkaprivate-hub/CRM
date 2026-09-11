import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isUzPhone } from '@edu/core';
import { validationMessage } from '../i18n';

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
        defaultMessage: () => validationMessage('validation.phone'),
      },
    });
  };
}
