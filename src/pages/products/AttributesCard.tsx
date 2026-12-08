import { useEffect, useMemo, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { API_MODE, attributesApi } from '@/api';
import { SearchableChecklist } from '@/components/settings/Choices';
import { Notice } from '@/components/ui/Feedback';
import { FieldError } from '@/components/ui/Form';
import { Card } from '@/components/ui/Page';
import { useQuery } from '@/hooks/useQuery';
import { categoryService } from '@/services/catalogServices';
import { applicableAttributes, attributeLimit, categoryChain, pruneSelection, toggleValue } from '@/utils/attributes';
import type { ProductForm } from './ProductEditorPage';

/**
 * Structured attributes (Shape, Pattern, Room ...) for the chosen category. An attribute with no category
 * assignment shows for every category; one assigned to a category also shows for its sub-categories.
 * Changing the category removes values of attributes that no longer apply (with a notice).
 * Live API only: the mock layer has no attribute data.
 */
export function AttributesCard() {
  const { control, setValue, formState } = useFormContext<ProductForm>();
  const categoryId = useWatch({ control, name: 'categoryId' });
  const selected = (useWatch({ control, name: 'attributes' }) ?? {}) as Record<string, string[]>;
  const { data: attributes } = useQuery('attributes', () => (API_MODE ? attributesApi.fetchAttributes() : Promise.resolve([])));
  const { data: categories } = useQuery('categories', () => categoryService.list());
  const [notice, setNotice] = useState<string | null>(null);

  const chain = useMemo(() => categoryChain(categories ?? [], categoryId), [categories, categoryId]);
  const applicable = useMemo(() => applicableAttributes(attributes ?? [], chain), [attributes, chain]);

  // Category changed: drop selections that no longer apply.
  useEffect(() => {
    if (!attributes || !categories) return;
    const { next, removed } = pruneSelection(selected, attributes, chain);
    if (removed.length) {
      setValue('attributes', next, { shouldDirty: true });
      setNotice(`Removed ${removed.join(', ')} because ${removed.length === 1 ? 'it does' : 'they do'} not apply to this category.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the category / definitions changing
  }, [chain, attributes, categories]);

  if (!API_MODE || !attributes || applicable.length === 0) return null;

  const setFor = (id: string, values: string[]) => {
    const next = { ...selected };
    if (values.length) next[id] = values; else delete next[id];
    setValue('attributes', next, { shouldDirty: true });
    setNotice(null);
  };
  const errors = formState.errors.attributes as Record<string, { message?: string }> | undefined;

  return (
    <Card title="Attributes" description="Help buyers find this item with the shop's search filters.">
      <div className="space-y-5">
        {notice && <Notice tone="info">{notice}</Notice>}
        {applicable.map((a) => {
          const value = selected[a.id] ?? [];
          const limit = attributeLimit(a);
          const err = errors?.[a.id]?.message;
          if (a.inputType === 'single') {
            return (
              <div key={a.id}>
                <label htmlFor={`attr-${a.id}`} className="label">{a.name}</label>
                <select id={`attr-${a.id}`} className="input w-full" value={value[0] ?? ''} onChange={(e) => setFor(a.id, e.target.value ? toggleValue([], e.target.value, a) : [])} aria-invalid={err ? true : undefined}>
                  <option value="">Choose {a.name.toLowerCase()}</option>
                  {a.values.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
                <FieldError message={err} />
              </div>
            );
          }
          return (
            <div key={a.id}>
              <SearchableChecklist
                legend={a.name}
                hint={`Select up to ${limit}. ${value.length}/${limit} selected.`}
                searchPlaceholder={`Search ${a.name.toLowerCase()}`}
                items={a.values.map((v) => ({ id: v.id, label: v.label, disabled: !value.includes(v.id) && value.length >= limit }))}
                value={value}
                onChange={(next) => setFor(a.id, next.slice(0, limit))}
                error={err}
              />
            </div>
          );
        })}
      </div>
    </Card>
  );
}
