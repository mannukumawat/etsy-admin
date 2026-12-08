import { describe, expect, it } from 'vitest';
import type { Coupon, Order, ProductInput, ProductOption } from '@/types';
import { conditionsOfReturn, presetValueFor, policySummary, processingLabel, validateProcessingRange } from './profileRules';
import { couponState, evaluateCoupon, validateCoupon } from './couponRules';
import { MAX_STOCK_PER_VARIANT, applyAdjustment, reasonLabel, stockState } from './inventoryRules';
import { regionOptions } from '../components/settings/countryNames';
import { computeDashboard } from './metrics';
import { convertFromUsd, formatMoney, toUsd } from './money';
import { checkCancel, checkRefund, checkTransition, nextFulfilment, paymentAfterRefund, refundableAmount } from './orderRules';
import { categoryFilterOptions, categoryPath, categoryScope, flattenCategories } from './categoryTree';
import { optionCombos, syncVariants, validateProduct, variantLabel } from './productRules';

const L = (en: string, hi = '') => ({ en, hi });

const color: ProductOption = {
  id: 'color',
  name: L('Colour'),
  type: 'swatch',
  values: [
    { id: 'sand', label: L('Sand'), swatch: '#e6d3b8' },
    { id: 'sage', label: L('Sage'), swatch: '#a9b49a' },
  ],
};
const size: ProductOption = { id: 'size', name: L('Size'), type: 'button', values: [{ id: 's', label: L('Small'), swatch: null }, { id: 'l', label: L('Large'), swatch: null }] };

function baseProduct(over: Partial<ProductInput> = {}): ProductInput {
  return {
    slug: 'test-mug',
    name: L('Test Mug'),
    shortDescription: L('Short'),
    description: L('Long'),
    categoryId: 'ceramics',
    tags: ['mug'],
    basePrice: 2800,
    baseSalePrice: null,
    images: [{ mediaId: 'm1', alt: L('Mug') }],
    options: [],
    variants: [{ id: 'v1', sku: 'YS-TEST', options: {}, price: 2800, salePrice: null, stock: 3, imageIds: [], isVisible: true }],
    weight: { value: 300, unit: 'g' },
    dimensions: { length: 10, width: 8, height: 9, unit: 'cm' },
    specs: [],
    materials: L('Clay'),
    care: L('Wash'),
    returnsAllowed: true,
    exchangeAllowed: true,
    returnDays: 30,
    isFeatured: false,
    isBestseller: false,
    isNew: false,
    displayOrder: 10,
    seo: { title: L(''), description: L('') },
    ...over,
  };
}

const ctx = (others: Parameters<typeof validateProduct>[1]['others'] = [], intent: 'draft' | 'active' = 'active') => ({ intent, others, categories: [{ id: 'ceramics', parentId: null }, { id: 'rugs', parentId: null }, { id: 'rugs-runner', parentId: 'rugs' }] });
const paths = (issues: { path: string }[]) => issues.map((i) => i.path);

