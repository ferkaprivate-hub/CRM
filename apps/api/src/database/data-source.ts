import 'reflect-metadata';
import { config as loadDotenv } from 'dotenv';
import { types } from 'pg';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { entities } from './entities';
import { migrations } from './migrations';

loadDotenv();

/**
 * Postgres `DATE` (oid 1082) must stay a `'YYYY-MM-DD'` string.
 *
 * By default `pg` parses it into a JS `Date` at local midnight. Every calendar
 * fact in this schema — enrollment dates, billing months, due dates — is then
 * one timezone conversion away from landing on the previous day, and the
 * finance engine's `date.slice(0, 7)` stops working entirely. Keeping the raw
 * string means dates are compared and sliced exactly as the database wrote
 * them, on any machine in any zone.
 */
types.setTypeParser(types.builtins.DATE, (value: string) => value);

/**
 * `INT8`/`bigint` (oid 20) also arrives as a string, which is correct — a
 * 64-bit integer does not fit in a JS number. Left as-is deliberately; the one
 * column that uses it (`chat_messages.telegram_message_id`) is an opaque id,
 * never arithmetic.
 */

function baseOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities,
    migrations,
    synchronize: false,
    migrationsRun: false,
    namingStrategy: new SnakeNamingStrategy(),
    logging: process.env.DATABASE_LOGGING === 'true' ? ['query', 'error'] : ['error'],
    // Calendar maths is done on strings; every timestamptz is stored and
    // compared in UTC, so the session zone must not drift with the host.
    extra: { options: '-c timezone=UTC' },
  };
}

/**
 * Migration connection. Uses the superuser URL because migrations create roles,
 * install extensions and enable row-level security — none of which `crm_app`
 * is permitted to do, by design.
 */
export const AppDataSource = new DataSource(
  baseOptions(
    process.env.DATABASE_MIGRATION_URL ??
      process.env.DATABASE_URL ??
      'postgres://postgres:postgres@localhost:5433/crm',
  ),
);

/**
 * Runtime options for the API itself: `crm_app`, which does NOT bypass RLS.
 *
 * Returned as options rather than a second `DataSource` because the TypeORM
 * CLI refuses a data-source file that exports more than one instance.
 */
export function runtimeDataSourceOptions(url: string): DataSourceOptions {
  return baseOptions(url);
}
