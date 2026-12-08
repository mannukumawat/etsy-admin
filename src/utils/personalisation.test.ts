import { describe, expect, it } from 'vitest';
import {
  MAX_PERSONALISATION_OPTIONS,
  PERSONALISATION_TITLE_ERROR,
  addPersonalisationOption,
  blankPersonalisation,
  moveItem,
  personalisationIssues,
  validatePersonalisationDraft,
} from './personalisation';

describe('personalisation helpers', () => {
  it('a new draft is an optional 256-character text field without a title', () => {
    expect(blankPersonalisation()).toMatchObject({ title: '', type: 'text', required: false, maxLength: 256, options: [] });
  });

  it('requires a title (the Etsy message) and caps it at 45 characters', () => {
    expect(validatePersonalisationDraft(blankPersonalisation()).title).toBe(PERSONALISATION_TITLE_ERROR);
    expect(validatePersonalisationDraft({ ...blankPersonalisation(), title: 'x'.repeat(45) }).title).toBeUndefined();
    expect(validatePersonalisationDraft({ ...blankPersonalisation(), title: 'x'.repeat(46) }).title).toBe('At most 45 characters.');
  });

  it('a list field needs at least one option; a text field needs a sane max length', () => {
    const list = { ...blankPersonalisation('list'), title: 'Colour' };
    expect(validatePersonalisationDraft(list).options).toBe('Add at least one option.');
    expect(validatePersonalisationDraft({ ...list, options: [{ id: 'o', label: 'Red' }] })).toEqual({});
    expect(validatePersonalisationDraft({ ...blankPersonalisation(), title: 'T', maxLength: 0 }).maxLength).toBeTruthy();
    expect(validatePersonalisationDraft({ ...blankPersonalisation(), title: 'T', maxLength: 1001 }).maxLength).toBeTruthy();
  });

  it('adds options trimmed, skips blanks and case-insensitive duplicates, and stops at 30', () => {
    let opts = addPersonalisationOption([], '  Red ');
    expect(opts.map((o) => o.label)).toEqual(['Red']);
    expect(addPersonalisationOption(opts, 'red')).toBe(opts);
    expect(addPersonalisationOption(opts, '   ')).toBe(opts);
    for (let i = 0; i < 40; i++) opts = addPersonalisationOption(opts, `Opt ${i}`);
    expect(opts).toHaveLength(MAX_PERSONALISATION_OPTIONS);
  });

  it('reports product-level issues with indexed paths', () => {
    const fields = [
      { ...blankPersonalisation(), title: 'Size' },
      { ...blankPersonalisation('list'), title: '' },
    ];
    expect(personalisationIssues(fields).map((i) => i.path)).toEqual(['personalisations.1.title', 'personalisations.1.options']);
    expect(personalisationIssues(Array.from({ length: 6 }, () => ({ ...blankPersonalisation(), title: 'A' }))).map((i) => i.path)).toContain('personalisations');
    expect(personalisationIssues(undefined)).toEqual([]);
  });

  it('moves items without mutating and ignores out-of-range moves', () => {
    const list = ['a', 'b', 'c'];
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(list).toEqual(['a', 'b', 'c']);
    expect(moveItem(list, 0, 5)).toBe(list);
  });
});
