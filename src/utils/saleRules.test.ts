import { describe, expect, it } from 'vitest';
import { discountedPrice, saleDays, validateCustomise, validateListings } from './saleRules';

const ok = { percentOff: 72, startDate: '2026-12-07', endDate: '2026-12-08', terms: '', name: 'BIGOFFER' };

describe('sale rules', () => {
  it('counts both the start and end day', () => {
    expect(saleDays('2026-12-07', '2026-12-08')).toBe(2);
    expect(saleDays('2026-12-07', '2026-12-07')).toBe(1);
    expect(saleDays('2026-12-08', '2026-12-07')).toBe(0);
  });
  it('accepts the Etsy example', () => { expect(validateCustomise(ok)).toEqual({}); });
  it('limits percent to 1..99 whole numbers', () => {
    expect(validateCustomise({ ...ok, percentOff: 0 }).percentOff).toBeTruthy();
    expect(validateCustomise({ ...ok, percentOff: 100 }).percentOff).toBeTruthy();
    expect(validateCustomise({ ...ok, percentOff: null }).percentOff).toBeTruthy();
  });
  it('limits the duration to 30 days', () => {
    expect(validateCustomise({ ...ok, startDate: '2026-12-01', endDate: '2026-12-30' })).toEqual({});
    expect(validateCustomise({ ...ok, startDate: '2026-12-01', endDate: '2026-12-31' }).endDate).toMatch(/30 days/);
  });
  it('requires a letters-and-numbers name and terms <= 500', () => {
    expect(validateCustomise({ ...ok, name: 'Big Offer' }).name).toBeTruthy();
    expect(validateCustomise({ ...ok, name: ' ' }).name).toBeTruthy();
    expect(validateCustomise({ ...ok, terms: 'x'.repeat(501) }).terms).toBeTruthy();
  });
  it('selected scope needs listings', () => {
    expect(validateListings({ scope: 'selected', productIds: [] })).toBeTruthy();
    expect(validateListings({ scope: 'all', productIds: [] })).toBeNull();
  });
  it('rounds like the server', () => {
    expect(discountedPrice(995, 50)).toBe(498);
    expect(discountedPrice(1, 99)).toBe(1);
  });
});