describe('product rules: variants and SKUs', () => {
  it('builds the cartesian product of option values', () => {
    expect(optionCombos([color, size])).toEqual([
      { color: 'sand', size: 's' },
      { color: 'sand', size: 'l' },
      { color: 'sage', size: 's' },
      { color: 'sage', size: 'l' },
    ]);
    expect(optionCombos([])).toEqual([{}]);
  });

  it('keeps existing variant data when options change and adds defaults for new combinations', () => {
    const existing = [{ id: 'x--sand', sku: 'YS-X-SAND', options: { color: 'sand' }, price: 3000, salePrice: null, stock: 7, imageIds: [], isVisible: true }];
    const out = syncVariants([color, size], existing, { price: 2800, salePrice: null, skuPrefix: 'YS-X', idPrefix: 'x' });
    expect(out).toHaveLength(4);
    // The colour-only variant adopts the new option's first value and keeps its data; the rest are new.
    expect(out.find((v) => v.options.color === 'sand' && v.options.size === 's')).toMatchObject({ id: 'x--sand', sku: 'YS-X-SAND', stock: 7, price: 3000 });
    expect(out.filter((v) => v.id !== 'x--sand').every((v) => v.stock === 0 && v.price === 2800)).toBe(true);
    const again = syncVariants([color, size], out.map((v) => ({ ...v, stock: 5 })), { price: 1, salePrice: null, skuPrefix: 'YS-X', idPrefix: 'x' });
    expect(again.every((v) => v.stock === 5)).toBe(true);
    expect(new Set(again.map((v) => v.sku)).size).toBe(4);
  });

  it('generates an SKU for a reused default variant whose SKU is blank', () => {
    const existing = [{ id: 'default', sku: '', options: {}, price: 3000, salePrice: null, stock: 0, imageIds: [], isVisible: true }];
    const out = syncVariants([size], existing, { price: 3000, salePrice: null, skuPrefix: 'YS-PRODUCT', idPrefix: 'product' });
    expect(out).toHaveLength(2);
    expect(out.every((variant) => variant.sku.length > 0)).toBe(true);
    expect(new Set(out.map((variant) => variant.sku)).size).toBe(2);
  });

  it('keeps auto-SKUs unique when option values share their first 10 characters', () => {
    const long: ProductOption = {
      id: 'finish',
      name: L('Finish'),
      type: 'button',
      values: [
        { id: 'a', label: L('Handwoven kilim red'), swatch: null },
        { id: 'b', label: L('Handwoven kilim blue'), swatch: null },
      ],
    };
    const out = syncVariants([long], [], { price: 100, salePrice: null, skuPrefix: 'YS-LONGPREFIX', idPrefix: 't' });
    expect(out).toHaveLength(2);
    const skus = out.map((v) => v.sku);
    expect(new Set(skus).size).toBe(2);
    expect(skus.every((s) => /^[A-Z0-9][A-Z0-9-]{1,39}$/.test(s))).toBe(true);
    expect(skus.every((s) => s.length <= 40)).toBe(true);
  });

  it('accepts a valid product', () => {
    expect(validateProduct(baseProduct(), ctx())).toEqual([]);
  });

  it('rejects duplicate SKUs within a product and across the catalogue', () => {
    const p = baseProduct({
      options: [color],
      variants: [
        { id: 'a', sku: 'YS-DUP', options: { color: 'sand' }, price: 100, salePrice: null, stock: 0, imageIds: [], isVisible: true },
        { id: 'b', sku: 'ys-dup', options: { color: 'sage' }, price: 100, salePrice: null, stock: 0, imageIds: [], isVisible: true },
      ],
    });
    expect(paths(validateProduct(p, ctx()))).toContain('variants.1.sku');
    const other = { id: 'o', slug: 'other', name: L('Other'), variants: [{ sku: 'YS-TEST' }] } as never;
    expect(validateProduct(baseProduct(), ctx([other]))).toEqual([expect.objectContaining({ path: 'variants.0.sku', message: expect.stringContaining('Other') })]);
  });

  it('rejects duplicate variant combinations and missing combinations', () => {
    const p = baseProduct({
      options: [color],
      variants: [
        { id: 'a', sku: 'YS-A', options: { color: 'sand' }, price: 100, salePrice: null, stock: 0, imageIds: [], isVisible: true },
        { id: 'b', sku: 'YS-B', options: { color: 'sand' }, price: 100, salePrice: null, stock: 0, imageIds: [], isVisible: true },
      ],
    });
    const issues = validateProduct(p, ctx());
    expect(issues.map((i) => i.message)).toEqual(expect.arrayContaining(['Duplicate variant combination.', expect.stringContaining('Regenerate')]));
  });

  it('rejects duplicate slugs, negative values and invalid sale prices', () => {
    const issues = validateProduct(
      baseProduct({
        basePrice: -1,
        baseSalePrice: 5000,
        stock: -2,
        variants: [{ id: 'v1', sku: 'YS-TEST', options: {}, price: 2800, salePrice: 2800, stock: 0, imageIds: [], isVisible: true }],
        weight: { value: -3, unit: 'g' },
      }),
      ctx([{ id: 'o', slug: 'test-mug', name: L('Taken'), variants: [] } as never]),
    );
    expect(paths(issues)).toEqual(expect.arrayContaining(['slug', 'basePrice', 'variants.0.salePrice', 'stock', 'weight.value']));
  });

  it('requires images and descriptions only when activating', () => {
    const draft = baseProduct({ images: [], description: L('') });
    expect(validateProduct(draft, ctx([], 'draft'))).toEqual([]);
    expect(paths(validateProduct(draft, ctx([], 'active')))).toEqual(expect.arrayContaining(['images', 'description.en']));
  });

  it('flags duplicate option values', () => {
    const dupe: ProductOption = { ...size, values: [size.values[0], { id: 'x', label: L('small'), swatch: null }] };
    const p = baseProduct({ options: [dupe], variants: syncVariants([dupe], [], { price: 100, salePrice: null, skuPrefix: 'YS-T', idPrefix: 't' }) });
    expect(paths(validateProduct(p, ctx()))).toContain('options.0.values.1.label.en');
  });
});

