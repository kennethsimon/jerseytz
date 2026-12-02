import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import sharp, { type Metadata } from 'sharp';
import { ApplicationException } from '../../common/exceptions/application.exception.js';

export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;
export type AllowedMediaMimeType = (typeof ALLOWED_MEDIA_MIME_TYPES)[number];

export const MAX_IMAGE_DIMENSION_PX = 8192;
export const MAX_IMAGE_TOTAL_PIXELS = 40_000_000;

export interface ValidatedMediaInspection {
  mimeType: AllowedMediaMimeType;
  extension: 'jpg' | 'png' | 'webp' | 'avif' | 'svg';
  byteSize: number;
  width: number | null;
  height: number | null;
  sha256Checksum: string;
  sanitizedOriginalBuffer: Buffer;
}

export interface GeneratedMediaVariantBuffer {
  name: 'thumb' | 'card' | 'detail';
  maxWidth: number;
  buffer: Buffer;
  width: number;
  height: number;
  byteSize: number;
  mimeType: 'image/webp';
}

export function detectMagicByteMimeType(
  buffer: Buffer,
): AllowedMediaMimeType | 'image/svg+xml' | null {
  if (buffer.byteLength < 12) {
    // Small SVG check
    const head = buffer.toString('utf8', 0, buffer.byteLength).trimStart();
    if (head.startsWith('<svg') || head.startsWith('<?xml')) {
      return 'image/svg+xml';
    }
    return null;
  }

  // Reject Windows PE / Linux ELF / shell scripts / HTML immediately
  if (
    (buffer[0] === 0x4d && buffer[1] === 0x5a) ||
    (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46)
  ) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }

  // AVIF: ....ftypavif / ftypavis / ftypmif1
  if (buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12);
    if (brand === 'avif' || brand === 'avis') {
      return 'image/avif';
    }
  }

  // SVG: XML/SVG text check
  const prefix = buffer.subarray(0, Math.min(buffer.byteLength, 1024)).toString('utf8').trimStart();
  if (
    (prefix.startsWith('<svg') || (prefix.startsWith('<?xml') && prefix.includes('<svg'))) &&
    !prefix.toLowerCase().startsWith('<!doctype html') &&
    !prefix.toLowerCase().startsWith('<html')
  ) {
    return 'image/svg+xml';
  }

  return null;
}

@Injectable()
export class MediaValidationService {
  async validateAndSanitizeImage(
    buffer: Buffer,
    maxBytes: number,
    declaredMimeType?: string,
  ): Promise<ValidatedMediaInspection> {
    if (buffer.byteLength === 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_EMPTY_FILE',
        message: 'Uploaded media file is empty.',
      });
    }
    if (buffer.byteLength > maxBytes) {
      throw new ApplicationException({
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        code: 'MEDIA_FILE_TOO_LARGE',
        message: `Uploaded file (${buffer.byteLength} bytes) exceeds maximum allowed size (${maxBytes} bytes).`,
      });
    }

    const detectedMime = detectMagicByteMimeType(buffer);
    if (!detectedMime || detectedMime === 'image/svg+xml') {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_UNSUPPORTED_FORMAT',
        message:
          'Unsupported or invalid file signature. Allowed formats: JPEG, PNG, WebP and AVIF.',
      });
    }

    if (
      declaredMimeType &&
      declaredMimeType !== detectedMime &&
      !(declaredMimeType === 'image/jpg' && detectedMime === 'image/jpeg')
    ) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_MIME_MISMATCH',
        message: `Declared MIME type "${declaredMimeType}" does not match actual file signature "${detectedMime}".`,
      });
    }

    let metadata: Metadata;
    try {
      metadata = await sharp(buffer, {
        limitInputPixels: MAX_IMAGE_TOTAL_PIXELS,
        failOn: 'error',
      }).metadata();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Image decode error';
      const isPixelLimit = msg.toLowerCase().includes('pixel limit');
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: isPixelLimit ? 'MEDIA_PIXEL_LIMIT_EXCEEDED' : 'MEDIA_CORRUPT_IMAGE',
        message: isPixelLimit
          ? `Image exceeds maximum safe pixel count (${MAX_IMAGE_TOTAL_PIXELS} pixels).`
          : 'Uploaded image could not be decoded safely.',
      });
    }

    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    if (
      width < 1 ||
      height < 1 ||
      width > MAX_IMAGE_DIMENSION_PX ||
      height > MAX_IMAGE_DIMENSION_PX ||
      width * height > MAX_IMAGE_TOTAL_PIXELS
    ) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'MEDIA_INVALID_DIMENSIONS',
        message: `Image dimensions (${width}x${height}) are outside allowed bounds (1x1 to ${MAX_IMAGE_DIMENSION_PX}x${MAX_IMAGE_DIMENSION_PX}).`,
      });
    }

    // Re-encode original while auto-orienting and stripping sensitive EXIF/GPS metadata
    const pipeline = sharp(buffer, {
      limitInputPixels: MAX_IMAGE_TOTAL_PIXELS,
      failOn: 'error',
    }).rotate();

    let sanitizedOriginalBuffer: Buffer;
    let extension: 'jpg' | 'png' | 'webp' | 'avif';
    switch (detectedMime) {
      case 'image/jpeg':
        extension = 'jpg';
        sanitizedOriginalBuffer = await pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
        break;
      case 'image/png':
        extension = 'png';
        sanitizedOriginalBuffer = await pipeline.png({ compressionLevel: 9 }).toBuffer();
        break;
      case 'image/webp':
        extension = 'webp';
        sanitizedOriginalBuffer = await pipeline.webp({ quality: 90 }).toBuffer();
        break;
      case 'image/avif':
        extension = 'avif';
        sanitizedOriginalBuffer = await pipeline.avif({ quality: 80 }).toBuffer();
        break;
    }

    const finalMeta = await sharp(sanitizedOriginalBuffer, {
      limitInputPixels: MAX_IMAGE_TOTAL_PIXELS,
    }).metadata();
    const sha256Checksum = createHash('sha256').update(sanitizedOriginalBuffer).digest('hex');

    return {
      mimeType: detectedMime,
      extension,
      byteSize: sanitizedOriginalBuffer.byteLength,
      width: finalMeta.width ?? width,
      height: finalMeta.height ?? height,
      sha256Checksum,
      sanitizedOriginalBuffer,
    };
  }

  async generateResponsiveDerivatives(
    sanitizedBuffer: Buffer,
  ): Promise<GeneratedMediaVariantBuffer[]> {
    const targets: Array<{ name: 'thumb' | 'card' | 'detail'; maxWidth: number; quality: number }> =
      [
        { name: 'thumb', maxWidth: 320, quality: 82 },
        { name: 'card', maxWidth: 640, quality: 86 },
        { name: 'detail', maxWidth: 1280, quality: 90 },
      ];

    const out: GeneratedMediaVariantBuffer[] = [];
    for (const target of targets) {
      const rendered = await sharp(sanitizedBuffer, {
        limitInputPixels: MAX_IMAGE_TOTAL_PIXELS,
      })
        .resize({
          width: target.maxWidth,
          withoutEnlargement: true,
          fit: 'inside',
        })
        .webp({ quality: target.quality })
        .toBuffer({ resolveWithObject: true });

      out.push({
        name: target.name,
        maxWidth: target.maxWidth,
        buffer: rendered.data,
        width: rendered.info.width,
        height: rendered.info.height,
        byteSize: rendered.info.size,
        mimeType: 'image/webp',
      });
    }
    return out;
  }
}
