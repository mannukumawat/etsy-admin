import { describe, expect, it } from 'vitest';
import type { AdminAttribute } from '@/api/attributes';
import { applicableAttributes, attributeLimit, categoryChain, pruneSelection, slugKey, toggleValue, validateAttributeDraft } from './attributes';

const attr = (over: Partial<AdminAttribute> = {}): AdminAttribute => ({
  id: 'attr-room', key: 'room', name: 'Room', inputType: 'multi', maxSelect: 2, position: 0, isActive: true,
  values: [{ id: 'r1', label: 'Kids' }, { id: 'r2', label: 'Office' }, { id: 'r3', label: 'Hall' }], categoryIds: [], productCount: 0, ...over,
});
const cats = [{ id: 'rugs', parentId: null }, { id: 'runner', parentId: 'rugs' }];

describe('attribute applicability', () => {
  it('builds the chain leaf-first and applies parent assignments to sub-categories', () => {
    expect(categoryChain(cats, 'runner')).toEqual(['runner', 'rugs']);
    expect(categoryChain(cats, null)).toEqual([]);
    const list = [attr({ id: 'a', categoryIds: ['rugs'] }), attr({ id: 'b', categoryIds: ['mats'] }), attr({ id: 'c' }), attr({ id: 'd', isActive: false })];
    expect(applicableAttributes(list, ['runner', 'rugs']).map((a) => a.id)).toEqual(['a', 'c']);
  });
  it('prunes selections that no longer apply and names what was removed', () => {
    const list = [attr({ id: 'a', name: 'A', categoryIds: ['rugs'] }), attr({ id: 'b', name: 'B', categoryIds: ['mats'] })];
    expect(pruneSelection({ a: ['1'], b: ['2'], gone: ['3'], empty: [] }, list, ['runner', 'rugs'])).toEqual({ next: { a: ['1'] }, removed: ['B', 'gone'] });
  });
});

describe('toggleValue / attributeLimit', () => {
  it('single replaces and clears, multi stops at the limit', () => {
    const single = attr({ inputType: 'single', maxSelect: null });
    expect(attributeLimit(single)).toBe(1);
    expect(toggleValue(['r1'], 'r2', single)).toEqual(['r2']);
    expect(toggleValue(['r2'], 'r2', single)).toEqual([]);
    const multi = attr({ maxSelect: 2 });
    expect(toggleValue(['r1'], 'r2', multi)).toEqual(['r1', 'r2']);
    expect(toggleValue(['r1', 'r2'], 'r3', multi)).toEqual(['r1', 'r2']);
    expect(toggleValue(['r1', 'r2'], 'r1', multi)).toEqual(['r2']);
  });
});

describe('validateAttributeDraft', () => {
  it('accepts a good draft and reports each problem', () => {
    expect(validateAttributeDraft({ name: 'Fringe', key: 'fringe', inputType: 'single', maxSelect: null, values: [{ label: 'Yes' }] }, true)).toEqual({});
    const bad = validateAttributeDraft({ name: ' ', key: 'Bad Key', inputType: 'multi', maxSelect: 5, values: [{ label: 'a' }, { label: 'A' }] }, true);
    expect(Object.keys(bad).sort()).toEqual(['key', 'maxSelect', 'name', 'values']);
    expect(validateAttributeDraft({ name: 'X', key: '', inputType: 'single', maxSelect: null, values: [] }, false)).toEqual({ values: 'Add at least one value.' });
  });
  it('slugKey makes a url-safe key', () => {
    expect(slugKey('Indoor/Outdoor')).toBe('indoor-outdoor');
  });
});
