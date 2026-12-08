import { describe, expect, it } from 'vitest';
import { ROW_REGION, regionColumns, regionPricesFromForm, regionPricesToForm, usedRegionKeys } from './regionalPricing';

describe('regionColumns', () => {
  it('defaults to India, United States and Everywhere else', () => {
    expect(regionColumns(undefined).map((c) => c.key)).toEqual(['IN', 'US', ROW_REGION]);
    expect(regionColumns([]).map((c) => c.label)).toEqual(['India', 'United States', 'Everywhere else']);
  });
  it('uses the store regions (first two) when configured', () => {
    expect(regionColumns([{ code: 'gb', name: 'United Kingdom' }, { code: 'DE', name: 'Germany' }, { code: 'FR', name: 'France' }]).map((c) => c.key)).toEqual(['GB', 'DE', ROW_REGION]);
  });
  it('keeps a column for any other region a variant already has a price for', () => {
    expect(regionColumns(undefined, ['FR', 'IN']).map((c) => c.key)).toEqual(['IN', 'US', 'FR', ROW_REGION]);
  });
});

describe('form <-> server conversion', () => {
  it('converts USD minor to major and back', () => {
    expect(regionPricesToForm({ IN: 1250, ROW: 3000 })).toEqual({ IN: 12.5, ROW: 30 });
    expect(regionPricesFromForm({ IN: 12.5, US: null, ROW: 30 }, true)).toEqual({ IN: 1250, ROW: 3000 });
  });
  it('sends nothing while regional pricing is off or the cell is empty/zero', () => {
    expect(regionPricesFromForm({ IN: 12.5 }, false)).toEqual({});
    expect(regionPricesFromForm({ IN: 0, US: Number.NaN }, true)).toEqual({});
  });
  it('lists the region keys used by variants', () => {
    expect(usedRegionKeys([{ regionPrices: { IN: 1 } }, { regionPrices: { IN: 2, FR: 3 } }, {}]).sort()).toEqual(['FR', 'IN']);
  });
});
