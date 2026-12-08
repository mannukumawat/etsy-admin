import { useEffect, useState } from 'react';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Dialog';
import { CheckboxField, FieldError, TextField } from '@/components/ui/Form';
import { Card } from '@/components/ui/Page';
import type { PersonalisationType, ProductPersonalisation } from '@/types';
import { cn } from '@/utils/misc';
import {
  MAX_PERSONALISATIONS,
  MAX_PERSONALISATION_OPTIONS,
  PERSONALISATION_INSTRUCTIONS_MAX,
  PERSONALISATION_OPTION_MAX,
  PERSONALISATION_TITLE_MAX,
  addPersonalisationOption,
  blankPersonalisation,
  moveItem,
  validatePersonalisationDraft,
} from '@/utils/personalisation';
import type { ProductForm } from './ProductEditorPage';

/** What the buyer will see for one field — the live preview inside the modal. */
function BuyerPreview({ field }: { field: ProductPersonalisation }) {
  const title = field.title.trim() || 'Field title';
  return (
    <div className="rounded-lg border border-sand-200 bg-sand-50 p-4" aria-label="What buyers will see">
      <p className="mb-3 text-[13px] font-semibold text-ink">What buyers will see</p>
      <div className="rounded-lg border border-sand-200 bg-white p-3">
        <p className="text-sm font-medium text-ink">
          {title}
          {!field.required && <span className="ml-1 font-normal text-ink-muted">(optional)</span>}
        </p>
        {field.instructions.trim() && <p className="mt-0.5 text-xs text-ink-muted">{field.instructions.trim()}</p>}
        {field.type === 'list' ? (
          <select disabled aria-label={title} className="input mt-2 w-full" defaultValue="">
            <option value="">Select an option</option>
            {field.options.map((o) => <option key={o.id}>{o.label}</option>)}
          </select>
        ) : (
          <>
            <textarea disabled aria-label={title} rows={3} className="input mt-2 w-full resize-none" />
            <p className="mt-0.5 text-right text-2xs text-ink-faint num">0/{field.maxLength || 0}</p>
          </>
        )}
      </div>
    </div>
  );
}

const TYPE_LABEL: Record<PersonalisationType, string> = { text: 'Text box', list: 'List of options' };

