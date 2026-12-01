import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureNestApplication } from './bootstrap.js';
import { appConfig, type AppRuntimeConfig } from './config/app.config.js';

function preloadDotEnvFiles(): void {
  for (const name of ['.env.local', '.env']) {
    const filePath = resolve(process.cwd(), name);
    if (!existsSync(filePath)) continue;
    const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (process.env[key] === undefined) {
        process.env[key] = trimmed.slice(eqIdx + 1).trim();
      }
    }
  }
}

async function bootstrap(): Promise<void> {
  preloadDotEnvFiles();

  const app = await NestFactory.create<NestExpressApplication>(AppModule.create(), {
    bufferLogs: true,
    bodyParser: false,
  });

  configureNestApplication(app);

  const cfg = app.get<AppRuntimeConfig>(appConfig.KEY);
  const logger = app.get(Logger);

  const httpServer = app.getHttpServer();
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;

  await app.listen(cfg.port, cfg.host);
  logger.log(
    `${cfg.name} listening on http://${cfg.host}:${cfg.port}/${cfg.apiPrefix}/v${cfg.apiVersion} (stage=${cfg.stage}, swagger=${cfg.swaggerEnabled})`,
  );
}

bootstrap().catch(err => {
  console.error(
    'Fatal startup failure in @jerseytz/api:',
    err instanceof Error ? err.message : err,
  );
  process.exit(1);
});