describe('inventory rules', () => {
  it('adds, removes and sets stock and rejects negatives and no-ops', () => {
    expect(applyAdjustment(5, 'add', 3)).toEqual({ after: 8, delta: 3 });
    expect(applyAdjustment(5, 'remove', 5)).toEqual({ after: 0, delta: -5 });
    expect(applyAdjustment(5, 'set', 12)).toEqual({ after: 12, delta: 7 });
    expect(applyAdjustment(5, 'remove', 6)).toHaveProperty('error');
    expect(applyAdjustment(5, 'set', 5)).toHaveProperty('error');
    expect(applyAdjustment(5, 'add', 1.5)).toHaveProperty('error');
  });

  // L-I5: the cap is one shared value with the backend (100,000 per variant).
  it('caps stock at the shared per-variant maximum', () => {
    expect(MAX_STOCK_PER_VARIANT).toBe(100_000);
    expect(applyAdjustment(0, 'set', 100_000)).toEqual({ after: 100_000, delta: 100_000 });
    expect(applyAdjustment(0, 'set', 100_001)).toHaveProperty('error');
  });

  it('classifies stock against the threshold', () => {
    expect([stockState(0, 5), stockState(5, 5), stockState(6, 5)]).toEqual(['out', 'low', 'in']);
  });

  // L-I1: every adjustment reason — including return/exchange rows — renders a label.
  it('labels every adjustment reason, never a raw snake_case code', () => {
    expect(reasonLabel('return_received')).toBe('Return received — items restocked');
    expect(reasonLabel('exchange_shipped')).toBe('Exchange shipped');
    expect(reasonLabel('sale')).toBe('Sale — order placed');
    expect(reasonLabel('order_cancelled')).toBe('Order cancelled — items restocked');
  });
});

describe('variant labels (L-I7)', () => {
  it('joins resolved option values and names unresolvable ones honestly', () => {
    expect(variantLabel([color, size], { options: { color: 'sand', size: 'l' } })).toBe('Sand / Large');
    expect(variantLabel([color, size], { options: { color: 'sand', size: 'gone' } })).toBe('Sand');
    expect(variantLabel([color, size], { options: { color: 'gone', size: 'gone' } })).toBe('Variant options unavailable');
    expect(variantLabel([], { options: {} })).toBeNull();
  });

  it('rejects stock above the shared cap when validating a product', () => {
    const p = baseProduct({ stock: 100_001 });
    expect(paths(validateProduct(p, ctx()))).toContain('stock');
  });
});

describe('tax region lists (L-S4)', () => {
  it('offers states for US/IN and free text elsewhere', () => {
    expect(regionOptions('US')).toContain('California');
    expect(regionOptions('IN')).toContain('Rajasthan');
    expect(regionOptions('DE')).toEqual([]);
    expect(regionOptions('XX')).toEqual([]);
  });
});

function coupon(over: Partial<Coupon> = {}): Coupon {
  return {
    id: 'c', code: 'TEST10', description: '', type: 'percentage', value: 10, maxDiscount: null, minOrder: null, startsAt: null, endsAt: null,
    isActive: true, usageLimit: null, perCustomerLimit: null, timesUsed: 0, scope: 'all', productIds: [], categoryIds: [], createdAt: '', updatedAt: '', ...over,
  };
}

