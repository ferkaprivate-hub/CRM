import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { validationMessage } from '../../../common/i18n';

const NAME = { message: validationMessage('centreLessonType.name') };

/** For a new type and for a new name: a type is nothing but its name. */
export class CentreLessonTypeInputDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString(NAME) @MinLength(1, NAME) @MaxLength(100, NAME)
  name: string;
}
