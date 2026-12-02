import { createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import type { StorageRuntimeConfig } from '../../../config/storage.config.js';
import type {
  ObjectStoragePort,
  StoredObjectMetadata,
  UploadAuthorizationGrant,
} from './object-storage.port.js';

export class IsolatedLocalObjectStorageAdapter implements ObjectStoragePort {
  readonly providerName = 'local-test' as const;
  private readonly rootDir: string;

  constructor(private readonly cfg: StorageRuntimeConfig) {
    if (cfg.stage === 'production' || cfg.stage === 'staging') {
      throw new Error('IsolatedLocalObjectStorageAdapter is forbidden in staging/production.');
    }
    this.rootDir = resolve(cfg.localMediaStorageDir);
    mkdirSync(this.rootDir, { recursive: true });
  }

  private resolveSafePath(storageKey: string): string {
    if (
      !storageKey ||
      storageKey.includes('..') ||
      storageKey.includes('\0') ||
      storageKey.startsWith('/')
    ) {
      throw new Error('Unsafe storage key rejected.');
    }
    const candidate = resolve(this.rootDir, storageKey);
    if (!candidate.startsWith(`${this.rootDir}${sep}`)) {
      throw new Error('Path traversal in storage key rejected.');
    }
    return candidate;
  }

  signTunnelAuthorization(input: {
    uploadId: string;
    storageKey: string;
    expiresEpochMs: number;
    rawToken: string;
  }): string {
    const payload = `${input.uploadId}:${input.storageKey}:${input.expiresEpochMs}:${input.rawToken}`;
    return createHmac('sha256', this.cfg.uploadSigningSecret).update(payload).digest('hex');
  }

  verifyTunnelAuthorization(input: {
    uploadId: string;
    storageKey: string;
    expiresEpochMs: number;
    rawToken: string;
    signature: string;
  }): boolean {
    if (!Number.isSafeInteger(input.expiresEpochMs) || input.expiresEpochMs <= Date.now()) {
      return false;
    }
    const expected = this.signTunnelAuthorization({
      uploadId: input.uploadId,
      storageKey: input.storageKey,
      expiresEpochMs: input.expiresEpochMs,
      rawToken: input.rawToken,
    });
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(input.signature, 'utf8');
    if (expectedBuf.byteLength !== actualBuf.byteLength) return false;
    return timingSafeEqual(expectedBuf, actualBuf);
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
    const expiresEpochMs = expiresAt.getTime();
    const sig = this.signTunnelAuthorization({
      uploadId: input.uploadId,
      storageKey: input.storageKey,
      expiresEpochMs,
      rawToken: input.rawToken,
    });
    const params = new URLSearchParams({
      token: input.rawToken,
      expires: String(expiresEpochMs),
      sig,
    });
    return {
      uploadUrl: `${this.cfg.apiPublicBaseUrl}/media/uploads/${encodeURIComponent(input.uploadId)}/content?${params.toString()}`,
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
    const target = this.resolveSafePath(input.storageKey);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, input.body);
    writeFileSync(
      `${target}.meta.json`,
      JSON.stringify({
        contentType: input.contentType,
        byteSize: input.body.byteLength,
        cacheControl: input.cacheControl ?? null,
      }),
      'utf8',
    );
  }

  async headObject(storageKey: string): Promise<StoredObjectMetadata> {
    const target = this.resolveSafePath(storageKey);
    if (!existsSync(target)) {
      return { exists: false, byteSize: 0 };
    }
    const st = statSync(target);
    let contentType: string | undefined;
    const metaPath = `${target}.meta.json`;
    if (existsSync(metaPath)) {
      try {
        const parsed = JSON.parse(readFileSync(metaPath, 'utf8')) as { contentType?: string };
        contentType = parsed.contentType;
      } catch {
        // Ignore corrupted sidecar metadata
      }
    }
    return {
      exists: true,
      byteSize: st.size,
      contentType,
    };
  }

  async getObjectBuffer(storageKey: string, maxBytes?: number): Promise<Buffer | null> {
    const target = this.resolveSafePath(storageKey);
    if (!existsSync(target)) return null;
    const st = statSync(target);
    if (maxBytes !== undefined && st.size > maxBytes) {
      throw new Error(`Stored object exceeds maximum byte limit (${maxBytes}).`);
    }
    return readFileSync(target);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const target = this.resolveSafePath(storageKey);
    rmSync(target, { force: true });
    rmSync(`${target}.meta.json`, { force: true });
  }

  resolvePublicUrl(_storageKey: string, publicLookupKey: string): string {
    return `/catalogue-media/${encodeURIComponent(publicLookupKey)}`;
  }
}