describe('coupon rules', () => {
  const now = new Date('2026-10-30T12:00:00Z');
  const cart = { lines: [{ productId: 'p-mug', categoryId: 'ceramics', lineTotalUsd: 5600 }, { productId: 'p-lamp', categoryId: 'home-decor', lineTotalUsd: 12000 }], customerUses: 0 };

  it('validates codes, percentages, amounts and date ranges', () => {
    const input = { ...coupon({ code: 'bad code!', value: 120, startsAt: '2026-11-10T00:00:00Z', endsAt: '2026-11-01T00:00:00Z', minOrder: -1 }) };
    const issues = validateCoupon(input, [{ id: 'x', code: 'TAKEN' }]).map((i) => i.path);
    expect(issues).toEqual(expect.arrayContaining(['code', 'value', 'endsAt', 'minOrder']));
    expect(validateCoupon(coupon({ code: 'taken' }), [{ id: 'x', code: 'TAKEN' }]).map((i) => i.path)).toContain('code');
    expect(validateCoupon(coupon({ type: 'fixed', value: -500, maxDiscount: 100 }), []).map((i) => i.path)).toEqual(expect.arrayContaining(['value', 'maxDiscount']));
  });

  it('derives lifecycle state', () => {
    expect(couponState(coupon(), now)).toBe('active');
    expect(couponState(coupon({ isActive: false }), now)).toBe('inactive');
    expect(couponState(coupon({ startsAt: '2026-12-01T00:00:00Z' }), now)).toBe('scheduled');
    expect(couponState(coupon({ endsAt: '2026-10-01T00:00:00Z' }), now)).toBe('expired');
    expect(couponState(coupon({ usageLimit: 3, timesUsed: 3 }), now)).toBe('exhausted');
  });

  it('applies percentage caps, eligibility, minimums and per-customer limits in USD', () => {
    expect(evaluateCoupon(coupon({ maxDiscount: 1000 }), cart, now)).toEqual({ ok: true, discountUsd: 1000, eligibleSubtotalUsd: 17600 });
    expect(evaluateCoupon(coupon({ scope: 'categories', categoryIds: ['ceramics'] }), cart, now)).toMatchObject({ ok: true, discountUsd: 560 });
    expect(evaluateCoupon(coupon({ type: 'fixed', value: 500, scope: 'products', productIds: ['p-vase'] }), cart, now)).toMatchObject({ ok: false });
    expect(evaluateCoupon(coupon({ minOrder: 20000 }), cart, now)).toMatchObject({ ok: false });
    expect(evaluateCoupon(coupon({ perCustomerLimit: 1 }), { ...cart, customerUses: 1 }, now)).toMatchObject({ ok: false });
    expect(evaluateCoupon(coupon({ type: 'fixed', value: 999999 }), cart, now)).toMatchObject({ ok: true, discountUsd: 17600 });
  });
});

function order(over: Partial<Order> = {}): Order {
  return {
    id: 'o1', number: 'YS-1', createdAt: '2026-10-20T10:00:00Z', updatedAt: '', currency: 'INR',
    customer: { kind: 'account', customerId: 'c1', name: 'A', email: 'a@example.com', phone: '' },
    shippingAddress: { fullName: 'A', phone: '', country: 'IN', line1: 'x' },
    rateSnapshot: { base: 'USD', currency: 'INR', rate: 80, capturedAt: '' },
    lines: [{ productId: 'p-mug', variantId: 'p-mug--sand', sku: 'S', name: L('Mug'), variantLabel: null, imageUrl: null, unitPrice: 240000, quantity: 1, lineTotal: 240000 }],
    subtotal: 240000, discount: 0, couponCode: null, shipping: 0, tax: 0, taxRate: 0, taxInclusive: false, total: 240000, refundedTotal: 0,
    shippingMethod: { id: 'standard', label: '', minDays: 1, maxDays: 2 },
    payment: { status: 'paid', method: 'card', reference: '' },
    refunds: [],
    fulfilment: { status: 'unfulfilled', carrier: null, trackingNumber: null, trackingUrl: null, restocked: false },
    events: [], notes: [], ...over,
  };
}

