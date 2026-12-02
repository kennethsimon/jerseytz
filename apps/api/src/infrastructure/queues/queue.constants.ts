import type { DefaultJobOptions } from 'bullmq';

/**
 * Canonical queue names for JerseyTZ background processing.
 */
export const QUEUE_NAMES = {
  SYSTEM_VERIFICATION: 'system-verification',
  MEDIA_PROCESSING: 'media-processing',
  INVENTORY_RESERVATION_EXPIRY: 'inventory-reservation-expiry',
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

export interface MediaProcessingJobPayload {
  mediaAssetId: string;
  requestId?: string;
}

export interface ReservationExpiryJobPayload {
  reservationId: string;
}
