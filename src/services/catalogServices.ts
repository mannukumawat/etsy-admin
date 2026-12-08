import type { AdjustmentMode, AdjustmentReason, Category, CategoryWithCount, InventoryRow, ListQuery, ListResult, StockAdjustment } from '@/types';
import { applyAdjustment, stockState } from '@/utils/inventoryRules';
import { newId, SLUG_RE } from '@/utils/misc';
import { categoryScope } from '@/utils/categoryTree';
import { variantLabel } from '@/utils/productRules';
import { ApiError, mockRequest, validationError, type FieldIssue } from './api';
import { API_MODE, categoriesApi, inventoryApi } from '@/api';
import { ADMIN_ACTOR, db, nowIso } from './db';
import { runList, type ListConfig } from './query';

// ---------------------------------------------------------------------------------------------
// Categories — future API: /api/admin/categories
// ---------------------------------------------------------------------------------------------

export type CategoryInput = Omit<Category, 'id' | 'createdAt' | 'updatedAt'>;

function checkCategory(input: CategoryInput, selfId?: string) {
  const issues: FieldIssue[] = [];
  if (!input.name.en.trim()) issues.push({ path: 'name.en', message: 'English name is required.' });
  if (!SLUG_RE.test(input.slug)) issues.push({ path: 'slug', message: 'Use lowercase letters, numbers and single hyphens.' });
  else if (db.categories.some((c) => c.slug === input.slug && c.id !== selfId)) issues.push({ path: 'slug', message: 'Another category already uses this slug.' });
  if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0) issues.push({ path: 'displayOrder', message: 'Use a whole number, 0 or more.' });
  for (const key of ['imageId', 'bannerId'] as const) {
    const id = input[key];
    if (id && !db.media.some((m) => m.id === id)) issues.push({ path: key, message: 'Selected image no longer exists.' });
  }
  // Two-level tree: the parent must be an existing top-level category without products, and a
  // category that already has sub-categories cannot become a sub-category itself.
  if (input.parentId) {
    const parent = db.categories.find((c) => c.id === input.parentId);
    if (input.parentId === selfId) issues.push({ path: 'parentId', message: 'A category cannot be its own parent.' });
    else if (!parent) issues.push({ path: 'parentId', message: 'Choose an existing category.' });
    else if (parent.parentId) issues.push({ path: 'parentId', message: 'Parent must be a top-level category.' });
    else if (db.products.some((p) => p.categoryId === parent.id)) issues.push({ path: 'parentId', message: 'Parent has products. Move them to a sub-category first.' });
    if (selfId && db.categories.some((c) => c.parentId === selfId)) issues.push({ path: 'parentId', message: 'This category has sub-categories. Move or delete them first.' });
  }
  if (issues.length) throw validationError(issues);
}

const withCount = (c: Category): CategoryWithCount => ({ ...c, productCount: db.products.filter((p) => p.categoryId === c.id).length });

