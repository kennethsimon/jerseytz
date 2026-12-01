import type { DefaultJobOptions } from 'bullmq';

/**
 * Canonical queue names for JerseyTZ background processing.
 * Only queues with an active processor are registered at runtime; future domain queues
 * are documented here to enforce consistent kebab-case naming across Phases 12.2–12.8.
 */
export const QUEUE_NAMES = {
  SYSTEM_VERIFICATION: 'system-verification',
  // Planned domain queues (introduced alongside their domain modules in Phases 12.2+):
  // NOTIFICATIONS_OUTBOX: 'notifications-outbox',
  // INVENTORY_RESERVATION_EXPIRY: 'inventory-reservation-expiry',
  // PAYMENTS_RECONCILIATION: 'payments-reconciliation',
  // MEDIA_PROCESSING: 'media-processing',
  // REPORTS_EXPORT: 'reports-export',
} as const;

export const DEFAULT_BULLMQ_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 250,
  },
  removeOnComplete: {
    age: 3600,
    count: 500,
  },
  removeOnFail: {
    age: 86_400,
    count: 1000,
  },
};

export interface SystemVerificationJobPayload {
  correlationId: string;
  operation: 'echo' | 'fail-transient' | 'fail-permanent';
  failTimesBeforeSuccess?: number;
}

export interface SystemVerificationJobResult {
  processedAt: string;
  correlationId: string;
  attemptsMade: number;
}
