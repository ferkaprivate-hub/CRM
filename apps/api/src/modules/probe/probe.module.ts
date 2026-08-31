import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { DebugOrgMiddleware } from './debug-org.middleware';
import { ProbeController } from './probe.controller';

@Module({
  controllers: [ProbeController],
  providers: [DebugOrgMiddleware],
})
export class ProbeModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(DebugOrgMiddleware).forRoutes(ProbeController);
  }
}