function PersonalisationModal({
  open,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: ProductPersonalisation | null;
  onClose: () => void;
  onSave: (field: ProductPersonalisation) => void;
}) {
  const [draft, setDraft] = useState<ProductPersonalisation>(blankPersonalisation());
  const [optionInput, setOptionInput] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open || !initial) return;
    setDraft(initial);
    setOptionInput('');
    setSubmitted(false);
  }, [open, initial]);

  if (!initial) return null;
  const errors = validatePersonalisationDraft(draft);
  // The title error shows once the owner tried to continue or has typed and cleared it.
  const showTitleError = submitted && errors.title;
  const addOption = () => {
    setDraft((d) => ({ ...d, options: addPersonalisationOption(d.options, optionInput) }));
    setOptionInput('');
  };
  const trySave = () => {
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    onSave({ ...draft, title: draft.title.trim(), instructions: draft.instructions.trim() });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial.title ? 'Edit personalisation field' : 'Add list of options'}
      description="Collect details from buyers, like a custom size or a name. They will not change your stock."
      size="xl"
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={trySave}>Done</Button>
        </div>
      )}
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-5">
          <div>
            <TextField
              id="pers-title"
              label="Field title"
              required
              hint="Create a title to describe the detail you need"
              placeholder="E.g., Font choice, thread colour, fabric colour"
              maxLength={PERSONALISATION_TITLE_MAX}
              value={draft.title}
              error={showTitleError ? errors.title : undefined}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            />
            <p className="mt-0.5 text-right text-2xs text-ink-faint num">{draft.title.length}/{PERSONALISATION_TITLE_MAX}</p>
          </div>

          <div role="radiogroup" aria-label="Field type" className="inline-flex rounded-lg border border-sand-300 p-0.5">
            {(['text', 'list'] as const).map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={draft.type === type}
                onClick={() => setDraft((d) => ({ ...d, type }))}
                className={cn('rounded-md px-3 py-1.5 text-[13px] font-medium', draft.type === type ? 'bg-ink text-white' : 'text-ink-soft hover:bg-sand-100')}
              >
                {TYPE_LABEL[type]}
              </button>
            ))}
          </div>

          <CheckboxField
            label="This field is required"
            description="Buyers cannot add the item to their basket without filling it in."
            checked={draft.required}
            onChange={(e) => setDraft((d) => ({ ...d, required: e.target.checked }))}
          />

          <TextField
            id="pers-instructions"
            label="Instructions for buyers"
            hint="Optional. Shown under the field title."
            maxLength={PERSONALISATION_INSTRUCTIONS_MAX}
            value={draft.instructions}
            onChange={(e) => setDraft((d) => ({ ...d, instructions: e.target.value }))}
          />

          {draft.type === 'text' ? (
            <TextField
              id="pers-max"
              label="Maximum characters"
              type="number"
              min={1}
              max={1000}
              step={1}
              value={Number.isNaN(draft.maxLength) ? '' : draft.maxLength}
              error={submitted ? errors.maxLength : undefined}
              onChange={(e) => setDraft((d) => ({ ...d, maxLength: e.target.value === '' ? Number.NaN : Number(e.target.value) }))}
            />
          ) : (
            <div>
              <p className="label">Options</p>
              <div className="flex items-center gap-2">
                <input
                  value={optionInput}
                  onChange={(e) => setOptionInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOption(); } }}
                  placeholder="Enter an option"
                  aria-label="New option"
                  maxLength={PERSONALISATION_OPTION_MAX}
                  className="input w-full"
                />
                <Button variant="outline" disabled={!optionInput.trim() || draft.options.length >= MAX_PERSONALISATION_OPTIONS} onClick={addOption}>Add</Button>
              </div>
              <p className="mt-1.5 text-xs text-ink-muted num">{draft.options.length}/{MAX_PERSONALISATION_OPTIONS} options used</p>
              {submitted && errors.options && <FieldError message={errors.options} />}
              {draft.options.length > 0 && (
                <ol className="mt-3 divide-y divide-sand-200 rounded-lg border border-sand-200">
                  {draft.options.map((o, index) => (
                    <li key={o.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="flex-1 text-sm">{o.label}</span>
                      <IconButton size="sm" label={`Move ${o.label} up`} disabled={index === 0} onClick={() => setDraft((d) => ({ ...d, options: moveItem(d.options, index, index - 1) }))}>
                        <ArrowUp className="h-4 w-4" aria-hidden />
                      </IconButton>
                      <IconButton size="sm" label={`Move ${o.label} down`} disabled={index === draft.options.length - 1} onClick={() => setDraft((d) => ({ ...d, options: moveItem(d.options, index, index + 1) }))}>
                        <ArrowDown className="h-4 w-4" aria-hidden />
                      </IconButton>
                      <IconButton size="sm" label={`Remove ${o.label}`} onClick={() => setDraft((d) => ({ ...d, options: d.options.filter((x) => x.id !== o.id) }))}>
                        <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                      </IconButton>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
        <div className="md:sticky md:top-0 md:self-start">
          <BuyerPreview field={draft} />
        </div>
      </div>
    </Modal>
  );
}

/** Item Options tab: up to 5 buyer-filled custom fields per product. */
export function PersonalisationCard() {
  const { control, formState } = useFormContext<ProductForm>();
  const fields = useFieldArray({ control, name: 'personalisations', keyName: 'key' });
  const watched = useWatch({ control, name: 'personalisations' }) ?? [];
  const [editing, setEditing] = useState<{ index: number | null; field: ProductPersonalisation } | null>(null);
  const atLimit = fields.fields.length >= MAX_PERSONALISATIONS;
  const rootError = (formState.errors.personalisations as { message?: string; root?: { message?: string } } | undefined);

  return (
    <Card
      title="Personalisation"
      description={`Let buyers give you details (up to ${MAX_PERSONALISATIONS} fields), like a custom size or a name. Their answers appear on the order.`}
      actions={(
        <Button
          variant="outline"
          icon={<Plus className="h-4 w-4" aria-hidden />}
          disabled={atLimit}
          onClick={() => setEditing({ index: null, field: blankPersonalisation() })}
        >
          Add field
        </Button>
      )}
    >
      {fields.fields.length === 0 ? (
        <p className="text-[13px] text-ink-muted">No personalisation. Buyers add this product to the basket without filling in any extra details.</p>
      ) : (
        <ul className="divide-y divide-sand-200 rounded-lg border border-sand-200">
          {fields.fields.map((f, index) => {
            const field = (watched[index] ?? f) as ProductPersonalisation;
            return (
              <li key={f.key} className="flex items-center gap-3 px-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{field.title}</p>
                  <p className="text-xs text-ink-muted">
                    {TYPE_LABEL[field.type]}
                    {field.type === 'list' ? ` · ${field.options.length} option${field.options.length === 1 ? '' : 's'}` : ` · up to ${field.maxLength} characters`}
                    {field.required ? ' · Required' : ' · Optional'}
                  </p>
                </div>
                <IconButton size="sm" label={`Move ${field.title} up`} disabled={index === 0} onClick={() => fields.move(index, index - 1)}>
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton size="sm" label={`Move ${field.title} down`} disabled={index === fields.fields.length - 1} onClick={() => fields.move(index, index + 1)}>
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton size="sm" label={`Edit ${field.title}`} onClick={() => setEditing({ index, field })}>
                  <Pencil className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton size="sm" label={`Remove ${field.title}`} onClick={() => fields.remove(index)}>
                  <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      {rootError?.message && <p className="mt-2 text-[13px] text-red-700">{rootError.message}</p>}
      <PersonalisationModal
        open={!!editing}
        initial={editing?.field ?? null}
        onClose={() => setEditing(null)}
        onSave={(field) => {
          if (editing?.index === null || editing === null) fields.append(field);
          else fields.update(editing.index, field);
          setEditing(null);
        }}
      />
    </Card>
  );
}