export const categoryService = {
  list(): Promise<CategoryWithCount[]> {
    if (API_MODE) return categoriesApi.fetchCategories();
    return mockRequest(() => [...db.categories].sort((a, b) => a.displayOrder - b.displayOrder || a.name.en.localeCompare(b.name.en)).map(withCount), [120, 300]);
  },

  create(input: CategoryInput): Promise<CategoryWithCount> {
    if (API_MODE) return categoriesApi.createCategory(input);
    return mockRequest(() => {
      checkCategory(input);
      const now = nowIso();
      const cat: Category = { ...input, id: db.categories.some((c) => c.id === input.slug) ? newId('cat') : input.slug, createdAt: now, updatedAt: now };
      db.categories.push(cat);
      return withCount(cat);
    });
  },

  update(id: string, input: CategoryInput): Promise<CategoryWithCount> {
    if (API_MODE) return categoriesApi.updateCategory(id, input);
    return mockRequest(() => {
      const cur = db.categories.find((c) => c.id === id);
      if (!cur) throw new ApiError('not_found', 'Category not found.');
      checkCategory(input, id);
      Object.assign(cur, input, { updatedAt: nowIso() });
      return withCount(cur);
    });
  },

  /** Deleting a category that still has products requires a reassignment target. */
  remove(id: string, reassignTo?: string): Promise<{ moved: number }> {
    if (API_MODE) return categoriesApi.deleteCategory(id, reassignTo);
    return mockRequest(() => {
      const cat = db.categories.find((c) => c.id === id);
      if (!cat) throw new ApiError('not_found', 'Category not found.');
      const childCount = db.categories.filter((c) => c.parentId === id).length;
      if (childCount) throw new ApiError('in_use', `This category has ${childCount} sub-categor${childCount === 1 ? 'y' : 'ies'}. Delete or move them first.`);
      const assigned = db.products.filter((p) => p.categoryId === id);
      if (assigned.length) {
        if (!reassignTo) throw new ApiError('in_use', `${assigned.length} products use this category. Choose another category for them first.`, [], { productCount: assigned.length });
        if (reassignTo === id || !db.categories.some((c) => c.id === reassignTo)) throw validationError([{ path: 'reassignTo', message: 'Choose a different, existing category.' }]);
        if (db.categories.some((c) => c.parentId === reassignTo)) throw validationError([{ path: 'reassignTo', message: 'Choose a sub-category (this category has sub-categories).' }]);
        const now = nowIso();
        assigned.forEach((p) => {
          p.categoryId = reassignTo;
          p.updatedAt = now;
        });
      }
      db.categories = db.categories.filter((c) => c.id !== id);
      db.homepage.draft.featuredCategoryIds = db.homepage.draft.featuredCategoryIds.filter((c) => c !== id);
      db.coupons.forEach((c) => (c.categoryIds = c.categoryIds.filter((x) => x !== id)));
      return { moved: assigned.length };
    });
  },
};

// ---------------------------------------------------------------------------------------------
// Inventory — future API: GET /api/admin/inventory, POST /api/admin/inventory/adjustments
// ---------------------------------------------------------------------------------------------

function inventoryRows(): InventoryRow[] {
  const lastAdjusted = new Map<string, string>();
  for (const a of db.adjustments) if (!lastAdjusted.has(a.variantId) || lastAdjusted.get(a.variantId)! < a.createdAt) lastAdjusted.set(a.variantId, a.createdAt);
  const mediaUrl = new Map(db.media.map((m) => [m.id, m.url]));
  return db.products.flatMap((p) =>
    p.variants.map((v) => ({
      productId: p.id,
      variantId: v.id,
      sku: v.sku,
      productName: p.name,
      variantLabel: variantLabel(p.options, v),
      imageUrl: mediaUrl.get(v.imageIds[0] ?? p.images[0]?.mediaId ?? '') ?? null,
      categoryId: p.categoryId,
      productStatus: p.status,
      stock: v.stock,
      lastAdjustedAt: lastAdjusted.get(v.id) ?? null,
    })),
  );
}

export interface AdjustInput {
  variantId: string;
  mode: AdjustmentMode;
  quantity: number;
  reason: AdjustmentReason;
  note: string;
}

function inventoryListConfig(threshold: number): ListConfig<InventoryRow> {
  return {
    search: (r) => `${r.sku} ${r.productName.en} ${r.productName.hi} ${r.variantLabel ?? ''}`,
    sorts: { stock: (r) => r.stock, sku: (r) => r.sku, product: (r) => r.productName.en, adjusted: (r) => r.lastAdjustedAt ?? '' },
    filters: {
      stock: (r, v) => stockState(r.stock, threshold) === v,
      category: (r, v) => !!r.categoryId && categoryScope(db.categories, v).has(r.categoryId),
      status: (r, v) => r.productStatus === v,
    },
    defaultSort: 'stock',
  };
}

