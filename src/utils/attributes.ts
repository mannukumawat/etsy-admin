import type { Category } from '@/types';
import type { AdminAttribute } from '@/api/attributes';

// Mirrors the backend rules (etsy-backend/src/modules/attributes/attribute.rules.ts) for instant feedback in the editor.
// The server stays the authority.

export const MAX_ATTRIBUTE_VALUES = 100;
export const ATTRIBUTE_NAME_MAX = 60;
export const ATTRIBUTE_VALUE_MAX = 60;

/** How many values a product may pick (single = 1). */
export function attributeLimit(a: Pick<AdminAttribute, 'inputType' | 'maxSelect'>): number {
  return a.inputType === 'single' ? 1 : Math.max(1, a.maxSelect ?? 1);
}

/** The category and its parent (leaf first). */
export function categoryChain(categories: Pick<Category, 'id' | 'parentId'>[], categoryId: string | null | undefined): string[] {
  if (!categoryId) return [];
  const c = categories.find((x) => x.id === categoryId);
  if (!c) return [categoryId];
  return c.parentId ? [c.id, c.parentId] : [c.id];
}

/** An attribute with no categories applies everywhere; otherwise a category in the chain must be listed (sub-categories inherit). */
export function isAttributeApplicable(a: Pick<AdminAttribute, 'isActive' | 'categoryIds'>, chain: string[]): boolean {
  if (!a.isActive) return false;
  return a.categoryIds.length === 0 || chain.some((id) => a.categoryIds.includes(id));
}

export function applicableAttributes(attributes: AdminAttribute[], chain: string[]): AdminAttribute[] {
  return attributes.filter((a) => isAttributeApplicable(a, chain));
}

/** Drops selections for attributes that no longer apply (after a category change); returns the names that were removed. */
export function pruneSelection(
  selected: Record<string, string[]>,
  attributes: AdminAttribute[],
  chain: string[],
): { next: Record<string, string[]>; removed: string[] } {
  const next: Record<string, string[]> = {};
  const removed: string[] = [];
  for (const [id, values] of Object.entries(selected)) {
    if (!values.length) continue;
    const def = attributes.find((a) => a.id === id);
    if (def && isAttributeApplicable(def, chain)) next[id] = values;
    else removed.push(def?.name ?? id);
  }
  return { next, removed };
}

/** Toggle one value respecting the limit. Single attributes replace; multi attributes stop at the limit. */
export function toggleValue(current: string[], valueId: string, a: Pick<AdminAttribute, 'inputType' | 'maxSelect'>): string[] {
  if (a.inputType === 'single') return current[0] === valueId ? [] : [valueId];
  if (current.includes(valueId)) return current.filter((v) => v !== valueId);
  return current.length >= attributeLimit(a) ? current : [...current, valueId];
}

export interface AttributeDraft {
  name: string;
  key: string;
  inputType: 'single' | 'multi';
  maxSelect: number | null;
  values: Array<{ id?: string; label: string }>;
}

export const slugKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Field-level errors for the attribute form (empty object = valid). */
export function validateAttributeDraft(d: AttributeDraft, isNew: boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!d.name.trim()) errors.name = 'Name is required.';
  if (isNew && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.key)) errors.key = 'Use lowercase letters, numbers and single hyphens.';
  const labels = d.values.map((v) => v.label.trim().toLowerCase());
  if (labels.length === 0) errors.values = 'Add at least one value.';
  else if (labels.some((l) => !l)) errors.values = 'Values cannot be empty.';
  else if (new Set(labels).size !== labels.length) errors.values = 'Each value must be unique.';
  else if (labels.length > MAX_ATTRIBUTE_VALUES) errors.values = `Use at most ${MAX_ATTRIBUTE_VALUES} values.`;
  if (d.inputType === 'multi' && d.maxSelect !== null && (d.maxSelect < 1 || d.maxSelect > d.values.length)) {
    errors.maxSelect = 'Use a number from 1 to the number of values.';
  }
  return errors;
}
