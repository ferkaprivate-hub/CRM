import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { CsrfGuard } from './common/guards/csrf.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { TransactionInterceptor } from './common/interceptors/transaction.interceptor';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { AuditInterceptor } from './common/audit/audit.interceptor';
import { ActivityModule } from './modules/activity/activity.module';
import { AdminModule } from './modules/admin/admin.module';
import { ChatModule } from './modules/chat/chat.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { StorageModule } from './modules/integrations/storage/storage.module';
import { AuthModule } from './modules/auth/auth.module';
import { SmsModule } from './modules/integrations/sms/sms.module';
import { VisitsModule } from './modules/visits/visits.module';
import { CoursesModule } from './modules/courses/courses.module';
import { CamerasModule } from './modules/cameras/cameras.module';
import { SalariesModule } from './modules/salaries/salaries.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { CrmModule } from './modules/crm/crm.module';
import { RolesModule } from './modules/roles/roles.module';
import { ContractsModule } from './modules/contracts/contracts.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { DebtorsModule } from './modules/debtors/debtors.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { ScheduleModule } from '@nestjs/schedule';
import { FinanceModule } from './modules/finance/finance.module';
import { PaymentStopsModule } from './modules/payment-stops/payment-stops.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { SearchModule } from './modules/search/search.module';
import { DiscountsModule } from './modules/discounts/discounts.module';
import { EnrollmentsModule } from './modules/enrollments/enrollments.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { OfficesModule } from './modules/offices/offices.module';
import { SettingsModule } from './modules/settings/settings.module';
import { StaffModule } from './modules/staff/staff.module';
import { StudentsModule } from './modules/students/students.module';
import { TeachersModule } from './modules/teachers/teachers.module';
import { SchoolModule } from './modules/school/school.module';
import { HealthModule } from './modules/health/health.module';
import { ProbeModule } from './modules/probe/probe.module';
import { AccessGuard } from './common/guards/access.guard';

const isProduction = process.env.NODE_ENV === 'production';

@Module({
  imports: [
    ConfigModule,
    CommonModule,
    DatabaseModule,
    AuthModule,
    SmsModule,
    RealtimeModule,
    NotificationsModule,
    StorageModule,
    EventEmitterModule.forRoot(),
    // The timers: hourly overdue tasks, and the morning debtor lists.
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    HealthModule,
    FinanceModule,
    SettingsModule,
    OfficesModule,
    TeachersModule,
    StudentsModule,
    CoursesModule,
    SchedulesModule,
    AttendanceModule,
    SalariesModule,
    CamerasModule,
    TasksModule,
    CrmModule,
    RolesModule,
    ContractsModule,
    EnrollmentsModule,
    DiscountsModule,
    ExpensesModule,
    StaffModule,
    PaymentsModule,
    PaymentStopsModule,
    DebtorsModule,
    DashboardModule,
    SearchModule,
    AdminModule,
    ActivityModule,
    VisitsModule,
    ChatModule,
    SchoolModule,
    ...(isProduction ? [] : [ProbeModule]),
  ],
  providers: [
    // Guard order is significant, and this is the order they run in:
    //  1. Throttler  — cheapest rejection first; brute force never reaches the
    //                  password hasher, which is deliberately expensive.
    //  2. JwtAuthGuard — establishes the principal AND binds the tenant, which
    //                  the transaction interceptor then reads to set app.org_id.
    //  3. CsrfGuard  — only meaningful once we know there is a session to abuse.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Order matters: TransactionInterceptor is outermost, so it opens the
    // transaction before AuditInterceptor stages anything and commits after the
    // buffer is flushed. Registered first = outermost in Nest.
    { provide: APP_INTERCEPTOR, useClass: TransactionInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Opens the AsyncLocalStorage scope. Must wrap everything downstream,
    // guards included, so it is middleware rather than an interceptor.
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
