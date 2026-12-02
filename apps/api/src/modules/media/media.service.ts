import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { MediaAsset } from '@prisma/client';
import type { Queue } from 'bullmq';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { storageConfig, type StorageRuntimeConfig } from '../../config/storage.config.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  QUEUE_NAMES,
  type MediaProcessingJobPayload,
} from '../../infrastructure/queues/queue.constants.js';
import { SecurityAuditService } from '../security-audit/security-audit.service.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import { MediaValidationService } from './media-validation.service.js';
import type {
  CompleteMediaUploadDto,
  InitiateMediaUploadDto,
  InitiateMediaUploadResponseDto,
  ListMediaAssetsQueryDto,
  MediaAssetResponseDto,
  MediaUsageReferenceDto,
  UpdateMediaAssetDto,
} from './media.dto.js';
import { IsolatedLocalObjectStorageAdapter } from './storage/local-test.storage-adapter.js';
import { OBJECT_STORAGE_PORT, type ObjectStoragePort } from './storage/object-storage.port.js';

interface StoredVariantRecord {
  storageKey: string;
  width: number;
  height: number;
  byteSize: number;
  mimeType: string;
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(storageConfig.KEY)
    private readonly cfg: StorageRuntimeConfig,
    @Inject(OBJECT_STORAGE_PORT)
    private readonly storage: ObjectStoragePort,
    @Inject(MediaValidationService)
    private readonly validation: MediaValidationService,
    @Inject(SecurityAuditService) private readonly audit: SecurityAuditService,
    @Optional()
    @InjectQueue(QUEUE_NAMES.MEDIA_PROCESSING)
    private readonly mediaQueue?: Queue<MediaProcessingJobPayload>,
  ) {}

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  async initiateUpload(
    dto: InitiateMediaUploadDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
    ipAddress?: string,
  ): Promise<InitiateMediaUploadResponseDto> {
    if (dto.byteSize > this.cfg.maxImageSizeBytes) {
      throw new ApplicationException({
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        code: 'MEDIA_DECLARED_SIZE_TOO_LARGE',
        message: `Declared file size (${dto.byteSize} bytes) exceeds maximum allowed image size (${this.cfg.maxImageSizeBytes} bytes).`,
      });
    }

    const uploadId = randomUUID();
    const rawToken = randomBytes(32).toString('hex');
    const tokenDigest = this.hashToken(rawToken);
    const category = dto.category ?? 'products';
    const quarantineKey = `uploads/pending/${uploadId}/${randomBytes(8).toString('hex')}`;

    const grant = await this.storage.createUploadAuthorization({
      uploadId,
      storageKey: quarantineKey,
      contentType: dto.contentType,
      maxBytes: this.cfg.maxImageSizeBytes,
      expiresInSeconds: this.cfg.uploadExpirationSeconds,
      rawToken,
    });

    await this.prisma.mediaUpload.create({
      data: {
        id: uploadId,
        storageProvider: this.storage.providerName,
        storageKey: quarantineKey,
        originalFilename: dto.filename.trim().slice(0, 255),
        declaredMimeType: dto.contentType,
        declaredByteSize: dto.byteSize,
        category,
        altText: (dto.altText ?? '').trim(),
        tokenDigest,
        status: 'pending',
        initiatedByStaffId: staff.id,
        expiresAt: grant.expiresAt,
      },
    });

    await this.audit.record({
      eventType: 'media.upload_initiated',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'media_upload',
      targetId: uploadId,
      targetLabel: dto.filename,
      description: `Initiated media upload (${dto.contentType}, ${dto.byteSize} bytes)`,
      outcome: 'success',
      requestId,
      ipAddress,
      metadata: {
        category,
        declaredMimeType: dto.contentType,
        declaredByteSize: dto.byteSize,
        storageProvider: this.storage.providerName,
      },
    });

    return {
      uploadId,
      uploadUrl: grant.uploadUrl,
      method: grant.method,
      headers: grant.headers,
      expiresAt: grant.expiresAt.toISOString(),
      maxBytes: this.cfg.maxImageSizeBytes,
    };
  }

  async receiveLocalTunnelUpload(input: {
    uploadId: string;
    token: string;
    expiresRaw: string;
    signature: string;
    contentTypeHeader?: string;
    body: Buffer;
  }): Promise<{ uploadedBytes: number }> {
    if (!(this.storage instanceof IsolatedLocalObjectStorageAdapter)) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'UPLOAD_TUNNEL_DISABLED',
        message: 'Direct upload tunnel is only active for isolated local test storage.',
      });
    }

    const upload = await this.prisma.mediaUpload.findUnique({
      where: { id: input.uploadId },
    });
    if (!upload || upload.status !== 'pending') {
      throw new ApplicationException({
        status: HttpStatus.GONE,
        code: 'UPLOAD_NOT_PENDING',
        message: 'Upload session is no longer active.',
      });
    }

    const expiresEpochMs = Number(input.expiresRaw);
    if (
      upload.expiresAt.getTime() <= Date.now() ||
      this.hashToken(input.token) !== upload.tokenDigest ||
      !this.storage.verifyTunnelAuthorization({
        uploadId: upload.id,
        storageKey: upload.storageKey,
        expiresEpochMs,
        rawToken: input.token,
        signature: input.signature,
      })
    ) {
      await this.prisma.mediaUpload.updateMany({
        where: { id: upload.id, status: 'pending', expiresAt: { lte: new Date() } },
        data: { status: 'expired' },
      });
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'UPLOAD_AUTHORIZATION_INVALID_OR_EXPIRED',
        message: 'Upload authorization token is invalid or has expired.',
      });
    }

    if (input.body.byteLength === 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_EMPTY_FILE',
        message: 'Upload payload cannot be empty.',
      });
    }

    if (input.body.byteLength > this.cfg.maxImageSizeBytes) {
      throw new ApplicationException({
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        code: 'MEDIA_FILE_TOO_LARGE',
        message: `Uploaded payload (${input.body.byteLength} bytes) exceeds maximum allowed size (${this.cfg.maxImageSizeBytes} bytes).`,
      });
    }

    await this.storage.putObject({
      storageKey: upload.storageKey,
      body: input.body,
      contentType: input.contentTypeHeader || upload.declaredMimeType,
    });

    return { uploadedBytes: input.body.byteLength };
  }

  async completeUpload(
    uploadId: string,
    dto: CompleteMediaUploadDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
    ipAddress?: string,
  ): Promise<MediaAssetResponseDto> {
    const upload = await this.prisma.mediaUpload.findUnique({
      where: { id: uploadId },
      include: { mediaAsset: true },
    });

    if (!upload) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_UPLOAD_NOT_FOUND',
        message: 'Media upload record not found.',
      });
    }

    // Restrict completion to initiating actor unless Owner or Administrator
    const isAdminOrOwner =
      staff.isOwner ||
      staff.primaryRoleId === 'role-owner' ||
      staff.primaryRoleId === 'role-admin' ||
      staff.additionalRoleIds.includes('role-admin');
    if (upload.initiatedByStaffId && upload.initiatedByStaffId !== staff.id && !isAdminOrOwner) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MEDIA_UPLOAD_ACTOR_MISMATCH',
        message: 'Only the staff member who initiated the upload may complete it.',
      });
    }

    if (upload.status === 'completed' && upload.mediaAsset) {
      return this.formatAssetResponse(upload.mediaAsset);
    }

    if (upload.status === 'rejected') {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_UPLOAD_REJECTED',
        message: upload.rejectionReason ?? 'Upload was previously rejected.',
      });
    }

    if (upload.status === 'expired' || upload.expiresAt.getTime() <= Date.now()) {
      await this.prisma.mediaUpload.update({
        where: { id: upload.id },
        data: { status: 'expired' },
      });
      await this.storage.deleteObject(upload.storageKey).catch(() => undefined);
      throw new ApplicationException({
        status: HttpStatus.GONE,
        code: 'MEDIA_UPLOAD_EXPIRED',
        message: 'Upload authorization expired before completion.',
      });
    }

    const head = await this.storage.headObject(upload.storageKey);
    if (!head.exists) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_OBJECT_NOT_UPLOADED',
        message: 'Target object was not found in storage. Upload file contents before completing.',
      });
    }

    if (head.byteSize > this.cfg.maxImageSizeBytes) {
      await this.storage.deleteObject(upload.storageKey).catch(() => undefined);
      await this.prisma.mediaUpload.update({
        where: { id: upload.id },
        data: { status: 'rejected', rejectionReason: 'Exceeded maximum image size ceiling.' },
      });
      throw new ApplicationException({
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        code: 'MEDIA_FILE_TOO_LARGE',
        message: `Uploaded object (${head.byteSize} bytes) exceeds maximum allowed size (${this.cfg.maxImageSizeBytes} bytes).`,
      });
    }

    const rawBuffer = await this.storage.getObjectBuffer(
      upload.storageKey,
      this.cfg.maxImageSizeBytes,
    );
    if (!rawBuffer) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_OBJECT_NOT_UPLOADED',
        message: 'Uploaded object could not be retrieved for inspection.',
      });
    }

    let inspected;
    try {
      inspected = await this.validation.validateAndSanitizeImage(
        rawBuffer,
        this.cfg.maxImageSizeBytes,
        upload.declaredMimeType,
      );
    } catch (error) {
      await this.storage.deleteObject(upload.storageKey).catch(() => undefined);
      const reason = error instanceof Error ? error.message : 'Invalid media file';
      await this.prisma.mediaUpload.update({
        where: { id: upload.id },
        data: { status: 'rejected', rejectionReason: reason.slice(0, 500) },
      });
      throw error;
    }

    const assetId = randomUUID();
    const publicLookupKey = `${assetId}.${inspected.extension}`;
    const finalStorageKey = `public/${upload.category}/${assetId}/original.${inspected.extension}`;

    await this.storage.putObject({
      storageKey: finalStorageKey,
      body: inspected.sanitizedOriginalBuffer,
      contentType: inspected.mimeType,
      cacheControl: 'public, max-age=31536000, immutable',
    });
    const altText = (dto.altText ?? upload.altText ?? '').trim();
    const createdAsset = await this.prisma
      .executeTransaction(async tx => {
        const claimed = await tx.mediaUpload.updateMany({
          where: { id: upload.id, status: 'pending', expiresAt: { gt: new Date() } },
          data: { status: 'completed', completedAt: new Date() },
        });
        if (!claimed.count) return null;
        const asset = await tx.mediaAsset.create({
          data: {
            id: assetId,
            storageProvider: this.storage.providerName,
            storageKey: finalStorageKey,
            publicPath: publicLookupKey,
            originalFilename: upload.originalFilename,
            mimeType: inspected.mimeType,
            byteSize: inspected.byteSize,
            width: inspected.width,
            height: inspected.height,
            sha256Checksum: inspected.sha256Checksum,
            altText,
            category: upload.category,
            status: 'processing',
            createdByStaffId: staff.id,
          },
        });
        await tx.mediaUpload.update({
          where: { id: upload.id },
          data: {
            status: 'completed',
            mediaAssetId: asset.id,
            completedAt: new Date(),
          },
        });
        return asset;
      })
      .catch(async error => {
        await this.storage.deleteObject(finalStorageKey).catch(() => undefined);
        throw error;
      });
    if (!createdAsset) {
      await this.storage.deleteObject(finalStorageKey).catch(() => undefined);
      const completed = await this.prisma.mediaUpload.findUnique({
        where: { id: upload.id },
        include: { mediaAsset: true },
      });
      if (completed?.mediaAsset) return this.formatAssetResponse(completed.mediaAsset);
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'MEDIA_UPLOAD_STATE_CHANGED',
        message: 'The media upload state changed. Request a new upload.',
      });
    }
    await this.storage.deleteObject(upload.storageKey).catch(() => undefined);

    const awaitProcessing = dto.awaitProcessing !== false;
    let queued = false;
    if (this.mediaQueue && !awaitProcessing) {
      queued = await this.mediaQueue
        .add(
          'process-derivatives',
          { mediaAssetId: createdAsset.id, requestId },
          { jobId: `media-process-${createdAsset.id}` },
        )
        .then(() => true)
        .catch(err => {
          this.logger.warn(
            `Failed to enqueue BullMQ media derivative job for ${createdAsset.id}; falling back inline: ${String(err)}`,
          );
          return false;
        });
    }

    let finalAsset = createdAsset;
    if (!queued) {
      finalAsset = await this.processAssetDerivatives(createdAsset.id);
    }

    await this.audit.record({
      eventType: 'media.uploaded',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'media_asset',
      targetId: finalAsset.id,
      targetLabel: finalAsset.originalFilename,
      description: `Uploaded and validated media asset "${finalAsset.originalFilename}"`,
      outcome: 'success',
      requestId,
      ipAddress,
      metadata: {
        mimeType: finalAsset.mimeType,
        byteSize: finalAsset.byteSize,
        width: finalAsset.width,
        height: finalAsset.height,
        category: finalAsset.category,
      },
    });

    return this.formatAssetResponse(finalAsset);
  }

  /**
   * Idempotent derivative processor: safe to execute multiple times from BullMQ retries
   * or inline upload completion without creating duplicate records or corrupting ready assets.
   */
  async processAssetDerivatives(mediaAssetId: string): Promise<MediaAsset> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: mediaAssetId },
    });
    if (!asset) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_NOT_FOUND',
        message: `Media asset ${mediaAssetId} not found.`,
      });
    }
    if (asset.status === 'archived') {
      return asset;
    }
    if (
      asset.status === 'ready' &&
      (asset.mimeType === 'image/svg+xml' ||
        asset.storageProvider === 'static-migrated' ||
        Object.keys((asset.variantsJson as Record<string, unknown>) ?? {}).length > 0)
    ) {
      return asset;
    }

    try {
      if (asset.storageProvider === 'static-migrated') {
        return await this.prisma.mediaAsset.update({
          where: { id: asset.id },
          data: { status: 'ready', processingError: null },
        });
      }

      const originalBuffer = await this.storage.getObjectBuffer(
        asset.storageKey,
        this.cfg.maxImageSizeBytes,
      );
      if (!originalBuffer) {
        throw new Error(`Original object missing at key "${asset.storageKey}".`);
      }

      const derivatives = await this.validation.generateResponsiveDerivatives(originalBuffer);

      const variantsMap: Record<string, StoredVariantRecord> = {};
      for (const variant of derivatives) {
        const variantStorageKey = `public/${asset.category}/${asset.id}/${variant.name}.webp`;
        await this.storage.putObject({
          storageKey: variantStorageKey,
          body: variant.buffer,
          contentType: variant.mimeType,
          cacheControl: 'public, max-age=31536000, immutable',
        });
        variantsMap[variant.name] = {
          storageKey: variantStorageKey,
          width: variant.width,
          height: variant.height,
          byteSize: variant.byteSize,
          mimeType: variant.mimeType,
        };
      }

      return await this.prisma.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: 'ready',
          processingError: null,
          variantsJson: variantsMap as unknown as object,
        },
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Media processing failed';
      await this.prisma.mediaAsset.update({
        where: { id: asset.id },
        data: {
          status: 'failed',
          processingError: msg.slice(0, 500),
        },
      });
      throw error;
    }
  }

  async retryProcessing(
    id: string,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ): Promise<MediaAssetResponseDto> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset || asset.status === 'archived') {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media asset not found.',
      });
    }

    await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { status: 'processing', processingError: null },
    });

    if (this.mediaQueue) {
      await this.mediaQueue
        .add(
          'process-derivatives',
          { mediaAssetId: asset.id, requestId },
          { jobId: `media-retry-${asset.id}-${Date.now()}` },
        )
        .catch(() => undefined);
    }

    const updated = await this.processAssetDerivatives(asset.id);
    await this.audit.record({
      eventType: 'media.processing_retried',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'media_asset',
      targetId: updated.id,
      targetLabel: updated.originalFilename,
      description: `Retried image processing for "${updated.originalFilename}"`,
      outcome: 'success',
      requestId,
    });
    return this.formatAssetResponse(updated);
  }

  async listAssets(query: ListMediaAssetsQueryDto): Promise<{
    items: MediaAssetResponseDto[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = query.page ?? 1;
    const pageSize = query.limit ?? 40;
    const search = query.q?.trim();

    const where = {
      status: query.status ?? { not: 'archived' as const },
      ...(query.category ? { category: query.category } : {}),
      ...(search
        ? {
            OR: [
              { originalFilename: { contains: search, mode: 'insensitive' as const } },
              { publicPath: { contains: search, mode: 'insensitive' as const } },
              { altText: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.mediaAsset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.mediaAsset.count({ where }),
    ]);

    const formatted = await Promise.all(rows.map(row => this.formatAssetResponse(row)));
    const filtered =
      query.usage === 'used'
        ? formatted.filter(item => item.usageCount > 0)
        : query.usage === 'unused'
          ? formatted.filter(item => item.usageCount === 0)
          : formatted;

    return {
      items: filtered,
      total: query.usage && query.usage !== 'all' ? filtered.length : total,
      page,
      pageSize,
    };
  }

  async getAssetById(id: string): Promise<MediaAssetResponseDto> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media asset not found.',
      });
    }
    return this.formatAssetResponse(asset);
  }

  async updateAsset(
    id: string,
    dto: UpdateMediaAssetDto,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
  ): Promise<MediaAssetResponseDto> {
    const existing = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!existing || existing.status === 'archived') {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media asset not found.',
      });
    }

    const updated = await this.prisma.mediaAsset.update({
      where: { id },
      data: {
        ...(dto.altText !== undefined ? { altText: dto.altText.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
      },
    });

    // Keep ProductMedia altText synchronized when asset had default empty altText
    if (dto.altText !== undefined) {
      await this.prisma.productMedia.updateMany({
        where: { mediaAssetId: id, altText: existing.altText },
        data: { altText: dto.altText.trim() },
      });
    }

    await this.audit.record({
      eventType: 'media.updated',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'media_asset',
      targetId: updated.id,
      targetLabel: updated.originalFilename,
      description: `Updated metadata on media asset "${updated.originalFilename}"`,
      outcome: 'success',
      requestId,
    });

    return this.formatAssetResponse(updated);
  }

  async inspectAssetUsage(asset: MediaAsset): Promise<MediaUsageReferenceDto[]> {
    const candidateKeys = [
      asset.publicPath,
      `/catalogue-media/${asset.publicPath}`,
      asset.storageKey,
    ].filter(Boolean);

    const [productRefs, teamRefs, leagueRefs, brandRefs, collectionRefs] = await Promise.all([
      this.prisma.productMedia.findMany({
        where: {
          OR: [{ mediaAssetId: asset.id }, { mediaKey: { in: candidateKeys } }],
          product: { status: { not: 'archived' } },
        },
        include: { product: { select: { id: true, name: true } } },
      }),
      this.prisma.team.findMany({
        where: {
          OR: [{ crestMediaId: asset.id }, { crestKey: { in: candidateKeys } }],
          status: { not: 'archived' },
        },
        select: { id: true, name: true },
      }),
      this.prisma.league.findMany({
        where: {
          OR: [{ logoMediaId: asset.id }, { logoKey: { in: candidateKeys } }],
          status: { not: 'archived' },
        },
        select: { id: true, name: true },
      }),
      this.prisma.brand.findMany({
        where: {
          OR: [{ logoMediaId: asset.id }, { logoKey: { in: candidateKeys } }],
          status: { not: 'archived' },
        },
        select: { id: true, name: true },
      }),
      this.prisma.collection.findMany({
        where: {
          OR: [{ coverMediaId: asset.id }, { coverKey: { in: candidateKeys } }],
          status: { not: 'archived' },
        },
        select: { id: true, name: true },
      }),
    ]);

    const refs: MediaUsageReferenceDto[] = [];
    const seenProducts = new Set<string>();
    for (const pm of productRefs) {
      if (!seenProducts.has(pm.product.id)) {
        seenProducts.add(pm.product.id);
        refs.push({ entityType: 'product', entityId: pm.product.id, label: pm.product.name });
      }
    }
    for (const t of teamRefs) {
      refs.push({ entityType: 'team', entityId: t.id, label: t.name });
    }
    for (const l of leagueRefs) {
      refs.push({ entityType: 'league', entityId: l.id, label: l.name });
    }
    for (const b of brandRefs) {
      refs.push({ entityType: 'brand', entityId: b.id, label: b.name });
    }
    for (const c of collectionRefs) {
      refs.push({ entityType: 'collection', entityId: c.id, label: c.name });
    }
    return refs;
  }

  async deleteAsset(
    id: string,
    staff: ResolvedAuthenticatedStaff['staff'],
    requestId?: string,
    ipAddress?: string,
  ): Promise<{ deleted: true; id: string }> {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset || asset.status === 'archived') {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media asset not found.',
      });
    }

    const usageReferences = await this.inspectAssetUsage(asset);
    if (usageReferences.length > 0) {
      throw new ApplicationException({
        status: HttpStatus.CONFLICT,
        code: 'MEDIA_IN_USE',
        message: `Cannot delete media asset "${asset.originalFilename}" while it is referenced by ${usageReferences.length} active catalogue record(s).`,
        details: usageReferences.map(reference => ({ message: JSON.stringify(reference) })),
      });
    }

    await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: {
        status: 'archived',
        archivedAt: new Date(),
      },
    });

    await this.audit.record({
      eventType: 'media.deleted',
      category: 'catalogue',
      actorType: 'staff',
      actorStaffId: staff.id,
      actorLabel: staff.email,
      actorRoleLabel: staff.primaryRoleName,
      targetType: 'media_asset',
      targetId: asset.id,
      targetLabel: asset.originalFilename,
      description: `Archived unused media asset "${asset.originalFilename}"`,
      outcome: 'success',
      requestId,
      ipAddress,
    });

    return { deleted: true, id: asset.id };
  }

  async cleanupOrphanUploads(now: Date = new Date()): Promise<{ expiredCount: number }> {
    const expiredUploads = await this.prisma.mediaUpload.findMany({
      where: {
        status: 'pending',
        expiresAt: { lte: now },
      },
      take: 200,
    });

    for (const upload of expiredUploads) {
      const expired = await this.prisma.mediaUpload.updateMany({
        where: { id: upload.id, status: 'pending', expiresAt: { lte: now } },
        data: { status: 'expired' },
      });
      if (expired.count) await this.storage.deleteObject(upload.storageKey).catch(() => undefined);
    }

    return { expiredCount: expiredUploads.length };
  }

  async resolvePublicMediaBinary(
    publicKey: string,
    variant?: 'thumb' | 'card' | 'detail',
  ): Promise<{
    buffer: Buffer;
    mimeType: string;
    isSvg: boolean;
  }> {
    const cleanKey = publicKey.trim();
    if (!cleanKey || cleanKey.includes('..') || cleanKey.includes('/')) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media asset not found.',
      });
    }

    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        publicPath: cleanKey,
        status: 'ready',
        archivedAt: null,
      },
    });

    if (!asset) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media asset not found or not published.',
      });
    }

    const variants = (asset.variantsJson ?? {}) as unknown as Record<string, StoredVariantRecord>;
    const selectedVariant = variant ? variants[variant] : undefined;
    const targetKey = selectedVariant?.storageKey ?? asset.storageKey;
    const targetMime = selectedVariant?.mimeType ?? asset.mimeType;

    const buffer = await this.storage.getObjectBuffer(targetKey, this.cfg.maxImageSizeBytes);
    if (!buffer) {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'MEDIA_OBJECT_MISSING',
        message: 'Stored media binary could not be located.',
      });
    }

    return {
      buffer,
      mimeType: targetMime,
      isSvg: targetMime === 'image/svg+xml',
    };
  }

  resolveTrustedPublicUrl(
    asset: Pick<MediaAsset, 'storageProvider' | 'storageKey' | 'publicPath'>,
  ): string {
    if (asset.storageProvider === 'static-migrated' && asset.publicPath.startsWith('/')) {
      return asset.publicPath;
    }
    return this.storage.resolvePublicUrl(asset.storageKey, asset.publicPath);
  }

  async formatAssetResponse(asset: MediaAsset): Promise<MediaAssetResponseDto> {
    const usageReferences = await this.inspectAssetUsage(asset);
    const variantsRaw = (asset.variantsJson ?? {}) as unknown as Record<
      string,
      StoredVariantRecord
    >;
    const variants: Record<
      string,
      { url: string; width: number; height: number; byteSize: number }
    > = {};
    const baseUrl = this.resolveTrustedPublicUrl(asset);

    for (const [name, v] of Object.entries(variantsRaw)) {
      if (!v) continue;
      const variantUrl =
        this.cfg.r2PublicBaseUrl && v.storageKey.startsWith('public/')
          ? `${this.cfg.r2PublicBaseUrl}/${v.storageKey}`
          : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}variant=${encodeURIComponent(name)}`;
      variants[name] = {
        url: variantUrl,
        width: v.width,
        height: v.height,
        byteSize: v.byteSize,
      };
    }

    const canonicalKey = asset.publicPath.startsWith('/') ? asset.publicPath : asset.publicPath;

    return {
      id: asset.id,
      storageProvider: asset.storageProvider,
      key: canonicalKey,
      url: baseUrl,
      originalFilename: asset.originalFilename,
      mimeType: asset.mimeType,
      byteSize: asset.byteSize,
      width: asset.width,
      height: asset.height,
      altText: asset.altText,
      category: asset.category,
      status: asset.status,
      processingError: asset.processingError,
      variants,
      usageReferences,
      usageCount: usageReferences.length,
      createdAt: asset.createdAt.toISOString(),
      updatedAt: asset.updatedAt.toISOString(),
    };
  }
}
