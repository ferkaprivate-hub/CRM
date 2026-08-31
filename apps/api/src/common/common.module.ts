import { Global, Module } from '@nestjs/common';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';
import { TransactionInterceptor } from './interceptors/transaction.interceptor';
import { RequestContextMiddleware } from './middleware/request-context.middleware';
import { TenantContext } from './tenant/tenant-context';
import { TenantRepositoryFactory } from './tenant/tenant.repository';

@Global()
@Module({
  providers: [
    TenantContext,
    TenantRepositoryFactory,
    RequestContextMiddleware,
    TransactionInterceptor,
    AllExceptionsFilter,
  ],
  exports: [
    TenantContext,
    TenantRepositoryFactory,
    RequestContextMiddleware,
    TransactionInterceptor,
    AllExceptionsFilter,
  ],
})
export class CommonModule {}