describe('order transitions', () => {
  const tracking = { carrier: 'Demo Post', trackingNumber: 'DP12345', trackingUrl: '' };

  it('only allows the next fulfilment step, and only when paid', () => {
    expect(nextFulfilment(order())).toEqual(['processing']);
    expect(checkTransition(order(), 'shipped', tracking)).toMatch(/Cannot move/);
    expect(checkTransition(order({ fulfilment: { ...order().fulfilment, status: 'processing' } }), 'shipped')).toMatch(/tracking/);
    expect(checkTransition(order({ fulfilment: { ...order().fulfilment, status: 'processing' } }), 'shipped', tracking)).toBeNull();
    expect(nextFulfilment(order({ payment: { ...order().payment, status: 'unpaid' } }))).toEqual([]);
    expect(checkTransition(order({ payment: { ...order().payment, status: 'failed' } }), 'processing')).toMatch(/payment/);
  });

  it('blocks cancelling shipped orders', () => {
    expect(checkCancel(order())).toBeNull();
    expect(checkCancel(order({ fulfilment: { ...order().fulfilment, status: 'shipped' } }))).toMatch(/refund/);
  });

  it('limits refunds to the remaining paid amount and updates payment state', () => {
    const o = order({ refundedTotal: 40000, payment: { ...order().payment, status: 'partially_refunded' } });
    expect(refundableAmount(o)).toBe(200000);
    expect(checkRefund(o, 200001)).toMatch(/exceed/);
    expect(checkRefund(o, 0)).toMatch(/above zero/);
    expect(paymentAfterRefund(o, 100000)).toBe('partially_refunded');
    expect(paymentAfterRefund(o, 200000)).toBe('refunded');
    expect(refundableAmount(order({ payment: { ...order().payment, status: 'unpaid' } }))).toBe(0);
  });
});

describe('dashboard metrics', () => {
  const range = { from: '2026-10-01', to: '2026-10-31' };
  const orders = [
    order({ id: 'a', total: 240000, rateSnapshot: { base: 'USD', currency: 'INR', rate: 80, capturedAt: '' } }), // $30
    order({ id: 'b', currency: 'EUR', total: 4600, rateSnapshot: { base: 'USD', currency: 'EUR', rate: 0.92, capturedAt: '' }, customer: { kind: 'guest', customerId: null, name: 'G', email: 'g@example.com', phone: '' } }), // $50
    order({ id: 'c', total: 10000, currency: 'USD', rateSnapshot: { base: 'USD', currency: 'USD', rate: 1, capturedAt: '' }, refundedTotal: 10000, payment: { status: 'refunded', method: 'card', reference: '' }, fulfilment: { ...order().fulfilment, status: 'cancelled' } }),
    order({ id: 'd', total: 99999, currency: 'USD', rateSnapshot: { base: 'USD', currency: 'USD', rate: 1, capturedAt: '' }, payment: { status: 'failed', method: 'card', reference: '' } }),
    order({ id: 'e', createdAt: '2026-09-01T10:00:00Z', total: 50000, currency: 'USD', rateSnapshot: { base: 'USD', currency: 'USD', rate: 1, capturedAt: '' } }),
  ];

  it('converts each order with its own snapshot and excludes failed/out-of-range orders', () => {
    const m = computeDashboard(orders, [], range, 5);
    expect(m.grossSalesUsd).toBe(3000 + 5000 + 10000);
    expect(m.refundsUsd).toBe(10000);
    expect(m.netRevenueUsd).toBe(8000);
    expect(m.totalOrders).toBe(4);
    expect(m.paidOrders).toBe(3);
    expect(m.failedOrders).toBe(1);
    expect(m.cancelledOrders).toBe(1);
    expect(m.aovUsd).toBe(6000);
    expect(m.customers).toBe(2); // account c1 + one guest
    expect(m.salesSeries.reduce((s, p) => s + p.netUsd, 0)).toBe(m.netRevenueUsd);
    expect(m.topProducts[0]).toMatchObject({ productId: 'p-mug', units: 2 });
  });
});

