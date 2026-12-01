import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';

const currentDir = dirname(fileURLToPath(import.meta.url));

async function generateOpenApi() {
  process.env.JERSEYTZ_SKIP_INFRA_CONNECT = '1';

  const [{ AppModule }, { configureNestApplication }, { buildOpenApiDocument }] = await Promise.all(
    [
      import('../dist/app.module.js'),
      import('../dist/bootstrap.js'),
      import('../dist/swagger.setup.js'),
    ],
  );

  const app = await NestFactory.create(
    AppModule.create({
      env: {
        NODE_ENV: 'development',
        JERSEYTZ_ENV: 'development',
        DATABASE_URL: 'postgresql://openapi:openapi@127.0.0.1:5432/jerseytz',
        REDIS_URL: 'redis://127.0.0.1:6379',
        LOG_LEVEL: 'silent',
        SWAGGER_ENABLED: 'true',
      },
    }),
    {
      logger: ['error'],
      bodyParser: false,
    },
  );

  try {
    configureNestApplication(app);
    await app.init();

    const document = buildOpenApiDocument(app);
    const outputPath = resolve(currentDir, '..', 'openapi.json');
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    console.log(`✓ Generated OpenAPI specification at ${outputPath}`);
  } finally {
    await app.close();
  }
}

generateOpenApi().catch(error => {
  console.error('Failed to generate OpenAPI specification:', error);
  process.exit(1);
});
