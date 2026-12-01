import {
  EAT_OFFSET,
  type EffectiveFlashSaleStatus,
  type FlashSale,
} from '@jerseytz/contracts';

export function normalizeDiscountCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

export function eatDateTimeToIso(date: string, time = '00:00'): string {
  const trimmed = date.trim();
  if (!trimmed) return '';
  if (trimmed.includes('T')) return new Date(trimmed).toISOString();
  const hhmm = /^\d{2}:\d{2}$/.test(time.trim()) ? time.trim() : '00:00';
  const parsed = new Date(`${trimmed}T${hhmm}:00${EAT_OFFSET}`);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

export function isoToEatParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: '', time: '' };
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return { date: '', time: '' };
  const eat = new Date(ms + 3 * 3600_000);
  return {
    date: eat.toISOString().slice(0, 10),
    time: eat.toISOString().slice(11, 16),
  };
}

export function isScheduleActive(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
  nowIso = new Date().toISOString(),
): boolean {
  const now = Date.parse(nowIso);
  if (startAt) {
    const start = Date.parse(startAt);
    if (!Number.isNaN(start) && now < start) return false;
  }
  if (endAt) {
    const end = Date.parse(endAt);
    if (!Number.isNaN(end) && now >= end) return false;
  }
  return true;
}

export function effectiveFlashSaleStatus(
  sale: Pick<FlashSale, 'active' | 'startAt' | 'endAt'>,
  nowIso = new Date().toISOString(),
): EffectiveFlashSaleStatus {
  if (!sale.active) return 'disabled';
  const now = Date.parse(nowIso);
  const start = Date.parse(sale.startAt);
  const end = Date.parse(sale.endAt);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 'disabled';
  if (now < start) return 'scheduled';
  if (now >= end) return 'expired';
  return 'active';
}
