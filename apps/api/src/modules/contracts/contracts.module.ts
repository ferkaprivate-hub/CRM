import { Module } from '@nestjs/common';
import { ContractsController } from './contracts.controller';
import { ContractsService } from './contracts.service';
import { ConverterService } from './converter.service';

@Module({
  controllers: [ContractsController],
  providers: [ContractsService, ConverterService],
})
export class ContractsModule {}
