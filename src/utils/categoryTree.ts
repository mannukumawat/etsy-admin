import type { Category } from '@/types';

/** One row of the flattened category tree, ready for a dropdown or a list. */
export interface CategoryTreeRow<T extends Category = Category> {
  category: T;
  depth: 0 | 1;
  /** "Rugs" or "Rugs › Runner". */
  label: string;
  children: T[];
  /** Products live on leaf categories only: a category that has sub-categories cannot be picked for a product. */
  selectable: boolean;
}

const byOrder = (a: Category, b: Category) => a.displayOrder - b.displayOrder || a.name.en.localeCompare(b.name.en);

/**
 * Flattens the 2-level category tree: each top-level category followed by its sub-categories.
 * A sub-category whose parent is missing from the list is shown as top-level so it never disappears.
 */
export function flattenCategories<T extends Category>(categories: T[]): CategoryTreeRow<T>[] {
  const ids = new Set(categories.map((c) => c.id));
  const roots = categories.filter((c) => !c.parentId || !ids.has(c.parentId)).sort(byOrder);
  const rows: CategoryTreeRow<T>[] = [];
  for (const root of roots) {
    const children = categories.filter((c) => c.parentId === root.id).sort(byOrder);
    rows.push({ category: root, depth: 0, label: root.name.en, children, selectable: children.length === 0 });
    for (const child of children) rows.push({ category: child, depth: 1, label: `${root.name.en} › ${child.name.en}`, children: [], selectable: true });
  }
  return rows;
}

/** The category plus its sub-categories: what a "filter by category" must match. */
export function categoryScope(categories: Pick<Category, 'id' | 'parentId'>[], id: string): Set<string> {
  return new Set([id, ...categories.filter((c) => c.parentId === id).map((c) => c.id)]);
}

/** "Rugs › Runner" for a sub-category, "Rugs" for a top-level one. */
export function categoryPath(categories: Category[], id: string | null | undefined): string | null {
  if (!id) return null;
  const c = categories.find((x) => x.id === id);
  if (!c) return null;
  const parent = c.parentId ? categories.find((x) => x.id === c.parentId) : undefined;
  return parent ? `${parent.name.en} › ${c.name.en}` : c.name.en;
}

/** Dropdown options for a filter: parent first, then its children indented. Choosing a parent also filters its children. */
export function categoryFilterOptions(categories: Category[]): Array<{ value: string; label: string }> {
  return flattenCategories(categories).map((r) => ({ value: r.category.id, label: r.depth === 1 ? `— ${r.category.name.en}` : r.category.name.en }));
}
