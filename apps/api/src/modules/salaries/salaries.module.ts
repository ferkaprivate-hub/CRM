import { Module } from '@nestjs/common';
import { SchedulesModule } from '../schedules/schedules.module';
import { SettingsModule } from '../settings/settings.module';
import { SalariesController, SalaryTariffsController, TeacherSalaryController } from './salaries.controller';
import { SalariesService } from './salaries.service';
import { SalaryAccessService } from './salary-access.service';
import { SalaryAdjustmentsService } from './salary-adjustments.service';
import { SalaryTariffsService } from './salary-tariffs.service';
import { TeacherSalaryService } from './teacher-salary.service';

@Module({
  imports: [SchedulesModule, SettingsModule],
  controllers: [SalariesController, SalaryTariffsController, TeacherSalaryController],
  providers: [SalariesService, SalaryAccessService, SalaryAdjustmentsService, SalaryTariffsService, TeacherSalaryService],
  exports: [SalaryAccessService, TeacherSalaryService],
})
export class SalariesModule {}
