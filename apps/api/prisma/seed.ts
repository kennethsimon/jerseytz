import { PrismaClient } from '@prisma/client';
import { resolveRuntimeEnvironment } from '@jerseytz/config';

async function main() {
  const stage = resolveRuntimeEnvironment(process.env);
  if (stage === 'production' || stage === 'staging') {
    throw new Error(
      `Refusing to execute development seed script against stage="${stage}". Production reference data must be applied via controlled migrations or administrative workflows.`,
    );
  }

  const prisma = new PrismaClient();
  try {
    await prisma.systemMetadata.upsert({
      where: { key: 'platform.foundation' },
      update: {
        value: {
          phase: '12.1',
          currency: 'TZS',
          timezone: 'Africa/Dar_es_Salaam',
          stage,
        },
        description: 'JerseyTZ backend foundation metadata record',
      },
      create: {
        key: 'platform.foundation',
        value: {
          phase: '12.1',
          currency: 'TZS',
          timezone: 'Africa/Dar_es_Salaam',
          stage,
        },
        description: 'JerseyTZ backend foundation metadata record',
      },
    });
    console.log(`✓ Seeded system_metadata baseline for stage="${stage}".`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error('Database seed failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
