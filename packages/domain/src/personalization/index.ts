import type { PersonalizationConfig } from '@jerseytz/contracts';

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

export function isValidPrintNumber(
  num: string,
  minNumber: number,
  maxNumber: number,
): boolean {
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
    mode === 'player'
      ? (preset?.name ?? '')
      : allowName
        ? name.trim().replace(/\s+/g, ' ')
        : '';
  const printNumber =
    mode === 'player' ? (preset?.number ?? '') : allowNumber ? number.trim() : '';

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
