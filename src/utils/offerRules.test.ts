import { describe, expect, it } from 'vitest';
import { OFFER_STATUS_LABEL, canDecide, percentOfPrice, validateCounter } from './offerRules';

describe('validateCounter', () => {
  it('accepts a counter strictly between the offer and the current price', () => {
    expect(validateCounter(800, 600, 1000)).toBeNull();
    expect(validateCounter(601, 600, 1000)).toBeNull();
    expect(validateCounter(999, 600, 1000)).toBeNull();
  });
  it('rejects empty, non-positive, not above the offer, or not below the price', () => {
    expect(validateCounter(null, 600, 1000)).toMatch(/Enter/);
    expect(validateCounter(0, 600, 1000)).toMatch(/Enter/);
    expect(validateCounter(600, 600, 1000)).toMatch(/higher/);
    expect(validateCounter(1000, 600, 1000)).toMatch(/lower than the current price/);
  });
  it('without a known current price only the offer floor applies (the server still checks the rest)', () => {
    expect(validateCounter(5000, 600, null)).toBeNull();
  });
});

describe('offer helpers', () => {
  it('only pending offers can be decided', () => {
    expect(canDecide({ status: 'pending' })).toBe(true);
    for (const status of ['countered', 'accepted', 'declined', 'withdrawn', 'used', 'expired'] as const) expect(canDecide({ status })).toBe(false);
  });
  it('percentOfPrice rounds and tolerates a missing price', () => {
    expect(percentOfPrice(600, 1000)).toBe(60);
    expect(percentOfPrice(333, 1000)).toBe(33);
    expect(percentOfPrice(600, null)).toBeNull();
  });
  it('has a label for every status', () => {
    expect(Object.keys(OFFER_STATUS_LABEL)).toHaveLength(7);
  });
});
