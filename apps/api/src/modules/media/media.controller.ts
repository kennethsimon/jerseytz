import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import type { RequestWithCorrelation } from '../../common/middleware/request-correlation.middleware.js';
import {
  CurrentStaff,
  RequireAnyPermission,
  RequirePermissions,
} from '../permissions/auth.decorators.js';
import type { ResolvedAuthenticatedStaff } from '../sessions/staff-session.service.js';
import {
  CompleteMediaUploadDto,
  InitiateMediaUploadDto,
  InitiateMediaUploadResponseDto,
  ListMediaAssetsQueryDto,
  MediaAssetResponseDto,
  UpdateMediaAssetDto,
} from './media.dto.js';
import { MediaService } from './media.service.js';

@ApiTags('Admin Media Library')
@ApiCookieAuth('staffSessionCookie')
@Controller('admin/media')
export class AdminMediaController {
  constructor(@Inject(MediaService) private readonly mediaService: MediaService) {}

  @Get()
  @RequireAnyPermission('cms.read', 'products.read')
  @ApiOperation({ summary: 'List media assets with search, category, status, and usage filters' })
  async listMedia(@Query() query: ListMediaAssetsQueryDto) {
    return this.mediaService.listAssets(query);
  }

  @Get(':id')
  @RequireAnyPermission('cms.read', 'products.read')
  @ApiOperation({ summary: 'Get media asset metadata and active catalogue usage references' })
  @ApiResponse({ status: 200, type: MediaAssetResponseDto })
  async getMedia(@Param('id', ParseUUIDPipe) id: string): Promise<MediaAssetResponseDto> {
    return this.mediaService.getAssetById(id);
  }

  @Post('uploads')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @RequireAnyPermission('media.upload', 'products.create', 'products.update')
  @ApiOperation({ summary: 'Initiate a short-lived signed media upload authorization' })
  @ApiResponse({ status: 201, type: InitiateMediaUploadResponseDto })
  async initiateUpload(
    @Body() dto: InitiateMediaUploadDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<InitiateMediaUploadResponseDto> {
    return this.mediaService.initiateUpload(dto, auth.staff, req.correlationId, req.ip);
  }

  @Post('uploads/:id/complete')
  @HttpCode(HttpStatus.OK)
  @RequireAnyPermission('media.upload', 'products.create', 'products.update')
  @ApiOperation({
    summary:
      'Complete a pending upload, verify binary signature & dimensions, strip EXIF, and generate derivatives',
  })
  @ApiResponse({ status: 200, type: MediaAssetResponseDto })
  async completeUpload(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteMediaUploadDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaService.completeUpload(id, dto, auth.staff, req.correlationId, req.ip);
  }

  @Patch(':id')
  @RequireAnyPermission('media.upload', 'cms.edit', 'products.update')
  @ApiOperation({ summary: 'Update media asset alt text or category' })
  @ApiResponse({ status: 200, type: MediaAssetResponseDto })
  async updateMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMediaAssetDto,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaService.updateAsset(id, dto, auth.staff, req.correlationId);
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  @RequireAnyPermission('media.upload', 'products.update')
  @ApiOperation({ summary: 'Retry failed media derivative processing' })
  @ApiResponse({ status: 200, type: MediaAssetResponseDto })
  async retryMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaService.retryProcessing(id, auth.staff, req.correlationId);
  }

  @Delete(':id')
  @RequirePermissions('media.delete')
  @ApiOperation({ summary: 'Archive/delete an unreferenced media asset (blocks when in use)' })
  async deleteMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() auth: ResolvedAuthenticatedStaff,
    @Req() req: Request & RequestWithCorrelation,
  ) {
    return this.mediaService.deleteAsset(id, auth.staff, req.correlationId, req.ip);
  }

  @Post('cleanup-orphans')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('media.delete')
  @ApiOperation({ summary: 'Sweep and purge expired pending media upload sessions' })
  async cleanupOrphans() {
    return this.mediaService.cleanupOrphanUploads();
  }
}

@ApiTags('Public Media Delivery')
@Controller('media')
export class PublicMediaController {
  constructor(@Inject(MediaService) private readonly mediaService: MediaService) {}

  @Put('uploads/:id/content')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Signed upload tunnel for local/test object storage (production uploads directly to Cloudflare R2)',
  })
  async putUploadContent(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('token') token: string,
    @Query('expires') expires: string,
    @Query('sig') sig: string,
    @Req() req: Request,
  ) {
    if (!token || !expires || !sig) {
      throw new ApplicationException({
        status: HttpStatus.FORBIDDEN,
        code: 'MISSING_UPLOAD_SIGNATURE',
        message: 'Signed upload query parameters are required.',
      });
    }

    const hardStreamCeiling = 55 * 1024 * 1024;
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    if (Buffer.isBuffer(req.body)) {
      receivedBytes = req.body.byteLength;
      if (receivedBytes > hardStreamCeiling) {
        throw new ApplicationException({
          status: HttpStatus.PAYLOAD_TOO_LARGE,
          code: 'MEDIA_FILE_TOO_LARGE',
          message: 'Uploaded payload exceeds maximum allowed size.',
        });
      }
      chunks.push(req.body);
    } else {
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
        receivedBytes += buf.byteLength;
        if (receivedBytes > hardStreamCeiling) {
          throw new ApplicationException({
            status: HttpStatus.PAYLOAD_TOO_LARGE,
            code: 'MEDIA_FILE_TOO_LARGE',
            message: 'Uploaded payload exceeds maximum allowed size.',
          });
        }
        chunks.push(buf);
      }
    }
    const body = Buffer.concat(chunks);

    return this.mediaService.receiveLocalTunnelUpload({
      uploadId: id,
      token,
      expiresRaw: expires,
      signature: sig,
      contentTypeHeader: req.headers['content-type'],
      body,
    });
  }

  @Get('public/:key')
  @Public()
  @ApiOperation({
    summary: 'Retrieve a verified ready public media asset with immutable cache headers',
  })
  async getPublicMedia(
    @Param('key') key: string,
    @Query('variant') variant: string | undefined,
    @Res() res: Response,
  ) {
    const safeVariant =
      variant === 'thumb' || variant === 'card' || variant === 'detail' ? variant : undefined;
    const resolved = await this.mediaService.resolvePublicMediaBinary(key, safeVariant);

    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (resolved.isSvg) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      );
      res.setHeader('Content-Disposition', 'inline');
    }
    res.status(HttpStatus.OK).send(resolved.buffer);
  }
}
