import type { Minor } from '@/types';
import { toMajor, toMinor } from './money';

// Domestic and global pricing: a variant may carry per-region USD price overrides keyed by an ISO-3166
// alpha-2 country code or 'ROW' (rest of world). The product editor keeps them as USD MAJOR numbers (or null
// while a cell is empty) and converts to minor units on save. Resolution at the storefront/checkout is
// server-side: the buyer's country override, else ROW, else the variant's normal price.

export const ROW_REGION = 'ROW';

export interface RegionColumn {
  key: string;
  label: string;
}

/** Default columns when settings have no regions yet. */
const DEFAULT_REGIONS: RegionColumn[] = [
  { key: 'IN', label: 'India' },
  { key: 'US', label: 'United States' },
];

/**
 * The price columns the variants table shows: the store's first two enabled regions (default India and the
 * United States) plus "Everywhere else"; any other region a variant already has a price for is appended so
 * existing prices are never hidden.
 */
export function regionColumns(regions: Array<{ code: string; name: string }> | undefined, existingKeys: string[] = []): RegionColumn[] {
  const named = (regions ?? []).filter((r) => /^[A-Za-z]{2}$/.test(r.code)).map((r) => ({ key: r.code.toUpperCase(), label: r.name }));
  const base = (named.length >= 2 ? named.slice(0, 2) : named.length === 1 ? [...named, ...DEFAULT_REGIONS.filter((d) => d.key !== named[0].key).slice(0, 1)] : DEFAULT_REGIONS);
  const columns = [...base, { key: ROW_REGION, label: 'Everywhere else' }];
  for (const key of existingKeys) {
    if (!columns.some((c) => c.key === key)) columns.splice(columns.length - 1, 0, { key, label: key });
  }
  return columns;
}

/** Server value (USD minor) -> editor value (USD major, null when missing). */
export function regionPricesToForm(prices: Record<string, Minor | null> | undefined): Record<string, number | null> {
  return Object.fromEntries(Object.entries(prices ?? {}).map(([key, minor]) => [key, minor == null ? null : toMajor(minor)]));
}

/** Editor value -> server value: empty/invalid cells are dropped; nothing is sent while regional pricing is off. */
export function regionPricesFromForm(prices: Record<string, number | null> | undefined, enabled: boolean): Record<string, Minor> {
  if (!enabled) return {};
  const out: Record<string, Minor> = {};
  for (const [key, major] of Object.entries(prices ?? {})) {
    if (typeof major === 'number' && Number.isFinite(major) && major > 0) out[key] = toMinor(major);
  }
  return out;
}

/** The distinct region keys already used by any variant (so their columns stay visible). */
export function usedRegionKeys(variants: Array<{ regionPrices?: Record<string, number | null> }>): string[] {
  return [...new Set(variants.flatMap((v) => Object.keys(v.regionPrices ?? {})))];
}
