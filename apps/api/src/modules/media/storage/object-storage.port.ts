export const OBJECT_STORAGE_PORT = Symbol('OBJECT_STORAGE_PORT');

export interface UploadAuthorizationGrant {
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface StoredObjectMetadata {
  exists: boolean;
  byteSize: number;
  contentType?: string;
  etag?: string;
}

export interface ObjectStoragePort {
  readonly providerName: 'r2' | 'local-s3' | 'local-test';

  createUploadAuthorization(input: {
    uploadId: string;
    storageKey: string;
    contentType: string;
    maxBytes: number;
    expiresInSeconds: number;
    rawToken: string;
  }): Promise<UploadAuthorizationGrant>;

  putObject(input: {
    storageKey: string;
    body: Buffer;
    contentType: string;
    cacheControl?: string;
  }): Promise<void>;

  headObject(storageKey: string): Promise<StoredObjectMetadata>;

  getObjectBuffer(storageKey: string, maxBytes?: number): Promise<Buffer | null>;

  deleteObject(storageKey: string): Promise<void>;

  resolvePublicUrl(storageKey: string, publicLookupKey: string): string;
}
