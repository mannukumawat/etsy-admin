import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import { API_MODE, attributesApi } from '@/api';
import type { AdminAttribute, AttributeInput } from '@/api/attributes';
import { SearchableChecklist } from '@/components/settings/Choices';
import { Button, IconButton } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Dialog';
import { Badge, EmptyState, Notice } from '@/components/ui/Feedback';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Form';
import { Menu } from '@/components/ui/Menu';
import { PageHeader } from '@/components/ui/Page';
import { usePageMeta } from '@/hooks/misc';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { categoryService } from '@/services/catalogServices';
import { errorMessage } from '@/services/api';
import { confirmAction, toast } from '@/store';
import {
  ATTRIBUTE_NAME_MAX,
  ATTRIBUTE_VALUE_MAX,
  MAX_ATTRIBUTE_VALUES,
  slugKey,
  validateAttributeDraft,
} from '@/utils/attributes';
import { flattenCategories } from '@/utils/categoryTree';
import { pluralize } from '@/utils/misc';

interface Draft {
  name: string;
  key: string;
  inputType: 'single' | 'multi';
  maxSelect: string;
  isActive: boolean;
  position: number;
  values: Array<{ id?: string; label: string }>;
  categoryIds: string[];
}

const blank = (): Draft => ({ name: '', key: '', inputType: 'single', maxSelect: '3', isActive: true, position: 100, values: [], categoryIds: [] });
const fromAttribute = (a: AdminAttribute): Draft => ({
  name: a.name, key: a.key, inputType: a.inputType, maxSelect: String(a.maxSelect ?? 3), isActive: a.isActive, position: a.position,
  values: a.values.map((v) => ({ id: v.id, label: v.label })), categoryIds: a.categoryIds,
});

