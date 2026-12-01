import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { appConfig, type AppRuntimeConfig } from '../../config/app.config.js';
import { REQUEST_ID_HEADER, resolveSafeRequestId } from '../../common/utils/request-id.util.js';
import { PINO_REDACT_PATHS, REDACTED_VALUE, sanitizeUrlQueryForLogs } from './redaction.config.js';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [appConfig.KEY],
      useFactory: (cfg: AppRuntimeConfig) => {
        const isDevPretty = cfg.stage === 'development';
        return {
          pinoHttp: {
            level: cfg.logLevel,
            redact: {
              paths: PINO_REDACT_PATHS,
              censor: REDACTED_VALUE,
            },
            genReqId: (req: IncomingMessage) =>
              resolveSafeRequestId(req.headers[REQUEST_ID_HEADER]),
            customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) => {
              if (err || res.statusCode >= 500) return 'error';
              if (res.statusCode >= 400) return 'warn';
              return 'info';
            },
            serializers: {
              req(req: { id?: string; method?: string; url?: string }) {
                return {
                  id: req.id,
                  method: req.method,
                  url: sanitizeUrlQueryForLogs(req.url),
                };
              },
              res(res: { statusCode?: number }) {
                return {
                  statusCode: res.statusCode,
                };
              },
            },
            ...(isDevPretty
              ? {
                  transport: {
                    target: 'pino-pretty',
                    options: {
                      colorize: true,
                      singleLine: true,
                      translateTime: 'SYS:standard',
                      ignore: 'pid,hostname',
                    },
                  },
                }
              : {}),
          },
        };
      },
    }),
  ],
})
export class LoggingModule {}
