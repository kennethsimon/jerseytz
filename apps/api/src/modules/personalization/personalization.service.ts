import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_PERSONALIZATION_SURCHARGE_TZS,
  MAX_CATALOGUE_PRICE_TZS,
  validateCustomerPersonalizationSelection,
  type PrintMode,
  type PrintingSelection,
} from '@jerseytz/domain';
import type { PersonalizationConfig } from '@jerseytz/contracts';
import { ApplicationException } from '../../common/exceptions/application.exception.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

export interface PersonalizationConfigInput {
  enabled: boolean;
  allowName?: boolean;
  allowNumber?: boolean;
  fee?: number;
  maxNameLength?: number;
  minNumber?: number;
  maxNumber?: number;
  allowedCharacters?: string;
  instructions?: string;
  styleConfig?: Record<string, unknown>;
  players?: Array<{ name: string; number: string }>;
}

@Injectable()
export class PersonalizationService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  normalizeAndValidateConfig(input: PersonalizationConfigInput): {
    enabled: boolean;
    allowName: boolean;
    allowNumber: boolean;
    surchargeTzs: number;
    maxNameLength: number;
    minNumber: number;
    maxNumber: number;
    allowedCharacters: string;
    instructions: string;
    styleConfig: Record<string, unknown>;
    players: Array<{ name: string; number: string }>;
  } {
    const allowName = input.allowName ?? true;
    const allowNumber = input.allowNumber ?? true;
    const surchargeTzs = input.fee ?? DEFAULT_PERSONALIZATION_SURCHARGE_TZS;
    const maxNameLength = input.maxNameLength ?? 14;
    const minNumber = input.minNumber ?? 0;
    const maxNumber = input.maxNumber ?? 99;
    const allowedCharacters = (input.allowedCharacters ?? 'latin-extended').trim().slice(0, 120);
    const instructions = (input.instructions ?? '').trim().slice(0, 500);
    const players = (input.players ?? []).map(p => ({
      name: p.name.trim(),
      number: p.number.trim(),
    }));

    const errors: string[] = [];
    if (input.enabled && !allowName && !allowNumber) {
      errors.push(
        'When personalization is enabled, at least name or number printing must be allowed.',
      );
    }
    if (
      !Number.isSafeInteger(surchargeTzs) ||
      surchargeTzs < 0 ||
      surchargeTzs > MAX_CATALOGUE_PRICE_TZS
    ) {
      errors.push('Personalization surcharge must be a non-negative integer in TZS.');
    }
    if (!Number.isSafeInteger(maxNameLength) || maxNameLength < 1 || maxNameLength > 24) {
      errors.push('Maximum shirt name length must be between 1 and 24 characters.');
    }
    if (
      !Number.isSafeInteger(minNumber) ||
      !Number.isSafeInteger(maxNumber) ||
      minNumber < 0 ||
      maxNumber > 999 ||
      minNumber > maxNumber
    ) {
      errors.push('Allowed shirt number range must satisfy 0 <= minNumber <= maxNumber <= 999.');
    }

    for (const preset of players) {
      if (!preset.name || preset.name.length > maxNameLength) {
        errors.push(
          `Squad player preset name "${preset.name}" exceeds maxNameLength (${maxNameLength}).`,
        );
      }
      if (!/^\d+$/.test(preset.number)) {
        errors.push(`Squad player preset number "${preset.number}" must be numeric.`);
      }
    }

    if (errors.length > 0) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_PERSONALIZATION_CONFIG',
        message: errors.join(' '),
        details: errors.map(message => ({ message })),
      });
    }

    return {
      enabled: Boolean(input.enabled),
      allowName,
      allowNumber,
      surchargeTzs,
      maxNameLength,
      minNumber,
      maxNumber,
      allowedCharacters,
      instructions,
      styleConfig: input.styleConfig ?? {},
      players,
    };
  }

  toPublicPersonalizationConfig(
    record: {
      enabled: boolean;
      allowName: boolean;
      allowNumber: boolean;
      surchargeTzs: number;
      maxNameLength: number;
      minNumber: number;
      maxNumber: number;
      instructions: string;
      playersJson: unknown;
    } | null,
  ): PersonalizationConfig | undefined {
    if (!record || !record.enabled) {
      return undefined;
    }
    const players = Array.isArray(record.playersJson)
      ? (record.playersJson as Array<{ name: string; number: string }>)
      : [];
    return {
      fee: record.surchargeTzs,
      maxNameLength: record.maxNameLength,
      minNumber: record.minNumber,
      maxNumber: record.maxNumber,
      allowName: record.allowName,
      allowNumber: record.allowNumber,
      ...(record.instructions ? { instructions: record.instructions } : {}),
      ...(players.length > 0 ? { players } : {}),
    };
  }

  async validateSelectionForProductVariant(input: {
    productId: string;
    variantId?: string;
    mode: PrintMode;
    name?: string;
    number?: string;
  }): Promise<PrintingSelection | null> {
    if (input.mode === 'none') return null;

    const product = await this.prisma.product.findUnique({
      where: { id: input.productId },
      include: {
        personalization: true,
        variants: input.variantId ? { where: { id: input.variantId } } : false,
      },
    });
    if (!product || product.status !== 'active') {
      throw new ApplicationException({
        status: HttpStatus.NOT_FOUND,
        code: 'PRODUCT_NOT_AVAILABLE',
        message: 'Product is not active for personalization.',
      });
    }
    if (input.variantId) {
      const matchedVariant = product.variants?.[0];
      if (!matchedVariant || !matchedVariant.active || !matchedVariant.personalizationEligible) {
        throw new ApplicationException({
          status: HttpStatus.BAD_REQUEST,
          code: 'VARIANT_PERSONALIZATION_INELIGIBLE',
          message: 'Selected jersey variant is not eligible for personalization.',
        });
      }
    }

    const publicCfg = this.toPublicPersonalizationConfig(product.personalization);
    const check = validateCustomerPersonalizationSelection(
      publicCfg ? { ...publicCfg, enabled: true } : null,
      {
        mode: input.mode,
        name: input.name,
        number: input.number,
      },
    );
    if (!check.valid) {
      throw new ApplicationException({
        status: HttpStatus.BAD_REQUEST,
        code: 'INVALID_PERSONALIZATION_INPUT',
        message: check.errors.join(' '),
        details: check.errors.map(message => ({ message })),
      });
    }
    return check.normalized;
  }
}