function AttributeModal({ attribute, onClose }: { attribute: AdminAttribute | null; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => (attribute ? fromAttribute(attribute) : blank()));
  const [keyTouched, setKeyTouched] = useState(!!attribute);
  const [newValue, setNewValue] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const { data: categories } = useQuery('categories', () => categoryService.list());
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const maxSelect = draft.inputType === 'multi' ? Number(draft.maxSelect) || null : null;
  const errors = validateAttributeDraft({ name: draft.name, key: draft.key, inputType: draft.inputType, maxSelect, values: draft.values }, !attribute);
  const items = useMemo(
    () => flattenCategories(categories ?? []).map((r) => ({ id: r.category.id, label: r.label })),
    [categories],
  );

  const addValue = () => {
    const label = newValue.trim();
    if (!label || draft.values.length >= MAX_ATTRIBUTE_VALUES) return;
    if (draft.values.some((v) => v.label.trim().toLowerCase() === label.toLowerCase())) return;
    set('values', [...draft.values, { label }]);
    setNewValue('');
  };
  const move = (index: number, dir: -1 | 1) => {
    const next = [...draft.values];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    set('values', next);
  };

  const submit = async () => {
    setShowErrors(true);
    if (Object.keys(errors).length) return;
    const input: AttributeInput = {
      key: draft.key,
      name: draft.name.trim(),
      inputType: draft.inputType,
      maxSelect,
      position: draft.position,
      isActive: draft.isActive,
      values: draft.values.map((v) => ({ ...v, label: v.label.trim() })),
      categoryIds: draft.categoryIds,
    };
    setSaving(true);
    setServerError(null);
    try {
      if (attribute) await attributesApi.updateAttribute(attribute.id, input);
      else await attributesApi.createAttribute(input);
      invalidate('attributes');
      toast(attribute ? 'Attribute saved.' : 'Attribute created.', 'success');
      onClose();
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={attribute ? `Edit attribute · ${attribute.name}` : 'New attribute'}
      description="Structured fields buyers can filter by, such as Shape or Room."
      size="lg"
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={saving} onClick={submit}>{attribute ? 'Save attribute' : 'Create attribute'}</Button>
        </div>
      )}
    >
      <div className="space-y-5">
        {serverError && <Notice tone="error">{serverError}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Name"
            required
            value={draft.name}
            maxLength={ATTRIBUTE_NAME_MAX}
            error={showErrors ? errors.name : undefined}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value, key: keyTouched ? d.key : slugKey(e.target.value) }))}
          />
          <TextField
            label="Key"
            required
            value={draft.key}
            disabled={!!attribute}
            hint={attribute ? 'The key is fixed once created.' : 'Used in Excel columns (attr_<key>).'}
            error={showErrors ? errors.key : undefined}
            onChange={(e) => { setKeyTouched(true); set('key', e.target.value); }}
          />
          <SelectField label="Choices" value={draft.inputType} onChange={(e) => set('inputType', e.target.value as Draft['inputType'])}>
            <option value="single">One value per product</option>
            <option value="multi">More than one value</option>
          </SelectField>
          {draft.inputType === 'multi' && (
            <TextField label="Maximum values per product" type="number" min={1} value={draft.maxSelect} error={showErrors ? errors.maxSelect : undefined} onChange={(e) => set('maxSelect', e.target.value)} />
          )}
        </div>
        <CheckboxField label="Active" checked={draft.isActive} onChange={(e) => set('isActive', e.target.checked)} />

        <div>
          <p className="label">Values</p>
          <div className="flex items-center gap-2">
            <input
              className="input flex-1"
              value={newValue}
              maxLength={ATTRIBUTE_VALUE_MAX}
              placeholder="Add a value…"
              onChange={(e) => setNewValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addValue(); } }}
            />
            <Button variant="outline" disabled={!newValue.trim() || draft.values.length >= MAX_ATTRIBUTE_VALUES} onClick={addValue}>Add</Button>
          </div>
          <p className="mt-1.5 text-xs text-ink-muted num">{draft.values.length}/{MAX_ATTRIBUTE_VALUES} values used</p>
          {showErrors && errors.values && <p className="mt-1 text-[13px] text-red-700">{errors.values}</p>}
          {draft.values.length > 0 && (
            <ol className="mt-3 max-h-64 divide-y divide-sand-200 overflow-auto rounded-lg border border-sand-200">
              {draft.values.map((v, i) => (
                <li key={v.id ?? `new-${i}`} className="flex items-center gap-2 px-3 py-1.5">
                  <input
                    aria-label={`Value ${i + 1}`}
                    className="input h-8 flex-1 py-1"
                    value={v.label}
                    maxLength={ATTRIBUTE_VALUE_MAX}
                    onChange={(e) => set('values', draft.values.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                  />
                  <IconButton size="sm" label={`Move ${v.label} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" aria-hidden /></IconButton>
                  <IconButton size="sm" label={`Move ${v.label} down`} disabled={i === draft.values.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" aria-hidden /></IconButton>
                  <IconButton size="sm" label={`Remove ${v.label}`} onClick={() => set('values', draft.values.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-red-600" aria-hidden /></IconButton>
                </li>
              ))}
            </ol>
          )}
          {attribute && <p className="mt-2 text-xs text-ink-muted">Removing a value removes it from every product that uses it.</p>}
        </div>

        <SearchableChecklist
          legend="Categories"
          hint="Leave empty to show this attribute for every category. Choosing a category also covers its sub-categories."
          items={items}
          value={draft.categoryIds}
          onChange={(next) => set('categoryIds', next)}
          searchPlaceholder="Search categories"
        />
      </div>
    </Modal>
  );
}

export default function AttributesPage() {
  usePageMeta('Attributes');
  const { data, isLoading: loading, error, refetch } = useQuery('attributes', () => (API_MODE ? attributesApi.fetchAttributes() : Promise.resolve([])));
  const { data: categories } = useQuery('categories', () => categoryService.list());
  const [editing, setEditing] = useState<AdminAttribute | 'new' | null>(null);
  const names = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c.name.en] as [string, string])), [categories]);

  const remove = async (a: AdminAttribute) => {
    const body = a.productCount ? `${pluralize(a.productCount, 'selection')} on products will be removed too.` : 'No product uses it yet.';
    if (!(await confirmAction({ title: `Delete “${a.name}”?`, body, confirmLabel: 'Delete', tone: 'danger' }))) return;
    try { await attributesApi.deleteAttribute(a.id); invalidate('attributes'); toast('Attribute deleted.', 'success'); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  const scope = (a: AdminAttribute) => {
    if (a.categoryIds.length === 0) return 'All categories';
    const shown = a.categoryIds.slice(0, 2).map((id) => names.get(id) ?? id).join(', ');
    return a.categoryIds.length > 2 ? `${shown} +${a.categoryIds.length - 2}` : shown;
  };

  const columns: Column<AdminAttribute>[] = [
    { key: 'name', header: 'Attribute', cell: (a) => <span className="font-medium">{a.name}</span> },
    { key: 'type', header: 'Choices', cell: (a) => (a.inputType === 'single' ? 'One value' : `Up to ${a.maxSelect ?? 1}`), hideBelow: 'sm' },
    { key: 'values', header: 'Values', cell: (a) => <span title={a.values.map((v) => v.label).join(', ')}>{a.values.length}</span>, hideBelow: 'sm' },
    { key: 'cats', header: 'Categories', cell: scope, hideBelow: 'md' },
    { key: 'products', header: 'Products', cell: (a) => <span className="num">{a.productCount}</span>, hideBelow: 'lg' },
    { key: 'status', header: 'Status', cell: (a) => <Badge tone={a.isActive ? 'success' : 'neutral'}>{a.isActive ? 'Active' : 'Inactive'}</Badge> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (a) => (
        <Menu
          label={`Actions for ${a.name}`}
          items={[
            { label: 'Edit', icon: <Pencil className="h-4 w-4" aria-hidden />, onSelect: () => setEditing(a) },
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" aria-hidden />, danger: true, onSelect: () => void remove(a) },
          ]}
        />
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        description="Structured fields such as Shape, Pattern or Room. Buyers can filter the shop by them; set them on each product's Item Options tab."
        actions={API_MODE ? <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setEditing('new')}>New attribute</Button> : undefined}
      />
      {!API_MODE && <Notice tone="info">Attributes are stored on the server. Connect the admin to the live API to manage them.</Notice>}
      {API_MODE && (
        <DataTable
          caption="Attributes"
          columns={columns}
          rows={data}
          getRowId={(a) => a.id}
          loading={loading}
          error={error}
          onRetry={refetch}
          empty={<EmptyState icon={<ListChecks className="h-6 w-6" aria-hidden />} title="No attributes yet" body="Create an attribute to let buyers filter by it." action={<Button onClick={() => setEditing('new')}>New attribute</Button>} />}
        />
      )}
      {editing && <AttributeModal key={editing === 'new' ? 'new' : editing.id} attribute={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
