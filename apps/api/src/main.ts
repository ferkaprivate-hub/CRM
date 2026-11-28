// Must be the very first import: the decorators in every entity and provider
// are evaluated at module load, and they need the metadata shim already
// installed. An import sorter moving this line breaks the app at startup.
import 'reflect-metadata';

import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { config as loadDotenv } from 'dotenv';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { InputShapePipe } from './common/pipes/input-shape.pipe';
import { loadEnv } from './config/env';

loadDotenv();

async function bootstrap(): Promise<void> {
  // Validate before Nest builds anything, so a bad environment fails with a
  // readable list rather than a provider-instantiation stack trace.
  const env = loadEnv();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false });

  // Behind Caddy (and Cloudflare in front of it), so the client's real address
  // and scheme arrive in X-Forwarded-* headers. Without this, `req.ip` is the
  // proxy for every request — which would make the login throttle global rather
  // than per-caller — and Express would consider the connection insecure.
  // Trust exactly one hop: the local reverse proxy. Trusting the whole chain
  // would let a caller spoof X-Forwarded-For and evade the rate limit.
  app.set('trust proxy', 1);

  app.setGlobalPrefix('api');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());

  app.useGlobalPipes(
    new InputShapePipe(),
    new ValidationPipe({
      // Strip unknown properties, then reject payloads that had any. Together
      // with contracts exporting only DTO shapes, this turns "spread a whole
      // entity into an update" into a compile error rather than a 400.
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  // Same origin in production, and through the Vite proxy in development, so
  // no CORS credentials configuration is needed in either.
  app.enableShutdownHooks();

  await app.listen(env.PORT);

  const logger = new Logger('Bootstrap');
  logger.log(`API listening on http://localhost:${env.PORT}/api (${env.NODE_ENV})`);
  logger.log(`Timezone: ${env.APP_TIMEZONE}`);
}

void bootstrap();