describe('money', () => {
  it('converts and formats consistently', () => {
    expect(convertFromUsd(2800, { rate: 84, roundingIncrement: 100 })).toBe(235200);
    expect(toUsd(235200, 84)).toBe(2800);
    expect(formatMoney(235200, 'INR')).toBe('₹2,352');
    expect(formatMoney(2576, 'EUR')).toBe('€25.76');
  });
});

describe('category tree helpers', () => {
  const cat = (id: string, name: string, parentId: string | null, displayOrder = 0) => ({ id, slug: id, name: { en: name }, description: { en: '' }, imageId: null, bannerId: null, displayOrder, isActive: true, parentId, createdAt: '', updatedAt: '' });
  const tree = [cat('b', 'Bags', null, 20), cat('r', 'Rugs', null, 10), cat('r2', 'Doormat', 'r', 20), cat('r1', 'Runner', 'r', 10)];

  it('flattens parents followed by their ordered children and marks parents with children as not selectable', () => {
    const rows = flattenCategories(tree);
    expect(rows.map((r) => r.label)).toEqual(['Rugs', 'Rugs › Runner', 'Rugs › Doormat', 'Bags']);
    expect(rows.map((r) => r.selectable)).toEqual([false, true, true, true]);
  });

  it('scopes a parent filter to its sub-categories and builds readable paths and options', () => {
    expect([...categoryScope(tree, 'r')].sort()).toEqual(['r', 'r1', 'r2']);
    expect([...categoryScope(tree, 'r1')]).toEqual(['r1']);
    expect(categoryPath(tree, 'r1')).toBe('Rugs › Runner');
    expect(categoryFilterOptions(tree)[1]).toEqual({ value: 'r1', label: '— Runner' });
  });

  it('rejects a product on a category that has sub-categories', () => {
    const p = baseProduct({ categoryId: 'rugs' });
    expect(paths(validateProduct(p, ctx()))).toContain('categoryId');
    expect(paths(validateProduct(baseProduct({ categoryId: 'rugs-runner' }), ctx()))).not.toContain('categoryId');
  });
});


describe('profile and policy rules (Phase 5)', () => {
  it('labels processing ranges like the backend', () => {
    expect(processingLabel(1, 1, 'days')).toBe('1 day');
    expect(processingLabel(1, 2, 'days')).toBe('1-2 days');
    expect(processingLabel(2, 3, 'weeks')).toBe('2-3 weeks');
    expect(processingLabel(1, 1, 'weeks')).toBe('1 week');
  });

  it('matches presets and falls back to custom', () => {
    expect(presetValueFor(3, 5, 'days')).toBe('3-5');
    expect(presetValueFor(2, 4, 'days')).toBe('custom');
    expect(presetValueFor(1, 2, 'weeks')).toBe('custom');
  });

  it('validates processing ranges', () => {
    expect(validateProcessingRange(1, 3, 'days')).toEqual({});
    expect(validateProcessingRange(0, 3, 'days').minDays).toBeTruthy();
    expect(validateProcessingRange(5, 3, 'days').maxDays).toMatch(/cannot be shorter/);
    expect(validateProcessingRange(1, 91, 'days').maxDays).toMatch(/At most 90/);
    expect(validateProcessingRange(1, 13, 'weeks').maxDays).toMatch(/At most 12/);
  });

  it('builds the conditions of return bullets', () => {
    const both = conditionsOfReturn(true, true, 30);
    expect(both[0]).toBe('Buyer can return or exchange this item');
    expect(both[1]).toBe('Buyer must return item within 30 days of delivery');
    expect(both).toHaveLength(4);
    expect(conditionsOfReturn(false, false, 30)).toEqual(['Returns and exchanges are not accepted for this item']);
    expect(conditionsOfReturn(false, true, 14)[1]).toBe('Buyer must exchange item within 14 days of delivery');
    expect(policySummary(true, true, 30)).toBe('Returns and exchanges 30 days');
    expect(policySummary(true, false, 7)).toBe('Returns only 7 days');
  });
});
