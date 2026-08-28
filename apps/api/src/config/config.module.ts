import { Global, Module } from '@nestjs/common';
import { type Env, loadEnv } from './env';

export const ENV = Symbol('ENV');

/**
 * Validates the environment once, at module construction, so a misconfigured
 * deployment fails at boot with every problem listed rather than at the first
 * request that happens to touch the missing variable.
 */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: (): Env => loadEnv() }],
  exports: [ENV],
})
export class ConfigModule {}
