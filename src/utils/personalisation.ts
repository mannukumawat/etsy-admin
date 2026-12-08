import type { PersonalisationType, ProductPersonalisation } from '@/types';
import { newId } from './misc';

// Personalisation = custom fields the buyer fills in on the product page (Etsy "Personalisation").
// Limits mirror the backend (personalisation.rules.ts) so the editor and the API agree.

export const MAX_PERSONALISATIONS = 5;
export const MAX_PERSONALISATION_OPTIONS = 30;
export const PERSONALISATION_TITLE_MAX = 45;
export const PERSONALISATION_OPTION_MAX = 60;
export const PERSONALISATION_INSTRUCTIONS_MAX = 200;
export const PERSONALISATION_DEFAULT_MAX_LENGTH = 256;
export const PERSONALISATION_MAX_TEXT_LENGTH = 1000;
export const PERSONALISATION_TITLE_ERROR = 'Give your personalisation field a title.';

export function blankPersonalisation(type: PersonalisationType = 'text'): ProductPersonalisation {
  return { id: newId('pers'), title: '', type, required: false, maxLength: PERSONALISATION_DEFAULT_MAX_LENGTH, instructions: '', options: [] };
}

/** Adds an option label; returns the same list when it is blank, a duplicate (case-insensitive) or the cap is reached. */
export function addPersonalisationOption(options: ProductPersonalisation['options'], rawLabel: string): ProductPersonalisation['options'] {
  const label = rawLabel.trim().slice(0, PERSONALISATION_OPTION_MAX);
  if (!label || options.length >= MAX_PERSONALISATION_OPTIONS) return options;
  if (options.some((o) => o.label.toLowerCase() === label.toLowerCase())) return options;
  return [...options, { id: newId('popt'), label }];
}

/** Validation for one field draft (modal): returns the first problem per input, or {} when it can be saved. */
export function validatePersonalisationDraft(f: ProductPersonalisation): { title?: string; options?: string; maxLength?: string } {
  const errors: { title?: string; options?: string; maxLength?: string } = {};
  const title = f.title.trim();
  if (!title) errors.title = PERSONALISATION_TITLE_ERROR;
  else if (title.length > PERSONALISATION_TITLE_MAX) errors.title = `At most ${PERSONALISATION_TITLE_MAX} characters.`;
  if (f.type === 'list' && f.options.length === 0) errors.options = 'Add at least one option.';
  if (f.type === 'text' && (!Number.isInteger(f.maxLength) || f.maxLength < 1 || f.maxLength > PERSONALISATION_MAX_TEXT_LENGTH)) {
    errors.maxLength = `Use a whole number from 1 to ${PERSONALISATION_MAX_TEXT_LENGTH}.`;
  }
  return errors;
}

/** Moves item `from` to index `to` (used by the up/down buttons). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Issues for a whole product (shared by the editor's pre-save check and the mock service). */
export function personalisationIssues(fields: ProductPersonalisation[] | undefined): Array<{ path: string; message: string }> {
  const issues: Array<{ path: string; message: string }> = [];
  const list = fields ?? [];
  if (list.length > MAX_PERSONALISATIONS) issues.push({ path: 'personalisations', message: `Use at most ${MAX_PERSONALISATIONS} personalisation fields.` });
  list.forEach((f, i) => {
    const e = validatePersonalisationDraft(f);
    if (e.title) issues.push({ path: `personalisations.${i}.title`, message: e.title });
    if (e.options) issues.push({ path: `personalisations.${i}.options`, message: 'Add at least one option to a list field.' });
    if (e.maxLength) issues.push({ path: `personalisations.${i}.maxLength`, message: e.maxLength });
    const labels = new Set<string>();
    f.options.forEach((o, oi) => {
      const key = o.label.trim().toLowerCase();
      if (labels.has(key)) issues.push({ path: `personalisations.${i}.options.${oi}.label`, message: 'Duplicate option in this field.' });
      labels.add(key);
    });
  });
  return issues;
}
