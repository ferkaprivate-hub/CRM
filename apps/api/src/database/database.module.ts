import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { runtimeDataSourceOptions } from './data-source';
import { OrgScopeSubscriber } from './subscribers/org-scope.subscriber';

/**
 * Two connections, deliberately.
 *
 * `default` connects as `crm_app`, which has no BYPASSRLS. Every ordinary
 * request goes through it, so a query that loses its tenant filter returns
 * nothing instead of another organization's rows.
 *
 * `admin` connects as `crm_admin`, which the RLS policies admit across all
 * organizations. It is used by platform-admin routes and by the handful of
 * pre-tenant lookups that cannot possibly be scoped — logging in, for
 * instance, has to find a user by phone *before* it knows their organization,
 * so that query cannot run on a connection that filters by one.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => runtimeDataSourceOptions(env.DATABASE_URL),
    }),
    TypeOrmModule.forRootAsync({
      name: 'admin',
      inject: [ENV],
      useFactory: (env: Env) => ({
        ...runtimeDataSourceOptions(env.DATABASE_ADMIN_URL),
        name: 'admin',
      }),
    }),
  ],
  providers: [OrgScopeSubscriber],
  exports: [TypeOrmModule, OrgScopeSubscriber],
})
export class DatabaseModule {}
