import { Global, Module } from '@nestjs/common';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';
import { TransactionInterceptor } from './interceptors/transaction.interceptor';
import { RequestContextMiddleware } from './middleware/request-context.middleware';
import { TenantContext } from './tenant/tenant-context';
import { TenantJobRunner } from './tenant/tenant-job.runner';
import { TenantRepositoryFactory } from './tenant/tenant.repository';

@Global()
@Module({
  providers: [
    TenantContext,
    TenantRepositoryFactory,
    TenantJobRunner,
    RequestContextMiddleware,
    TransactionInterceptor,
    AllExceptionsFilter,
  ],
  exports: [
    TenantContext,
    TenantRepositoryFactory,
    TenantJobRunner,
    RequestContextMiddleware,
    TransactionInterceptor,
    AllExceptionsFilter,
  ],
})
export class CommonModule {}
