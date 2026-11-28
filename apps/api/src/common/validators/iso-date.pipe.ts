import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import { isDateOnly } from '@edu/core';
import { msg } from '../i18n';

/** A route parameter that has to be a `YYYY-MM-DD` date. */
@Injectable()
export class IsoDatePipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isDateOnly(value)) throw new BadRequestException(msg('generic.validation'));
    return value;
  }
}
