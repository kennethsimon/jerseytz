import type { PersonalizationConfig } from '@jerseytz/contracts';

export const DEFAULT_PERSONALIZATION_SURCHARGE_TZS = 5000 as const;

export type PrintingSelection = {
  mode: 'custom' | 'player';
  name: string;
  number: string;
  fee: number;
};

export type PrintMode = 'none' | PrintingSelection['mode'];

export function isValidPrintName(name: string, maxNameLength: number): boolean {
  return (
    name.length > 0 &&
    name.length <= maxNameLength &&
    /^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u.test(name)
  );
}

export function isValidPrintNumber(num: string, minNumber: number, maxNumber: number): boolean {
  if (!/^\d+$/.test(num)) return false;
  const parsed = Number(num);
  return Number.isSafeInteger(parsed) && parsed >= minNumber && parsed <= maxNumber;
}

export function printSelection(
  config: PersonalizationConfig | undefined,
  mode: PrintMode,
  name: string,
  number: string,
  player: string,
): { printing?: PrintingSelection; printName: string; printNumber: string } {
  const allowName = config?.allowName !== false;
  const allowNumber = config?.allowNumber !== false;
  const preset = player ? config?.players?.[Number(player)] : undefined;
  const printName =
    mode === 'player' ? (preset?.name ?? '') : allowName ? name.trim().replace(/\s+/g, ' ') : '';
  const printNumber = mode === 'player' ? (preset?.number ?? '') : allowNumber ? number.trim() : '';

  const nameOk = !allowName || (!!config && isValidPrintName(printName, config.maxNameLength));
  const numberOk =
    !allowNumber ||
    (!!config && isValidPrintNumber(printNumber, config.minNumber, config.maxNumber));

  const printing =
    mode !== 'none' &&
    config &&
    (mode === 'player' ? !!preset : (allowName || allowNumber) && nameOk && numberOk)
      ? { mode, name: printName, number: printNumber, fee: config.fee }
      : undefined;

  return { printing, printName, printNumber };
}

export function validateCustomerPersonalizationSelection(
  config:
    | (PersonalizationConfig & {
        enabled?: boolean;
      })
    | null
    | undefined,
  selection: {
    mode: PrintMode;
    name?: string;
    number?: string;
  },
): {
  valid: boolean;
  errors: string[];
  normalized: PrintingSelection | null;
} {
  if (selection.mode === 'none') {
    return { valid: true, errors: [], normalized: null };
  }
  if (!config || config.enabled === false) {
    return {
      valid: false,
      errors: ['Personalization is not enabled for this jersey.'],
      normalized: null,
    };
  }

  const allowName = config.allowName !== false;
  const allowNumber = config.allowNumber !== false;
  const normalizedName = (selection.name ?? '').trim().replace(/\s+/g, ' ');
  const normalizedNumber = (selection.number ?? '').trim();

  if (selection.mode === 'player') {
    const matched = config.players?.find(
      p =>
        p.name.toLowerCase() === normalizedName.toLowerCase() &&
        p.number.trim() === normalizedNumber,
    );
    if (!matched) {
      return {
        valid: false,
        errors: ['Selected squad player printing option is not available on this jersey.'],
        normalized: null,
      };
    }
    return {
      valid: true,
      errors: [],
      normalized: {
        mode: 'player',
        name: matched.name,
        number: matched.number,
        fee: config.fee,
      },
    };
  }

  const errors: string[] = [];
  if (!allowName && normalizedName.length > 0) {
    errors.push('Name printing is disabled for this jersey.');
  }
  if (!allowNumber && normalizedNumber.length > 0) {
    errors.push('Number printing is disabled for this jersey.');
  }
  if (allowName && !isValidPrintName(normalizedName, config.maxNameLength)) {
    errors.push(`Shirt name must be 1–${config.maxNameLength} valid letters.`);
  }
  if (allowNumber && !isValidPrintNumber(normalizedNumber, config.minNumber, config.maxNumber)) {
    errors.push(
      `Shirt number must be an integer between ${config.minNumber} and ${config.maxNumber}.`,
    );
  }

  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      mode: 'custom',
      name: allowName ? normalizedName : '',
      number: allowNumber ? normalizedNumber : '',
      fee: config.fee,
    },
  };
}
