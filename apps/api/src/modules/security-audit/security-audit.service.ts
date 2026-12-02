import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AuditActorType, AuditOutcome, Prisma } from '@prisma/client';
import { redactSensitiveValues } from '@jerseytz/domain';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

export interface RecordSecurityAuditInput {
  eventType: string;
  category?: string;
  actorType: AuditActorType;
  actorStaffId?: string | null;
  actorCustomerId?: string | null;
  actorLabel?: string;
  actorRoleLabel?: string;
  targetType: string;
  targetId?: string;
  targetLabel?: string;
  description: string;
  outcome: AuditOutcome;
  reason?: string;
  requestId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class SecurityAuditService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private buildReference(now: Date): string {
    const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = randomBytes(4).toString('hex').toUpperCase();
    return `AUD-${ymd}-${suffix}`;
  }

  async record(input: RecordSecurityAuditInput, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    const now = new Date();
    const safeMetadata = (redactSensitiveValues(input.metadata ?? {}) ??
      {}) as Prisma.InputJsonValue;

    return db.securityAuditEvent.create({
      data: {
        reference: this.buildReference(now),
        eventType: input.eventType.slice(0, 80),
        category: (input.category ?? 'security').slice(0, 40),
        actorType: input.actorType,
        actorStaffId: input.actorStaffId ?? null,
        actorCustomerId: input.actorCustomerId ?? null,
        actorLabel: (input.actorLabel ?? 'Anonymous').slice(0, 160),
        actorRoleLabel: (input.actorRoleLabel ?? '').slice(0, 120),
        targetType: input.targetType.slice(0, 80),
        targetId: (input.targetId ?? '').slice(0, 120),
        targetLabel: (input.targetLabel ?? '').slice(0, 200),
        description: input.description.slice(0, 500),
        outcome: input.outcome,
        reason: (input.reason ?? '').slice(0, 500),
        requestId: input.requestId?.slice(0, 128) ?? null,
        ipAddress: input.ipAddress?.slice(0, 64) ?? null,
        metadata: safeMetadata,
        createdAt: now,
      },
    });
  }

  async listEvents(query: {
    eventType?: string;
    category?: string;
    actorStaffId?: string;
    actorCustomerId?: string;
    outcome?: AuditOutcome;
    from?: string;
    to?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const skip = (page - 1) * limit;

    const where: Prisma.SecurityAuditEventWhereInput = {};
    if (query.eventType) where.eventType = query.eventType;
    if (query.category) where.category = query.category;
    if (query.actorStaffId) where.actorStaffId = query.actorStaffId;
    if (query.actorCustomerId) where.actorCustomerId = query.actorCustomerId;
    if (query.outcome) where.outcome = query.outcome;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }
    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { reference: { contains: q, mode: 'insensitive' } },
        { eventType: { contains: q, mode: 'insensitive' } },
        { actorLabel: { contains: q, mode: 'insensitive' } },
        { targetLabel: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.securityAuditEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.securityAuditEvent.count({ where }),
    ]);

    return {
      items: items.map(item => this.projectEvent(item)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getEventById(id: string) {
    const row = await this.prisma.securityAuditEvent.findUnique({ where: { id } });
    return row ? this.projectEvent(row) : null;
  }

  private projectEvent(row: {
    id: string;
    reference: string;
    eventType: string;
    category: string;
    actorType: AuditActorType;
    actorStaffId: string | null;
    actorCustomerId: string | null;
    actorLabel: string;
    actorRoleLabel: string;
    targetType: string;
    targetId: string;
    targetLabel: string;
    description: string;
    outcome: AuditOutcome;
    reason: string;
    requestId: string | null;
    ipAddress: string | null;
    metadata: Prisma.JsonValue;
    createdAt: Date;
  }) {
    return {
      id: row.id,
      reference: row.reference,
      eventType: row.eventType,
      category: row.category,
      actorType: row.actorType,
      actorStaffId: row.actorStaffId,
      actorCustomerId: row.actorCustomerId,
      actorLabel: row.actorLabel,
      actorRoleLabel: row.actorRoleLabel,
      targetType: row.targetType,
      targetId: row.targetId,
      targetLabel: row.targetLabel,
      description: row.description,
      outcome: row.outcome,
      reason: row.reason,
      requestId: row.requestId,
      ipAddress: row.ipAddress,
      metadata: row.metadata,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
