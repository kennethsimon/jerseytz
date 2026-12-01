import { brands } from './catalogue';

export const measurements = {
  chest: { label: 'Chest', instruction: 'Wrap a soft tape around the fullest part of your chest, under your arms.' },
  waist: { label: 'Waist', instruction: 'Wrap a soft tape around your natural waist, above your hips.' },
  length: { label: 'Jersey length', instruction: 'Lay a jersey flat and measure from the highest point of the shoulder beside the collar to the bottom hem.' },
} as const;
export type Measurement = keyof typeof measurements;
export const tapeFit = 'Keep the tape level and relaxed for body measurements.';

export const measurementUnits = { cm: 'centimetres (1 inch = 2.54 cm)', in: 'inches (1 cm ≈ 0.39 in)' } as const;
export const sizingBrands = brands.filter(([id]) => ['adidas', 'nike', 'puma', 'new-balance', 'umbro', 'macron'].includes(id));
export type SizeAudience = 'adult' | 'youth';
export type VerifiedSizeChart = Readonly<{
  brand: typeof brands[number][0];
  audience: SizeAudience;
  source: string;
  edition: string;
  unit: keyof typeof measurementUnits;
  rows: readonly { size: string; chest: string; waist?: string; length?: string }[];
}>;
export const verifiedSizeCharts: readonly VerifiedSizeChart[] = [];
