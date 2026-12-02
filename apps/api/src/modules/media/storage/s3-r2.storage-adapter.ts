import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { StorageRuntimeConfig } from '../../../config/storage.config.js';
import type {
  ObjectStoragePort,
  StoredObjectMetadata,
  UploadAuthorizationGrant,
} from './object-storage.port.js';

export class S3R2StorageAdapter implements ObjectStoragePort {
  readonly providerName: 'r2' | 'local-s3';
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl?: string;

  constructor(private readonly cfg: StorageRuntimeConfig) {
    if (cfg.provider !== 'r2' && cfg.provider !== 'local-s3') {
      throw new Error(`S3R2StorageAdapter cannot initialize with provider="${cfg.provider}".`);
    }
    if (!cfg.r2EndpointUrl || !cfg.r2AccessKeyId || !cfg.r2SecretAccessKey || !cfg.r2BucketName) {
      throw new Error('Incomplete S3/R2 storage configuration.');
    }
    this.providerName = cfg.provider;
    this.bucket = cfg.r2BucketName;
    this.publicBaseUrl = cfg.r2PublicBaseUrl;
    this.client = new S3Client({
      region: cfg.provider === 'r2' ? 'auto' : 'us-east-1',
      endpoint: cfg.r2EndpointUrl,
      forcePathStyle: cfg.provider === 'local-s3',
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: cfg.r2AccessKeyId,
        secretAccessKey: cfg.r2SecretAccessKey,
      },
    });
  }

  async createUploadAuthorization(input: {
    uploadId: string;
    storageKey: string;
    contentType: string;
    maxBytes: number;
    expiresInSeconds: number;
    rawToken: string;
  }): Promise<UploadAuthorizationGrant> {
    const expiresAt = new Date(Date.now() + input.expiresInSeconds * 1000);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: input.storageKey,
      ContentType: input.contentType,
    });
    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: input.expiresInSeconds,
      signableHeaders: new Set(['content-type']),
    });
    return {
      uploadUrl,
      method: 'PUT',
      headers: {
        'Content-Type': input.contentType,
      },
      expiresAt,
    };
  }

  async putObject(input: {
    storageKey: string;
    body: Buffer;
    contentType: string;
    cacheControl?: string;
  }): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.storageKey,
        Body: input.body,
        ContentType: input.contentType,
        ...(input.cacheControl ? { CacheControl: input.cacheControl } : {}),
      }),
    );
  }

  async headObject(storageKey: string): Promise<StoredObjectMetadata> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        }),
      );
      return {
        exists: true,
        byteSize: Number(head.ContentLength ?? 0),
        contentType: head.ContentType,
        etag: head.ETag,
      };
    } catch (error: unknown) {
      const code = (error as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
      const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata
        ?.httpStatusCode;
      if (code === 'NotFound' || code === 'NoSuchKey' || status === 404) {
        return { exists: false, byteSize: 0 };
      }
      throw error;
    }
  }

  async getObjectBuffer(storageKey: string, maxBytes?: number): Promise<Buffer | null> {
    try {
      const out = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        }),
      );
      if (!out.Body) return null;
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of out.Body as AsyncIterable<Uint8Array>) {
        total += chunk.byteLength;
        if (maxBytes !== undefined && total > maxBytes) {
          throw new Error(`Stored object exceeds maximum byte limit (${maxBytes}).`);
        }
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    } catch (error: unknown) {
      const code = (error as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
      const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata
        ?.httpStatusCode;
      if (code === 'NotFound' || code === 'NoSuchKey' || status === 404) {
        return null;
      }
      throw error;
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      }),
    );
  }

  resolvePublicUrl(storageKey: string, publicLookupKey: string): string {
    if (this.publicBaseUrl && storageKey.startsWith('public/')) {
      return `${this.publicBaseUrl}/${storageKey}`;
    }
    return `/catalogue-media/${encodeURIComponent(publicLookupKey)}`;
  }
}
