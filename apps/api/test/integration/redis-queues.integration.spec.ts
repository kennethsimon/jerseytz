import 'reflect-metadata';
import { getQueueToken } from '@nestjs/bullmq';
import { Test, type TestingModule } from '@nestjs/testing';
import { QueueEvents, type Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { AppModule } from '../../src/app.module.js';
import {
  QUEUE_NAMES,
  type SystemVerificationJobPayload,
  type SystemVerificationJobResult,
} from '../../src/infrastructure/queues/queue.constants.js';
import { RedisService } from '../../src/infrastructure/redis/redis.service.js';
import { startIsolatedTestRedis, type IsolatedRedisHandle } from '../helpers/ephemeral-redis.js';

describe('Redis & BullMQ background job integration suite (real Redis)', () => {
  let redisHandle: IsolatedRedisHandle;
  let moduleRef: TestingModule;
  let redisService: RedisService;
  let verificationQueue: Queue<SystemVerificationJobPayload, SystemVerificationJobResult>;
  let queueEvents: QueueEvents;

  beforeAll(async () => {
    redisHandle = await startIsolatedTestRedis();

    moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.create({
          enableVerificationWorker: true,
          env: {
            NODE_ENV: 'test',
            JERSEYTZ_ENV: 'test',
            DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:5432/jerseytz',
            REDIS_URL: redisHandle.redisUrl,
            REDIS_KEY_PREFIX: redisHandle.keyPrefix,
            LOG_LEVEL: 'silent',
          },
        }),
      ],
    }).compile();

    await moduleRef.init();

    redisService = moduleRef.get(RedisService);
    verificationQueue = moduleRef.get(getQueueToken(QUEUE_NAMES.SYSTEM_VERIFICATION));

    const parsed = new URL(redisHandle.redisUrl);
    queueEvents = new QueueEvents(QUEUE_NAMES.SYSTEM_VERIFICATION, {
      prefix: redisHandle.keyPrefix.replace(/:$/, ''),
      connection: {
        host: parsed.hostname,
        port: Number(parsed.port || 6379),
        maxRetriesPerRequest: null,
      },
    });
    await queueEvents.waitUntilReady();
  }, 30_000);

  afterAll(async () => {
    if (queueEvents) {
      await queueEvents.close();
    }
    if (moduleRef) {
      await moduleRef.close();
    }
    if (redisHandle) {
      await redisHandle.cleanup();
    }
  }, 30_000);

  it('verifies Redis connectivity, environment key-prefix isolation, TTL expiration, and atomic Lua rate-limit increments', async () => {
    expect(await redisService.ping()).toBe(true);
    expect(redisService.getKeyPrefix()).toBe(redisHandle.keyPrefix);

    await redisService.setWithTtl('ephemeral-probe', 'active', 2);
    expect(await redisService.get('ephemeral-probe')).toBe('active');
    expect(await redisService.ttlSeconds('ephemeral-probe')).toBeGreaterThan(0);

    // Verify raw Redis stores key strictly under the isolated environment prefix
    const rawInspector = new Redis(redisHandle.redisUrl);
    try {
      expect(await rawInspector.get('ephemeral-probe')).toBeNull();
      expect(await rawInspector.get(`${redisHandle.keyPrefix}ephemeral-probe`)).toBe('active');
    } finally {
      await rawInspector.quit();
    }

    const hit1 = await redisService.incrementRateLimitWindow('client-ip-1', 5000);
    const hit2 = await redisService.incrementRateLimitWindow('client-ip-1', 5000);
    expect(hit1.totalHits).toBe(1);
    expect(hit2.totalHits).toBe(2);
    expect(hit2.timeToExpireMs).toBeGreaterThan(0);
  });

  it('enqueues and processes a BullMQ job end-to-end with correlation ID preservation', async () => {
    const job = await verificationQueue.add('echo-test', {
      correlationId: 'req_queue_echo_01',
      operation: 'echo',
    });

    const result = (await job.waitUntilFinished(
      queueEvents,
      10_000,
    )) as SystemVerificationJobResult;
    expect(result.correlationId).toBe('req_queue_echo_01');
    expect(result.attemptsMade).toBe(1);
    expect(result.processedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('retries transient worker failures with exponential backoff and succeeds on subsequent attempt', async () => {
    const job = await verificationQueue.add(
      'transient-retry-test',
      {
        correlationId: 'req_queue_retry_02',
        operation: 'fail-transient',
        failTimesBeforeSuccess: 2,
      },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 50 },
      },
    );

    const result = (await job.waitUntilFinished(
      queueEvents,
      10_000,
    )) as SystemVerificationJobResult;
    expect(result.correlationId).toBe('req_queue_retry_02');
    expect(result.attemptsMade).toBe(3);
  });

  it('marks unrecoverable jobs as failed immediately without exhausting retry attempts', async () => {
    const job = await verificationQueue.add(
      'permanent-failure-test',
      {
        correlationId: 'req_queue_fail_03',
        operation: 'fail-permanent',
      },
      {
        attempts: 3,
        backoff: { type: 'fixed', delay: 50 },
      },
    );

    await expect(job.waitUntilFinished(queueEvents, 10_000)).rejects.toThrow(
      /Simulated permanent job failure/,
    );

    const refreshed = await verificationQueue.getJob(job.id!);
    expect(await refreshed?.getState()).toBe('failed');
    expect(refreshed?.attemptsMade).toBe(1);
  });
});
