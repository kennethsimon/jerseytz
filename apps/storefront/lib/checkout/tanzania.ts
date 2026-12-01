// Administrative names from Tanzania NBS, 2022 Population and Housing Census.
// https://www.nbs.go.tz/statistics/topic/gis
// Extracted region, district and ward/shehia names from the public ward DBF.
// Ward codes repeat within some districts. The checkout uses district-scoped IDs.
import data from './tanzania-locations.json';

export type LocationOption = { id: string; label: string };
type WardRow = [string, string];
type DistrictRow = [string, string, WardRow[]];
type RegionRow = [string, string, DistrictRow[]];

const rows = data as RegionRow[];
const byRegion = new Map(rows.map(([id, , districts]) => [id, districts]));

export const regions: LocationOption[] = rows.map(([id, label]) => ({ id, label }));

export function districtsFor(region: string): LocationOption[] {
  return byRegion.get(region)?.map(([code, label]) => ({ id: `${region}-${code}`, label })) ?? [];
}

export function wardsFor(region: string, district: string): LocationOption[] {
  const row = byRegion.get(region)?.find(([code]) => district === `${region}-${code}`);
  return row?.[2].map(([code, label]) => ({ id: `${district}-${code}`, label })) ?? [];
}