export const inventoryService = {
  /**
   * M-I2: the low-stock threshold comes from LIVE settings (passed in by the page),
   * never from the in-memory seed — the list filter, the badges and the Dashboard
   * all classify against the same value now. M-I1: in API mode the search, filters,
   * sort and paging run on the server; the mock path keeps the client-side list so
   * demo mode behaves the same.
   */
  list(query: ListQuery, threshold?: number): Promise<ListResult<InventoryRow>> {
    const liveThreshold = threshold ?? db.settings.store.lowStockThreshold;
    if (API_MODE) {
      const sort = query.sort === 'sku' || query.sort === 'stock' ? query.sort : 'product';
      return inventoryApi
        .fetchInventory({
          q: query.q,
          stock: query.filters?.stock,
          category: query.filters?.category,
          status: query.filters?.status,
          navLink: query.filters?.navLink,
          sort,
          dir: query.dir,
          page: query.page,
          pageSize: query.pageSize,
        })
        .then((r) => ({ items: r.items, total: r.total ?? r.items.length, page: r.page ?? 1, pageSize: r.pageSize ?? query.pageSize ?? 25, pageCount: r.pageCount ?? 1 }));
    }
    return mockRequest(() => runList(inventoryRows(), query, inventoryListConfig(liveThreshold)));
  },

  adjust(input: AdjustInput): Promise<StockAdjustment> {
    if (API_MODE) return inventoryApi.adjustStock(input);
    return mockRequest(() => {
      const product = db.products.find((p) => p.variants.some((v) => v.id === input.variantId));
      const variant = product?.variants.find((v) => v.id === input.variantId);
      if (!product || !variant) throw new ApiError('not_found', 'Variant not found.');
      const issues: FieldIssue[] = [];
      if (input.reason === 'order_cancelled') issues.push({ path: 'reason', message: 'This reason is recorded automatically by order cancellations.' });
      if (input.reason === 'other' && input.note.trim().length < 3) issues.push({ path: 'note', message: 'Explain the adjustment when the reason is "Other".' });
      if (input.note.length > 300) issues.push({ path: 'note', message: 'Keep notes under 300 characters.' });
      const result = applyAdjustment(variant.stock, input.mode, input.quantity);
      if ('error' in result) issues.push({ path: 'quantity', message: result.error });
      if (issues.length) throw validationError(issues);
      const { after, delta } = result as { after: number; delta: number };
      const adj: StockAdjustment = {
        id: newId('adj'),
        productId: product.id,
        variantId: variant.id,
        sku: variant.sku,
        productName: product.name.en,
        variantLabel: variantLabel(product.options, variant),
        before: variant.stock,
        after,
        delta,
        reason: input.reason,
        note: input.note.trim(),
        createdAt: nowIso(),
        actor: ADMIN_ACTOR,
      };
      variant.stock = after;
      product.updatedAt = adj.createdAt;
      db.adjustments.unshift(adj);
      return adj;
    });
  },

  /**
   * M-I1: server-paged + filterable history in API mode (reason/actor/date/search);
   * the old `limit`-then-slice(200) over a hard-capped 500 is gone.
   */
  history(filter: { variantId?: string; q?: string; reason?: string; actor?: string; from?: string; to?: string; page?: number; pageSize?: number } = {}): Promise<ListResult<StockAdjustment>> {
    if (API_MODE) {
      return inventoryApi.fetchAdjustmentHistory(filter).then((r) => ({ items: r.items, total: r.total ?? r.items.length, page: r.page ?? 1, pageSize: r.pageSize ?? filter.pageSize ?? 25, pageCount: r.pageCount ?? 1 }));
    }
    return mockRequest(() => {
      const q = filter.q?.trim().toLowerCase();
      const rows = db.adjustments.filter(
        (a) =>
          (!filter.variantId || a.variantId === filter.variantId) &&
          (!q || `${a.sku} ${a.productName}`.toLowerCase().includes(q)) &&
          (!filter.reason || a.reason === filter.reason) &&
          (!filter.actor || a.actor.toLowerCase().includes(filter.actor.toLowerCase())) &&
          (!filter.from || a.createdAt.slice(0, 10) >= filter.from) &&
          (!filter.to || a.createdAt.slice(0, 10) <= filter.to),
      );
      const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 25));
      const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
      const page = Math.min(pageCount, Math.max(1, filter.page ?? 1));
      return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, pageCount };
    }, [120, 300]);
  },
};
