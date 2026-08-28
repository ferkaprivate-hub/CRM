import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { PageVisit } from '../../database/entities';

class RecordVisitDto {
  @IsString() @MaxLength(300)
  path: string;

  /** Opaque browser-generated id. Never a fingerprint we compute. */
  @IsOptional() @IsString() @MaxLength(64)
  visitorHash?: string;
}

@Controller('visits')
export class VisitsController {
  constructor(@InjectDataSource('admin') private readonly ds: DataSource) {}

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  async record(@Body() dto: RecordVisitDto): Promise<void> {
    await this.ds.getRepository(PageVisit).insert({
      path: dto.path,
      visitorHash: dto.visitorHash ?? null,
    });
  }
}
