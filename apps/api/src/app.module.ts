import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransactionInterceptor } from './common/interceptors/transaction.interceptor';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './modules/health/health.module';
import { ProbeModule } from './modules/probe/probe.module';

const isProduction = process.env.NODE_ENV === 'production';

@Module({
  imports: [
    ConfigModule,
    CommonModule,
    DatabaseModule,
    EventEmitterModule.forRoot(),
    // Defaults; per-route limits (login 5/min, registration 3/h) are declared
    // on their handlers.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    HealthModule,
    ...(isProduction ? [] : [ProbeModule]),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Wraps every mutating request in one transaction and pins app.org_id to
    // it. Ordered after the guards, which are what put the tenant in context.
    { provide: APP_INTERCEPTOR, useClass: TransactionInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Opens the AsyncLocalStorage scope. Must wrap everything downstream,
    // guards included, so it is middleware rather than an interceptor.
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
