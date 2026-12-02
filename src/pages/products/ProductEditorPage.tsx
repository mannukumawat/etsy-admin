import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, FormProvider, useFieldArray, useForm, useFormContext, useWatch, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { MediaPickerModal, useMediaMap } from '@/components/media/MediaPicker';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog, Modal } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { CheckboxField, SelectField, TextareaField, TextField } from '@/components/ui/Form';
import { ContentLangProvider, LocalizedField } from '@/components/ui/LocalizedField';
import { ActionBar, Card } from '@/components/ui/Page';
import { ProductStatusBadge, StockBadge } from '@/components/ui/StatusBadges';
import { usePageMeta, useSettings } from '@/hooks/misc';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { ApiError, errorMessage } from '@/services/api';
import { categoryService } from '@/services/catalogServices';
import { API_MODE, collectionsApi, itemGroupsApi, navLinksApi, productsApi } from '@/api';
import { mediaService } from '@/services/contentServices';
import { productService } from '@/services/productService';
import { confirmAction, toast } from '@/store';
import type { Product, ProductInput, ProductStatus } from '@/types';
import { formatDateTime } from '@/utils/dates';
import { localized, num, numOrNull } from '@/utils/forms';
import { stockState } from '@/utils/inventoryRules';
import { cn, newId, slugify, SLUG_RE } from '@/utils/misc';
import { convertFromUsd, formatWithCode, toMajor, toMinor } from '@/utils/money';
import { comboKey, optionCombos, syncVariants, validateProduct, variantLabel, type Issue } from '@/utils/productRules';

// ---------------------------------------------------------------------------------------------
// Form model (prices in MAJOR USD units while editing; converted to minor units on save)
// ---------------------------------------------------------------------------------------------

const money = z.number({ invalid_type_error: 'Enter an amount.' }).min(0, 'Cannot be negative.');
const optionalMoney = z.number().positive('Must be above zero, or leave empty.').nullable();
const dim = z.number().min(0, 'Cannot be negative.').nullable();

const schema = z.object({
  name: localized(true, 120),
  shortDescription: localized(false, 200),
  description: localized(false, 5000),
  materials: localized(false, 500),
  care: localized(false, 1000),
  slug: z.string().trim().regex(SLUG_RE, 'Use lowercase letters, numbers and single hyphens.'),
  categoryId: z.string().optional().nullable(),
  itemGroupId: z.string().nullable().optional(),
  navLinkId: z.string().nullable().optional(),
  collectionId: z.string().nullable().optional(),
  barcode: z.string().trim().max(64, 'At most 64 characters.'),
  costPrice: optionalMoney,
  tagsText: z.string().max(700),
  basePrice: money,
  baseSalePrice: optionalMoney,
  images: z.array(z.object({ mediaId: z.string(), alt: localized(false, 200) })),
  options: z
    .array(
      z.object({
        id: z.string(),
        name: localized(true, 40),
        type: z.enum(['swatch', 'button']),
        values: z.array(z.object({ id: z.string(), label: localized(true, 40), swatch: z.string().nullable() })).min(1, 'Add at least one value.'),
      }),
    )
    .max(3, 'Use at most 3 options.'),
  variants: z
    .array(
      z.object({
        id: z.string(),
        sku: z.string().trim().min(1, 'SKU is required.'),
        options: z.record(z.string()),
        price: money,
        salePrice: optionalMoney,
        stock: z.number({ invalid_type_error: 'Enter a quantity.' }).int('Use a whole number.').min(0, 'Cannot be negative.'),
        imageIds: z.array(z.string()),
        isVisible: z.boolean(),
        isNew: z.boolean(),
      }),
    )
    .min(1, 'At least one variant is required.')
    .max(250, 'A product can have at most 250 variants. Reduce the number of option values.'),
  weight: z.object({ value: dim, unit: z.enum(['g', 'kg']) }),
  dimensions: z.object({ length: dim, width: dim, height: dim, unit: z.enum(['cm', 'in']) }),
  specs: z.array(z.object({ id: z.string(), label: localized(true, 40), value: localized(true, 80) })),
  returnsAllowed: z.boolean(),
  exchangeAllowed: z.boolean(),
  returnDays: z.number().int().min(1).max(365),
  isFeatured: z.boolean(),
  isBestseller: z.boolean(),
  isNew: z.boolean(),
  displayOrder: z.number({ invalid_type_error: 'Enter a number.' }).int('Use a whole number.').min(0, 'Use 0 or more.'),
  seo: z.object({ title: localized(false, 70), description: localized(false, 160) }),
});
export type ProductForm = z.infer<typeof schema>;

const L = () => ({ en: '' });

function blankForm(): ProductForm {
  return {
    name: L(), shortDescription: L(), description: L(), materials: L(), care: L(),
    slug: '', categoryId: '', itemGroupId: null, navLinkId: null, collectionId: null, barcode: '', costPrice: null, tagsText: '', basePrice: 0, baseSalePrice: null, images: [], options: [],
    variants: [{ id: newId('var'), sku: '', options: {}, price: 0, salePrice: null, stock: 0, imageIds: [], isVisible: true, isNew: true }],
    weight: { value: null, unit: 'g' }, dimensions: { length: null, width: null, height: null, unit: 'cm' }, specs: [],
    returnsAllowed: true, exchangeAllowed: true, returnDays: 30,
    isFeatured: false, isBestseller: false, isNew: true, displayOrder: 100, seo: { title: L(), description: L() },
  };
}

function toForm(p: Product): ProductForm {
  return {
    name: p.name, shortDescription: p.shortDescription, description: p.description, materials: p.materials, care: p.care,
    slug: p.slug, categoryId: p.categoryId, itemGroupId: p.itemGroupId ?? null, navLinkId: p.navLinkId ?? null, collectionId: p.collectionId ?? null, barcode: p.barcode ?? '', costPrice: p.costPrice === null || p.costPrice === undefined ? null : toMajor(p.costPrice), tagsText: p.tags.join(', '),
    basePrice: toMajor(p.basePrice), baseSalePrice: p.baseSalePrice === null ? null : toMajor(p.baseSalePrice),
    images: p.images, options: p.options,
    variants: p.variants.map((v) => ({ ...v, price: toMajor(v.price), salePrice: v.salePrice === null ? null : toMajor(v.salePrice), isVisible: v.isVisible ?? true, isNew: false })),
    weight: p.weight, dimensions: p.dimensions, specs: p.specs,
    returnsAllowed: p.returnsAllowed, exchangeAllowed: p.exchangeAllowed, returnDays: p.returnDays,
    isFeatured: p.isFeatured, isBestseller: p.isBestseller, isNew: p.isNew, displayOrder: p.displayOrder, seo: p.seo,
  };
}

function fromForm(v: ProductForm): ProductInput {
  const survivingImageIds = new Set(v.images.map((img) => img.mediaId));
  return {
    name: v.name, shortDescription: v.shortDescription, description: v.description, materials: v.materials, care: v.care,
    slug: v.slug.trim(), categoryId: v.categoryId?.trim() || null, itemGroupId: v.itemGroupId?.trim() ? v.itemGroupId.trim() : null, navLinkId: v.navLinkId?.trim() ? v.navLinkId.trim() : null, collectionId: v.collectionId?.trim() ? v.collectionId.trim() : null, barcode: v.barcode.trim() ? v.barcode.trim() : null, costPrice: v.costPrice === null ? null : toMinor(v.costPrice),
    tags: v.tagsText.split(',').map((t) => t.trim()).filter(Boolean),
    basePrice: toMinor(v.basePrice), baseSalePrice: v.baseSalePrice === null ? null : toMinor(v.baseSalePrice),
    images: v.images, options: v.options,
    variants: v.variants.map(({ isNew: _n, ...x }) => ({
      ...x,
      sku: x.sku.trim().toUpperCase(),
      price: toMinor(x.price),
      salePrice: x.salePrice === null ? null : toMinor(x.salePrice),
      imageIds: (x.imageIds || []).filter((id) => survivingImageIds.has(id)),
    })),
    weight: v.weight, dimensions: v.dimensions, specs: v.specs,
    returnsAllowed: v.returnsAllowed, exchangeAllowed: v.exchangeAllowed, returnDays: v.returnDays,
    isFeatured: v.isFeatured, isBestseller: v.isBestseller, isNew: v.isNew, displayOrder: v.displayOrder, seo: v.seo,
  };
}

const formPath = (p: string) => (p === 'tags' ? 'tagsText' : p);

function collectMessages(errors: FieldErrors, prefix = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(errors)) {
    if (!v || typeof v !== 'object') continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if ('message' in v && typeof v.message === 'string' && v.message) out.push(v.message);
    else out.push(...collectMessages(v as FieldErrors, path));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Tab definition
// ---------------------------------------------------------------------------------------------

type TabId = 'photos' | 'details' | 'options' | 'pricing' | 'made' | 'legal' | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'photos',   label: 'Photo & Video' },
  { id: 'details',  label: 'Item Details' },
  { id: 'options',  label: 'Item Options' },
  { id: 'pricing',  label: 'Pricing & Delivery' },
  { id: 'settings', label: 'Settings' },
  { id: 'made',     label: "How It's Made" },
  { id: 'legal',    label: 'Legal' },
];

// ---------------------------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------------------------

function PricePreview({ usdMajor }: { usdMajor: number | null }) {
  const { data: settings } = useSettings();
  if (!settings || usdMajor === null || !Number.isFinite(usdMajor) || usdMajor < 0) return null;
  const others = settings.currencies.currencies.filter((c) => c.enabled && c.code !== 'USD');
  if (!others.length) return null;
  const rateKind = others.every((c) => !c.autoRate) ? 'manual' : others.every((c) => c.autoRate) ? 'live' : 'current';
  return (
    <p className="mt-1 text-xs text-ink-muted">
      ≈ {others.map((c) => formatWithCode(convertFromUsd(toMinor(usdMajor), c), c.code, c.fractionDigits)).join(' · ')} <span className="text-ink-faint">({rateKind === 'current' ? 'at current rates' : `at current ${rateKind} rates`})</span>
    </p>
  );
}

const MAX_PRODUCT_IMAGES = 20;

function ImagesSection() {
  const { control, getValues, setValue } = useFormContext<ProductForm>();
  const { fields, append, remove, move } = useFieldArray({ control, name: 'images', keyName: 'key' });
  const { map } = useMediaMap();
  const [picking, setPicking] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [urlBusy, setUrlBusy] = useState(false);
  const [urlError, setUrlError] = useState('');
  const variants = useWatch({ control, name: 'variants' });
  const atCap = fields.length >= MAX_PRODUCT_IMAGES;

  const handleRemoveImage = (index: number) => {
    const removedMediaId = fields[index]?.mediaId;
    remove(index);
    if (removedMediaId) {
      const curVariants = getValues('variants') || [];
      setValue(
        'variants',
        curVariants.map((v) => ({
          ...v,
          imageIds: (v.imageIds || []).filter((id) => id !== removedMediaId),
        })),
        { shouldDirty: true }
      );
    }
  };

  const addImages = (ids: string[]) => {
    const existing = new Set(fields.map((f) => f.mediaId));
    const fresh = ids.filter((id) => !existing.has(id));
    const room = MAX_PRODUCT_IMAGES - fields.length;
    const added = fresh.slice(0, room);
    added.forEach((id) => append({ mediaId: id, alt: map.get(id)?.alt ?? { en: '' } }));
    if (fresh.length > added.length) {
      toast(`Only ${added.length} image${added.length === 1 ? '' : 's'} added — a product can have at most ${MAX_PRODUCT_IMAGES} images.`, 'info');
    }
  };

  return (
    <Card
      className="min-w-0"
      title={`Images (${fields.length}/${MAX_PRODUCT_IMAGES})`}
      description="The first image is the primary image. Drag to reorder. Alt text describes the photo for screen readers and SEO."
      actions={
        <Button size="sm" variant="outline" disabled={atCap} title={atCap ? `At most ${MAX_PRODUCT_IMAGES} images per product.` : undefined} icon={<ImagePlus className="h-4 w-4" aria-hidden />} onClick={() => setPicking(true)}>
          Add images
        </Button>
      }
    >
      <div className="mb-4 rounded-lg border border-sand-200 bg-ivory-50 p-3">
        <div className="flex flex-col items-end gap-2 sm:flex-row">
          <TextField
            label="Add image from URL"
            type="url"
            value={imageUrl}
            onChange={(event) => { setImageUrl(event.target.value); setUrlError(''); }}
            placeholder="https://example.com/product-image.jpg"
            error={urlError}
            containerClassName="w-full flex-1"
          />
          <Button
            type="button"
            variant="outline"
            loading={urlBusy}
            disabled={!imageUrl.trim() || atCap}
            title={atCap ? `At most ${MAX_PRODUCT_IMAGES} images per product.` : undefined}
            onClick={async () => {
              setUrlBusy(true);
              setUrlError('');
              try {
                const asset = await mediaService.importUrl(imageUrl.trim());
                invalidate('media');
                addImages([asset.id]);
                setImageUrl('');
                toast('Image URL added to this product.', 'success');
              } catch (error) {
                setUrlError(errorMessage(error));
              } finally {
                setUrlBusy(false);
              }
            }}
          >
            Add URL
          </Button>
        </div>
        <p className="mt-1 text-xs text-ink-muted">Paste a direct public URL to a JPEG, PNG, WebP or GIF image.</p>
      </div>
      {atCap && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900" role="status">
          This product already has {MAX_PRODUCT_IMAGES} images — remove one to add another.
        </p>
      )}
      {fields.length === 0 ? (
        <EmptyState icon={<ImagePlus className="h-6 w-6" aria-hidden />} title="No images yet" body="Active products need at least one image." className="py-6" />
      ) : (
        <ol className="space-y-4">
          {fields.map((f, i) => {
            const asset = map.get(f.mediaId);
            const usedBy = variants.filter((v) => v.imageIds.includes(f.mediaId)).length;
            return (
              <li key={f.key} className="flex flex-col gap-3 rounded-lg border border-sand-200 p-3 sm:flex-row">
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-md bg-sand-100">
                  {asset ? <img src={asset.url} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-xs text-red-700">Missing</span>}
                  {i === 0 && <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 text-2xs font-semibold text-white">Primary</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <LocalizedField name={`images.${i}.alt`} label={`Alt text — image ${i + 1}`} maxLength={200} />
                  <p className="mt-1 truncate text-xs text-ink-muted">
                    {asset?.fileName}
                    {usedBy ? ` · used by ${usedBy} variant${usedBy === 1 ? '' : 's'}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1 sm:flex-col">
                  <IconButton size="sm" label={`Make image ${i + 1} primary`} disabled={i === 0} onClick={() => move(i, 0)}>
                    <Star className="h-4 w-4" aria-hidden />
                  </IconButton>
                  <IconButton size="sm" label={`Move image ${i + 1} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp className="h-4 w-4" aria-hidden />
                  </IconButton>
                  <IconButton size="sm" label={`Move image ${i + 1} down`} disabled={i === fields.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown className="h-4 w-4" aria-hidden />
                  </IconButton>
                  <IconButton size="sm" label={`Remove image ${i + 1}`} onClick={() => handleRemoveImage(i)}>
                    <Trash2 className="h-4 w-4 text-red-700" aria-hidden />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {picking && (
        <MediaPickerModal
          open
          multiple
          title="Add product images"
          onClose={() => setPicking(false)}
          onSelect={(ids) => { addImages(ids); }}
        />
      )}
    </Card>
  );
}

const PRESET_OPTIONS: { label: string; type: 'button' | 'swatch' }[] = [
  { label: 'Colour',            type: 'swatch'  },
  { label: 'Primary colour',    type: 'swatch'  },
  { label: 'Secondary colour',  type: 'swatch'  },
  { label: 'Size',              type: 'button'  },
  { label: 'Length',            type: 'button'  },
  { label: 'Width',             type: 'button'  },
  { label: 'Height',            type: 'button'  },
  { label: 'Diameter',          type: 'button'  },
  { label: 'Weight',            type: 'button'  },
  { label: 'Pile height',       type: 'button'  },
  { label: 'Material',          type: 'button'  },
  { label: 'Pattern',           type: 'button'  },
  { label: 'Style',             type: 'button'  },
  { label: 'Non-slip backing',  type: 'button'  },
  { label: 'Finish',            type: 'button'  },
  { label: 'Tips',              type: 'button'  },
];

const DIMENSION_OPTION_NAMES = new Set(['size', 'length', 'width', 'height', 'diameter', 'pile height']);
const DIMENSION_UNITS = ['Centimetres', 'Feet', 'Inches', 'Metres', 'Millimetres', 'Yards'] as const;
const WEIGHT_UNITS = ['Grams', 'Kilograms', 'Ounces', 'Pounds'] as const;

type VariationValueDraft = { id: string; label: string; swatch: string | null; imageId?: string | null };

function splitStoredUnit(name: string, values: Array<{ id: string; label: { en?: string }; swatch: string | null }>) {
  const units = name.trim().toLowerCase() === 'weight' ? WEIGHT_UNITS : DIMENSION_UNITS;
  const labels = values.map((value) => value.label.en ?? '');
  const unit = units.find((candidate) => labels.length > 0 && labels.every((label) => label.toLowerCase().endsWith(` ${candidate.toLowerCase()}`))) ?? '';
  const stripRepeatedUnit = (label: string) => {
    if (!unit) return label;
    const suffix = new RegExp(`(?:\\s+${unit})+$`, 'i');
    return label.replace(suffix, '').trim();
  };
  return {
    unit,
    values: values.map((value) => ({
      id: value.id,
      label: stripRepeatedUnit(value.label.en ?? ''),
      swatch: value.swatch,
      imageId: 'imageId' in value ? (value as { imageId?: string | null }).imageId : null,
    })),
  };
}

function VariationEditorModal({
  open,
  onClose,
  initial,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  initial: { name: string; type: 'button' | 'swatch'; values: Array<{ id: string; label: { en?: string }; swatch: string | null; imageId?: string | null }> } | null;
  onSave: (value: { name: string; type: 'button' | 'swatch'; values: VariationValueDraft[]; unit: string }) => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<'button' | 'swatch'>('button');
  const [unit, setUnit] = useState('');
  const [values, setValues] = useState<VariationValueDraft[]>([]);
  const [input, setInput] = useState('');
  const [swatch, setSwatch] = useState('#d8cab6');
  const [imageForValue, setImageForValue] = useState<number | null>(null);
  const { map: mediaMap } = useMediaMap();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !initial) return;
    const stored = splitStoredUnit(initial.name, initial.values);
    setName(initial.name);
    setType(initial.type);
    setUnit(stored.unit);
    setValues(stored.values);
    setInput('');
    setSwatch('#d8cab6');
  }, [open, initial]);

  if (!initial) return null;
  const normalizedName = name.trim().toLowerCase();
  const supportsUnit = DIMENSION_OPTION_NAMES.has(normalizedName) || normalizedName === 'weight';
  const units = normalizedName === 'weight' ? WEIGHT_UNITS : DIMENSION_UNITS;
  const canAdd = input.trim().length > 0 && (!supportsUnit || unit.length > 0);

  const add = () => {
    const rawLabel = input.trim();
    const label = supportsUnit && unit ? rawLabel.replace(new RegExp(`(?:\\s+${unit})+$`, 'i'), '').trim() : rawLabel;
    if (!label || (supportsUnit && !unit)) return;
    if (values.some((value) => value.label.toLowerCase() === label.toLowerCase())) return;
    setValues((current) => [...current, { id: newId('val'), label, swatch: type === 'swatch' ? swatch : null, imageId: null }]);
    setInput('');
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={name.trim() || 'Custom variation'}
      description="Variation"
      size="lg"
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!name.trim() || values.length === 0 || (supportsUnit && !unit)}
            onClick={() => onSave({ name: name.trim(), type, values, unit })}
          >
            Done
          </Button>
        </div>
      )}
    >
      <div className="space-y-5">
        <TextField label="Name" required value={name} onChange={(event) => setName(event.target.value)} maxLength={40} />

        <div className="flex items-center justify-between rounded-lg border border-sand-200 px-3 py-3">
          <div>
            <p className="text-[13px] font-semibold">Link photos to this variation</p>
            <p className="text-xs text-ink-muted">Photos can be assigned to each generated variant afterwards.</p>
          </div>
          <span className="relative inline-flex h-6 w-11 items-center rounded-full bg-brand-600" aria-hidden>
            <span className="inline-block h-5 w-5 translate-x-[22px] rounded-full bg-white shadow" />
          </span>
        </div>

        {supportsUnit && (
          <SelectField label="Unit" required value={unit} onChange={(event) => setUnit(event.target.value)}>
            <option value="">Select a unit</option>
            {units.map((candidate) => <option key={candidate} value={candidate}>{candidate}</option>)}
          </SelectField>
        )}

        <div>
          <div className="mb-2">
            <p className="label">Options {values.length > 0 && <span className="ml-1 rounded-full bg-ink px-1.5 py-0.5 text-[10px] text-white">{values.length}</span>}</p>
            <p className="text-xs text-ink-muted">Buyers can choose from the following options.</p>
          </div>
          <div className="flex items-center gap-2">
            {type === 'swatch' && (
              <input type="color" value={swatch} onChange={(event) => setSwatch(event.target.value)} title="Pick swatch colour" className="h-10 w-11 cursor-pointer rounded border border-sand-300 bg-white" />
            )}
            <div className="relative flex-1">
              <input
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }}
                placeholder={supportsUnit && !unit ? 'Select a unit first' : 'Enter an option…'}
                disabled={supportsUnit && !unit}
                className={cn('input w-full', supportsUnit && unit && 'pr-28')}
                maxLength={40}
              />
              {supportsUnit && unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-ink-muted">{unit}</span>}
            </div>
            <Button variant="outline" disabled={!canAdd} onClick={add}>Add</Button>
          </div>

          {values.length > 0 && (
            <ol className="mt-3 divide-y divide-sand-200 rounded-lg border border-sand-200">
              {values.map((value, index) => (
                <li key={value.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="text-ink-faint" aria-hidden>⋮⋮</span>
                  {value.imageId && mediaMap.get(value.imageId) ? (
                    <img src={mediaMap.get(value.imageId)!.url} alt="" className="h-9 w-9 rounded-md object-cover" />
                  ) : type === 'swatch' && value.swatch ? (
                    <span className="h-5 w-5 rounded-full border border-sand-300" style={{ backgroundColor: value.swatch }} />
                  ) : null}
                  <span className="flex-1 text-sm font-medium">{value.label}{supportsUnit && unit ? ` ${unit}` : ''}</span>
                  <Button size="xs" variant="outline" icon={<ImagePlus className="h-3.5 w-3.5" aria-hidden />} onClick={() => setImageForValue(index)}>
                    {value.imageId ? 'Change photo' : 'Add photo'}
                  </Button>
                  <IconButton size="sm" label={`Remove ${value.label}`} onClick={() => setValues((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                    <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      {imageForValue !== null && (
        <MediaPickerModal
          open
          title={`Photo for ${values[imageForValue]?.label ?? 'option'}`}
          initial={values[imageForValue]?.imageId ? [values[imageForValue].imageId!] : []}
          onClose={() => setImageForValue(null)}
          onSelect={(ids) => {
            setValues((current) => current.map((value, index) => index === imageForValue ? { ...value, imageId: ids[0] ?? null } : value));
            setImageForValue(null);
          }}
        />
      )}
    </Modal>
  );
}

function OptionPickerModal({ open, onClose, onSelect, usedNames }: { open: boolean; onClose: () => void; onSelect: (name: string, type: 'button' | 'swatch') => void; usedNames: Set<string> }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a variation"
      description="Choose a preset or create your own."
      size="md"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PRESET_OPTIONS.map((p) => {
            const used = usedNames.has(p.label.trim().toLowerCase());
            const unavailable = used;
            return (
              <button
                key={p.label}
                type="button"
                disabled={unavailable}
                title={used ? `${p.label} is already added.` : undefined}
                onClick={() => { onSelect(p.label, p.type); onClose(); }}
                className={cn(
                  'rounded-lg border px-3 py-2.5 text-left text-[13px] font-medium transition-colors',
                  unavailable
                    ? 'cursor-not-allowed border-sand-200 bg-sand-100 text-ink-faint line-through'
                    : 'border-sand-200 bg-white text-ink hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700',
                )}
              >
                {p.label}{unavailable && <span className="ml-1 text-[10px] no-underline">Added</span>}
              </button>
            );
          })}
        </div>
        <div className="border-t border-sand-200 pt-4">
          <button
            type="button"
            onClick={() => { onSelect('', 'button'); onClose(); }}
            className="w-full rounded-lg border-2 border-dashed border-sand-300 px-4 py-3 text-[13px] font-medium text-ink-muted hover:border-brand-400 hover:text-brand-700 transition-colors"
          >
            + Create your own
          </button>
        </div>
      </div>
    </Modal>
  );
}

function OptionsAndVariants({ productId, savedVariantIds }: { productId: string; savedVariantIds: Set<string> }) {
  const { control, register, getValues, setValue, formState } = useFormContext<ProductForm>();
  const options = useFieldArray({ control, name: 'options', keyName: 'key' });
  const variants = useFieldArray({ control, name: 'variants', keyName: 'key' });
  const imagesField = useFieldArray({ control, name: 'images', keyName: 'imageKey' });
  const watchedOptions = useWatch({ control, name: 'options' });
  const watchedVariants = useWatch({ control, name: 'variants' });
  const { data: settings } = useSettings();
  const { map } = useMediaMap();
  const addProductImages = (ids: string[]) => {
    const existing = new Set(imagesField.fields.map((f) => f.mediaId));
    const fresh = ids.filter((id) => !existing.has(id));
    const room = MAX_PRODUCT_IMAGES - imagesField.fields.length;
    fresh.slice(0, room).forEach((id) => imagesField.append({ mediaId: id, alt: map.get(id)?.alt ?? { en: '' } }));
  };
  const [pendingSync, setPendingSync] = useState<{ removed: Array<{ sku: string; stock: number }>; apply: () => void } | null>(null);
  const threshold = settings?.store.lowStockThreshold ?? 5;

  const expected = useMemo(() => new Set(optionCombos(watchedOptions ?? []).map((c) => comboKey(c, watchedOptions ?? []))), [watchedOptions]);
  const outOfSync = watchedVariants.length !== expected.size || watchedVariants.some((v) => !expected.has(comboKey(v.options, watchedOptions ?? [])));

  const regenerate = () => {
    const v = getValues();
    const current = v.variants.map((x) => ({ ...x, price: x.price, salePrice: x.salePrice }));
    const slugPart = (v.slug || 'product').toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20);
    const next = syncVariants(v.options, current, { price: v.basePrice, salePrice: v.baseSalePrice, skuPrefix: `YS-${slugPart}`, idPrefix: productId }).map((x) => ({
      ...x,
      id: current.some((c) => c.id === x.id) ? x.id : newId('var'),
      isNew: !savedVariantIds.has(x.id),
      imageIds: x.imageIds.length ? x.imageIds : (() => {
        const linked = Object.values(x.options).map((valueId) => valueImages[valueId]).find(Boolean);
        return linked ? [linked] : [];
      })(),
    }));
    const kept = new Set(next.map((x) => x.id));
    const removed = current.filter((x) => !kept.has(x.id)).map((x) => ({ sku: x.sku, stock: x.stock }));
    const apply = () => setValue('variants', next as ProductForm['variants'], { shouldDirty: true, shouldValidate: formState.isSubmitted });
    if (removed.length) setPendingSync({ removed, apply });
    else apply();
  };

  const generateVariantSku = (index: number) => {
    const v = getValues();
    const name = (v.name?.en || v.slug || 'product').trim();
    const initials = name.split(/\s+/).map((w: string) => w[0] ?? '').join('').toUpperCase().slice(0, 3) || 'SKU';
    const existingSkus = new Set(v.variants.map((x, j) => j !== index ? x.sku.toUpperCase() : ''));
    let sku = '';
    let tries = 0;
    do {
      const rand = Math.floor(100 + Math.random() * 900);
      sku = `${initials}-${rand}`;
      tries++;
    } while (existingSkus.has(sku) && tries < 20);
    setValue(`variants.${index}.sku`, sku, { shouldDirty: true, shouldValidate: formState.isSubmitted });
  };

  const [showOptionPicker, setShowOptionPicker] = useState(false);
  const [showManageVariations, setShowManageVariations] = useState(false);
  const [editingOptionIndex, setEditingOptionIndex] = useState<number | null>(null);
  const [optionDraft, setOptionDraft] = useState<{ name: string; type: 'button' | 'swatch'; values: Array<{ id: string; label: { en?: string }; swatch: string | null; imageId?: string | null }> } | null>(null);
  const [valueImages, setValueImages] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [variantFilter, setVariantFilter] = useState('');
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkSale, setBulkSale] = useState('');
  const [bulkStock, setBulkStock] = useState('');

  const rowId = (i: number) => watchedVariants[i]?.id ?? variants.fields[i].id;
  const filteredIndexes = variants.fields
    .map((_, i) => i)
    .filter((i) => {
      const q = variantFilter.trim().toLowerCase();
      if (!q) return true;
      const v = watchedVariants[i];
      const label = variantLabel(watchedOptions as never, v ?? variants.fields[i]) ?? '';
      return label.toLowerCase().includes(q) || (v?.sku ?? '').toLowerCase().includes(q);
    });
  const selectedIndexes = variants.fields.map((_, i) => i).filter((i) => selectedIds.has(rowId(i)));

  const toggleRowSelected = (i: number, on: boolean) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(rowId(i));
      else next.delete(rowId(i));
      return next;
    });
  const toggleSelectFiltered = (on: boolean) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredIndexes.forEach((i) => {
        if (on) next.add(rowId(i));
        else next.delete(rowId(i));
      });
      return next;
    });

  const applyBulkValue = (field: 'price' | 'salePrice' | 'stock', raw: string | null) => {
    const value = raw === null || raw === '' ? null : Number(raw);
    if (field !== 'salePrice' && (value === null || Number.isNaN(value))) return;
    selectedIndexes.forEach((i) => {
      const opts = { shouldDirty: true, shouldValidate: formState.isSubmitted } as const;
      if (field === 'price') setValue(`variants.${i}.price`, value ?? 0, opts);
      else if (field === 'salePrice') setValue(`variants.${i}.salePrice`, value, opts);
      else if (watchedVariants[i]?.isNew ?? variants.fields[i].isNew) setValue(`variants.${i}.stock`, value ?? 0, opts);
    });
  };
  const applyBulkVisibility = (visible: boolean) =>
    selectedIndexes.forEach((i) => setValue(`variants.${i}.isVisible`, visible, { shouldDirty: true }));

  const rootError = formState.errors.variants?.root?.message ?? formState.errors.variants?.message;

  return (
    <Card
      title="Options & variants"
      description="Options (such as colour or size) generate one variant per combination. Each variant has its own SKU, price and stock."
      actions={
        (
          <Button
            size="sm"
            variant="outline"
            icon={options.fields.length ? <Pencil className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
            onClick={() => options.fields.length ? setShowManageVariations(true) : setShowOptionPicker(true)}
          >
            {options.fields.length ? 'Manage variations' : 'Add variation'}
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {options.fields.length > 0 && (
          <div>
            <p className="text-sm font-semibold">{(watchedOptions ?? []).map((option) => option.name.en).join(' and ')}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{variants.fields.length} variation{variants.fields.length === 1 ? '' : 's'}</p>
          </div>
        )}
        {options.fields.length === 0 && <p className="text-[13px] text-ink-muted">No options — this product is sold as a single variant.</p>}

        {outOfSync && (
          <Notice tone="warning" role="status" title="Variants need updating" action={<Button size="xs" onClick={regenerate} icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden />}>Update variants</Button>}>
            The options changed. Update variants to match every combination. Existing variants keep their SKU, prices and stock.
          </Notice>
        )}
        {rootError && <p className="text-[13px] text-red-700">{rootError}</p>}

        {options.fields.length > 0 && !outOfSync && <>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand-200 pt-3">
          <p className="text-[13px] font-semibold">
            {variants.fields.length} variant{variants.fields.length === 1 ? '' : 's'} <span className="font-normal text-ink-muted">· prices in USD (base currency)</span>
            {filteredIndexes.length !== variants.fields.length && <span className="font-normal text-ink-muted"> · showing {filteredIndexes.length} matching the filter</span>}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={variantFilter}
              onChange={(e) => setVariantFilter(e.target.value)}
              placeholder="Filter by name or SKU"
              aria-label="Filter variants by name or SKU"
              className="input h-9 w-52 py-1.5"
            />
          </div>
        </div>

        {selectedIndexes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2" role="region" aria-label="Bulk edit selected variants">
            <p className="text-[13px] font-semibold">{selectedIndexes.length} selected</p>
            <input type="number" step="0.01" min={0} value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} placeholder="Price" aria-label="Bulk price in USD" className="input h-8 w-24 py-1" />
            <Button size="xs" variant="outline" disabled={bulkPrice.trim() === ''} onClick={() => applyBulkValue('price', bulkPrice)}>Set price</Button>
            <input type="number" step="0.01" min={0} value={bulkSale} onChange={(e) => setBulkSale(e.target.value)} placeholder="Sale price" aria-label="Bulk sale price in USD" className="input h-8 w-28 py-1" />
            <Button size="xs" variant="outline" disabled={bulkSale.trim() === ''} onClick={() => applyBulkValue('salePrice', bulkSale)}>Set sale price</Button>
            <Button size="xs" variant="outline" onClick={() => applyBulkValue('salePrice', null)}>Clear sale price</Button>
            <input type="number" step={1} min={0} value={bulkStock} onChange={(e) => setBulkStock(e.target.value)} placeholder="Stock" aria-label="Bulk initial stock for new variants" className="input h-8 w-24 py-1" />
            <Button size="xs" variant="outline" disabled={bulkStock.trim() === ''} onClick={() => applyBulkValue('stock', bulkStock)}>Set stock (new only)</Button>
            <Button size="xs" variant="outline" onClick={() => applyBulkVisibility(true)}>Show</Button>
            <Button size="xs" variant="outline" onClick={() => applyBulkVisibility(false)}>Hide</Button>
            <Button size="xs" variant="ghost" onClick={() => setSelectedIds(new Set())}>Clear selection</Button>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-sand-200">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="bg-ivory-50 text-left">
                <th scope="col" className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Select all filtered variants"
                    checked={filteredIndexes.length > 0 && filteredIndexes.every((i) => selectedIds.has(rowId(i)))}
                    onChange={(e) => toggleSelectFiltered(e.target.checked)}
                  />
                </th>
                {(watchedOptions ?? []).map((option) => (
                  <th key={option.id} scope="col" className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {option.name.en}
                  </th>
                ))}
                <th scope="col" className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">SKU</th>
                <th scope="col" className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Price (USD)</th>
                <th scope="col" className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Sale price</th>
                <th scope="col" className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Stock</th>
                <th scope="col" className="px-2 py-2 text-right text-xs font-semibold uppercase tracking-wide text-ink-muted">Visible</th>
              </tr>
            </thead>
            <tbody>
              {filteredIndexes.map((i) => {
                const f = variants.fields[i];
                const v = watchedVariants[i];
                const label = variantLabel(watchedOptions as never, v ?? f) ?? 'Default variant';
                const isNew = v?.isNew ?? f.isNew;
                const errs = formState.errors.variants?.[i];
                const hidden = v?.isVisible === false;
                return (
                    <tr key={f.key} className={cn('border-t border-sand-200 align-top', hidden && 'opacity-60')}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select variant ${label}`}
                          checked={selectedIds.has(rowId(i))}
                          onChange={(e) => toggleRowSelected(i, e.target.checked)}
                        />
                      </td>
                      {(watchedOptions ?? []).map((option, optionIndex) => {
                        const value = option.values.find((candidate) => candidate.id === (v ?? f).options[option.id]);
                        return (
                          <td key={option.id} className="min-w-[7rem] px-2 py-2.5">
                            <p className="text-[13px] font-semibold">{value?.label.en ?? '—'}</p>
                            {optionIndex === 0 && (
                              <p className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                {!isNew && v && <StockBadge state={stockState(v.stock, threshold)} />}
                                {isNew && <span className="text-xs text-brand-700">New</span>}
                                {hidden && <span className="rounded bg-sand-200 px-1.5 py-0.5 text-2xs font-semibold text-ink-soft">Hidden</span>}
                              </p>
                            )}
                            {optionIndex === 0 && errs?.message && <p className="mt-1 text-xs text-red-700">{errs.message}</p>}
                          </td>
                        );
                      })}
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1">
                          <input aria-label={`SKU for ${label}`} aria-invalid={errs?.sku?.message ? true : undefined} className="input w-36 py-1.5 font-mono uppercase" {...register(`variants.${i}.sku`)} />
                          <button type="button" title="Auto-generate SKU" onClick={() => generateVariantSku(i)} className="rounded p-1 text-ink-muted hover:bg-sand-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </div>
                        {errs?.sku?.message && <p className="mt-1 text-xs text-red-700">{errs.sku.message}</p>}
                      </td>
                      <td className="px-2 py-2">
                        <input aria-label={`Price for ${label}`} type="number" step="0.01" min={0} aria-invalid={errs?.price?.message ? true : undefined} className="input w-32 py-1.5" {...register(`variants.${i}.price`, { setValueAs: num })} />
                        {errs?.price?.message && <p className="mt-1 text-xs text-red-700">{errs.price.message}</p>}
                      </td>
                      <td className="px-2 py-2">
                        <input aria-label={`Sale price for ${label}`} type="number" step="0.01" min={0} aria-invalid={errs?.salePrice?.message ? true : undefined} className="input w-32 py-1.5" {...register(`variants.${i}.salePrice`, { setValueAs: numOrNull })} />
                        {errs?.salePrice?.message && <p className="mt-1 text-xs text-red-700">{errs.salePrice.message}</p>}
                      </td>
                      <td className="px-2 py-2.5">
                        {isNew ? (
                          <>
                            <input aria-label={`Initial stock for ${label}`} type="number" step={1} min={0} aria-invalid={errs?.stock?.message ? true : undefined} className="input w-24 py-1.5" {...register(`variants.${i}.stock`, { setValueAs: num })} />
                            {errs?.stock?.message && <p className="mt-1 text-xs text-red-700">{errs.stock.message}</p>}
                          </>
                        ) : (
                          <p className="flex items-center gap-2 whitespace-nowrap text-sm">
                            <strong className="num">{v?.stock}</strong>
                            <Link to={`/inventory?q=${encodeURIComponent(v?.sku ?? '')}`} className="link text-xs">Adjust</Link>
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <Controller
                          control={control}
                          name={`variants.${i}.isVisible`}
                          render={({ field }) => (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={field.value !== false}
                              aria-label={`Show ${label} on the storefront`}
                              onClick={() => field.onChange(field.value === false ? true : false)}
                              className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors', field.value !== false ? 'bg-brand-600' : 'bg-sand-300')}
                            >
                              <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', field.value !== false ? 'translate-x-[22px]' : 'translate-x-0.5')} aria-hidden />
                            </button>
                          )}
                        />
                      </td>
                    </tr>
                );
              })}
              {filteredIndexes.length === 0 && (
                <tr className="border-t border-sand-200">
                  <td colSpan={(watchedOptions?.length ?? 0) + 6} className="px-3 py-6 text-center text-[13px] text-ink-muted">
                    No variants match "{variantFilter}". Clear the filter to see all {variants.fields.length}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </>}
      </div>
      <ConfirmDialog
        open={!!pendingSync}
        onClose={() => setPendingSync(null)}
        title="Remove these variants?"
        confirmLabel="Update variants"
        tone="danger"
        onConfirm={() => { pendingSync?.apply(); setPendingSync(null); }}
      >
        <p className="text-sm text-ink-soft">These combinations no longer exist, so their variants will be removed when you save (stock is lost with them):</p>
        <ul className="mt-2 list-disc pl-5 text-sm">
          {pendingSync?.removed.map((r) => (
            <li key={r.sku}><span className="font-mono">{r.sku}</span> — {r.stock} in stock</li>
          ))}
        </ul>
      </ConfirmDialog>
      <Modal
        open={showManageVariations}
        onClose={() => setShowManageVariations(false)}
        title="Manage variations"
        size="lg"
        footer={<Button variant="outline" onClick={() => setShowManageVariations(false)}>Done</Button>}
      >
        <div className="space-y-4">
          {options.fields.map((field, optionIndex) => {
            const option = watchedOptions[optionIndex];
            return (
              <div key={field.key} className="flex items-center gap-3 border-b border-sand-200 pb-4 last:border-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{option?.name.en}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5">
                    {option?.values.map((value) => <span key={value.id} className="rounded-full bg-sand-100 px-2.5 py-1 text-xs">{value.label.en}</span>)}
                  </p>
                </div>
                <IconButton size="sm" label={`Edit ${option?.name.en ?? 'variation'}`} onClick={() => {
                  const current = getValues(`options.${optionIndex}`);
                  setEditingOptionIndex(optionIndex);
                  setOptionDraft({
                    name: current.name.en,
                    type: current.type,
                    values: current.values.map((value) => ({
                      ...value,
                      imageId: getValues('variants').find((variant) => variant.options[current.id] === value.id && variant.imageIds[0])?.imageIds[0] ?? valueImages[value.id] ?? null,
                    })),
                  });
                }}>
                  <Pencil className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton size="sm" label={`Remove ${option?.name.en ?? 'variation'}`} onClick={() => options.remove(optionIndex)}>
                  <Trash2 className="h-4 w-4 text-red-600" aria-hidden />
                </IconButton>
              </div>
            );
          })}
          <Button
            size="sm"
            variant="outline"
            icon={<Plus className="h-4 w-4" aria-hidden />}
            disabled={options.fields.length >= 3}
            onClick={() => setShowOptionPicker(true)}
          >
            Add a variation
          </Button>
        </div>
      </Modal>
      <OptionPickerModal
        open={showOptionPicker}
        onClose={() => setShowOptionPicker(false)}
        usedNames={new Set((watchedOptions ?? []).map((option) => option.name.en.trim().toLowerCase()))}
        onSelect={(name, type) => {
          setEditingOptionIndex(null);
          setOptionDraft({ name, type, values: [] });
        }}
      />
      <VariationEditorModal
        open={!!optionDraft}
        onClose={() => setOptionDraft(null)}
        initial={optionDraft}
        onSave={(draft) => {
          const duplicateName = getValues('options').some((option, index) =>
            index !== editingOptionIndex && option.name.en.trim().toLowerCase() === draft.name.trim().toLowerCase(),
          );
          if (duplicateName) {
            toast(`“${draft.name}” variation is already added. Choose a different variation.`, 'error');
            return;
          }
          const linkedImages = Object.fromEntries(draft.values.filter((value) => value.imageId).map((value) => [value.id, value.imageId! as string]));
          setValueImages((current) => ({ ...current, ...linkedImages }));
          addProductImages(Object.values(linkedImages));
          const next = {
            id: editingOptionIndex === null ? newId('opt') : getValues(`options.${editingOptionIndex}.id`),
            name: { en: draft.name },
            type: draft.type,
            values: draft.values.map((value) => ({
              id: value.id,
              label: { en: draft.unit ? `${value.label} ${draft.unit}` : value.label },
              swatch: draft.type === 'swatch' ? value.swatch : null,
            })),
          };
          if (editingOptionIndex === null) options.append(next);
          else {
            options.update(editingOptionIndex, next);
            setValue('variants', getValues('variants').map((variant) => {
              const valueId = variant.options[next.id];
              const imageId = valueId ? linkedImages[valueId] : undefined;
              return imageId ? { ...variant, imageIds: [imageId] } : variant;
            }), { shouldDirty: true });
          }
          setOptionDraft(null);
        }}
      />
    </Card>
  );
}

function SpecsSection() {
  const { control } = useFormContext<ProductForm>();
  const { fields, append, remove } = useFieldArray({ control, name: 'specs', keyName: 'key' });
  return (
    <div className="space-y-3">
      <p className="label">Additional specifications</p>
      {fields.map((f, i) => (
        <div key={f.key} className="flex flex-wrap items-start gap-2 rounded-md bg-ivory-50 p-2">
          <LocalizedField name={`specs.${i}.label`} label="Label" required className="min-w-[10rem] flex-1" maxLength={40} />
          <LocalizedField name={`specs.${i}.value`} label="Value" required className="min-w-[10rem] flex-1" maxLength={80} />
          <IconButton size="sm" label={`Remove specification ${i + 1}`} className="mt-5" onClick={() => remove(i)}>
            <Trash2 className="h-4 w-4 text-red-700" aria-hidden />
          </IconButton>
        </div>
      ))}
      <Button size="xs" variant="outline" icon={<Plus className="h-3.5 w-3.5" aria-hidden />} onClick={() => append({ id: newId('spec'), label: { en: '' }, value: { en: '' } })}>
        Add specification (e.g. capacity)
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------------

function Editor({ product }: { product: Product | null }) {
  const navigate = useNavigate();
  const idRef = useRef(product?.id ?? newId('new'));
  const { data: categories } = useQuery('categories', () => categoryService.list());
  const { data: itemGroups } = useQuery('item-groups', () => itemGroupsApi.fetchItemGroups());
  const { data: collections } = useQuery('collections', () => collectionsApi.fetchCollections());
  const { data: navLinks } = useQuery('nav-links', () => navLinksApi.fetchNavLinks());
  const { data: all } = useQuery('products:all', () => productService.all());
  const form = useForm<ProductForm>({ resolver: zodResolver(schema), defaultValues: product ? toForm(product) : blankForm(), mode: 'onSubmit' });
  const { register, handleSubmit, setError, clearErrors, setValue, control, formState, reset, getValues } = form;
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [slugTouched, setSlugTouched] = useState(!!product);
  const slugCheckRef = useRef(0);
  const [activeTab, setActiveTab] = useState<TabId>('photos');

  useEffect(() => {
    if (!formState.isDirty || saving) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [formState.isDirty, saving]);

  const checkSlug = async () => {
    if (!API_MODE) return;
    const slug = getValues('slug').trim();
    if (!SLUG_RE.test(slug)) return;
    if (product && slug === product.slug) {
      if (formState.errors.slug?.type === 'server') clearErrors('slug');
      return;
    }
    const id = ++slugCheckRef.current;
    try {
      const availability = await productsApi.checkAvailability({ slug, excludeId: product?.id });
      if (slugCheckRef.current !== id) return;
      if (!availability.slugAvailable) {
        setError('slug', { type: 'server', message: `Slug already used by "${availability.slugUsedBy ?? 'another product'}".` });
      } else if (formState.errors.slug?.type === 'server') {
        clearErrors('slug');
      }
    } catch {
      // save-time check is authoritative
    }
  };

  const nameEn = useWatch({ control, name: 'name.en' });
  const basePrice = useWatch({ control, name: 'basePrice' });
  const salePrice = useWatch({ control, name: 'baseSalePrice' });
  const status: ProductStatus = product?.status ?? 'draft';
  const savedVariantIds = useMemo(() => new Set(product?.variants.map((v) => v.id) ?? []), [product]);

  useEffect(() => {
    if (!slugTouched) setValue('slug', slugify(nameEn ?? ''));
  }, [nameEn, slugTouched, setValue]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => formState.isDirty && !saving && currentLocation.pathname !== nextLocation.pathname);

  const save = (intent: ProductStatus) =>
    handleSubmit(
      async (v) => {
        setIssues([]);
        const input = fromForm(v);
        const ruleIssues: Issue[] = validateProduct(input, {
          intent,
          others: (all ?? []).filter((p) => p.id !== product?.id),
          categories: categories ?? [],
        });
        if (ruleIssues.length) {
          ruleIssues.forEach((i, idx) => setError(formPath(i.path) as never, { type: 'rule', message: i.message }, { shouldFocus: idx === 0 }));
          setIssues(ruleIssues.map((i) => i.message));
          toast(intent === 'active' ? 'This product cannot be activated yet.' : 'Please fix the highlighted fields.', 'error');
          return;
        }
        if (API_MODE) {
          const availability = await productsApi.checkAvailability({
            slug: input.slug,
            skus: input.variants.map((v) => v.sku),
            excludeId: product?.id,
          });
          const serverIssues: Issue[] = [];
          if (!availability.slugAvailable) {
            serverIssues.push({ path: 'slug', message: `Slug already used by "${availability.slugUsedBy ?? 'another product'}".` });
          }
          for (const clash of availability.skuClashes) {
            const idx = input.variants.findIndex((v) => v.sku.toUpperCase() === clash.sku.toUpperCase());
            serverIssues.push({ path: `variants.${Math.max(idx, 0)}.sku`, message: `SKU already used by "${clash.usedBy}".` });
          }
          if (serverIssues.length) {
            serverIssues.forEach((i, idx) => setError(formPath(i.path) as never, { type: 'server', message: i.message }, { shouldFocus: idx === 0 }));
            setIssues(serverIssues.map((i) => i.message));
            toast('Please fix the highlighted fields.', 'error');
            return;
          }
        }
        setSaving(true);
        try {
          const saved = product ? await productService.update(product.id, input, intent) : await productService.create(input, intent);
          invalidate('products', 'product:', 'inventory', 'adjustments', 'dashboard', 'categories', 'translation', 'media');
          reset(toForm(saved));
          toast(intent === 'active' ? (product?.status === 'active' ? 'Product saved.' : 'Product activated.') : intent === 'archived' ? 'Product saved (archived).' : 'Draft saved.', 'success');
          if (!product) navigate(`/products/${saved.id}/edit`, { replace: true });
        } catch (e) {
          if (e instanceof ApiError && (e.code === 'validation' || e.code === 'conflict')) {
            e.issues.forEach((i, idx) => setError(formPath(i.path) as never, { type: 'server', message: i.message }, { shouldFocus: idx === 0 }));
            setIssues(e.issues.map((i) => i.message));
            toast(e.message, 'error');
          } else toast(errorMessage(e), 'error');
        } finally {
          setSaving(false);
        }
      },
      (errors) => {
        const all = collectMessages(errors);
        setIssues(all.length > 12 ? [...all.slice(0, 12), `+${all.length - 12} more — see the highlighted fields.`] : all);
        toast('Please fix the highlighted fields.', 'error');
      },
    )();

  const archive = async () => {
    if (!product) return;
    const ok = await confirmAction({ title: `Archive "${product.name.en}"?`, body: 'It stops being sellable. Unsaved edits are discarded.', confirmLabel: 'Archive', tone: 'danger' });
    if (!ok) return;
    try {
      await productService.setStatus([product.id], 'archived');
      invalidate('products', 'product:', 'inventory', 'dashboard');
      reset(getValues());
      toast('Product archived.', 'success');
      navigate('/products');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <ContentLangProvider>
      <FormProvider {...form}>
        <form
          noValidate
          onSubmit={(e) => e.preventDefault()}
          className="flex min-h-[calc(100dvh-6.75rem)] min-w-0 flex-col"
        >

          {/* ── Header row: status badge + timestamp ── */}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <ProductStatusBadge status={status} />
            {product && <span className="text-xs text-ink-muted">Updated {formatDateTime(product.updatedAt)}</span>}
          </div>

          {/* ── Validation error summary ── */}
          {issues.length > 0 && (
            <Notice tone="error" role="alert" className="mb-4" title="Please review">
              <ul className="list-disc pl-4">
                {[...new Set(issues)].map((m) => <li key={m}>{m}</li>)}
              </ul>
            </Notice>
          )}

          {/* ── Tab bar ── */}
          <div className="mb-6 border-b border-sand-200">
            <nav className="-mb-px flex overflow-x-auto" aria-label="Listing editor sections">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  aria-current={activeTab === t.id ? 'page' : undefined}
                  className={cn(
                    'shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                    activeTab === t.id
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-ink-muted hover:border-sand-300 hover:text-ink',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </div>

          {/* ══════════════════════════════════════════
              TAB: Photo & Video
          ══════════════════════════════════════════ */}
          {activeTab === 'photos' && (
            <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
              <ImagesSection />
              <div className="xl:self-start xl:sticky xl:top-6">
                <Card title="Photo tips">
                  <ul className="space-y-3 text-sm text-ink-muted">
                    <li><span className="font-medium text-ink">First photo</span> — This becomes the product thumbnail on the store. Use a clean, well-lit shot on a white or light background.</li>
                    <li><span className="font-medium text-ink">Size</span> — Square (1:1) or 4:3 ratio recommended. Minimum 800×800px for good quality.</li>
                    <li><span className="font-medium text-ink">Multiple angles</span> — Add front, side, detail and lifestyle shots so customers see the full product.</li>
                    <li><span className="font-medium text-ink">Alt text</span> — Fill in alt text for every photo. It helps with search rankings and accessibility.</li>
                    <li><span className="font-medium text-ink">Order</span> — Drag photos to reorder. The first photo is what customers see in search results and listings.</li>
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════
              TAB: Item Details
          ══════════════════════════════════════════ */}
          {activeTab === 'details' && (
            <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
              <div className="space-y-6">
                <Card title="Details">
                  <div className="space-y-4">
                    <LocalizedField name="name" label="Product name" required maxLength={120} />
                    <LocalizedField name="shortDescription" label="Short description" maxLength={200} hint="One sentence shown under the title. Required to activate." />
                    <LocalizedField name="description" label="Description" multiline rows={5} hint="Required to activate." />
                    <TextField
                      id="slug"
                      label="URL slug"
                      required
                      prefix="/product/"
                      className="pl-[4.75rem]"
                      error={formState.errors.slug?.message}
                      hint="Lowercase letters, numbers and hyphens. Must be unique — checked as you leave this field."
                      {...register('slug', {
                        onChange: () => { setSlugTouched(true); if (formState.errors.slug?.type === 'server') clearErrors('slug'); },
                        onBlur: () => void checkSlug(),
                      })}
                    />
                    <TextareaField
                      id="tags"
                      label="Tags"
                      rows={2}
                      hint="Comma separated, used for search."
                      error={formState.errors.tagsText?.message}
                      {...register('tagsText')}
                    />
                  </div>
                </Card>
              </div>
              <div className="space-y-4 xl:self-start xl:sticky xl:top-6">
                <Card title="Tips">
                  <ul className="space-y-3 text-sm text-ink-muted">
                    <li><span className="font-medium text-ink">Product name</span> — Be clear and specific. "Handmade Beaded Bracelet" is better than just "Bracelet".</li>
                    <li><span className="font-medium text-ink">Short description</span> — 1–2 sentences shown below the title on the product page.</li>
                    <li><span className="font-medium text-ink">Description</span> — Include features, materials, and a size guide if relevant.</li>
                    <li><span className="font-medium text-ink">URL slug</span> — Auto-generated from the product name. Avoid changing it later — existing links will break.</li>
                    <li><span className="font-medium text-ink">Tags</span> — Help with search. Comma-separated: bracelet, gift, handmade.</li>
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════
              TAB: Item Options
          ══════════════════════════════════════════ */}
          {activeTab === 'options' && (
            <div className="grid gap-6 xl:grid-cols-[1fr_280px]">
              <OptionsAndVariants productId={idRef.current} savedVariantIds={savedVariantIds} />
              <div className="xl:self-start xl:sticky xl:top-6">
                <Card title="Tips">
                  <ul className="space-y-3 text-sm text-ink-muted">
                    <li><span className="font-medium text-ink">Variants</span> — Different versions of one product, e.g. sizes Small / Medium / Large, or colours Red / Blue.</li>
                    <li><span className="font-medium text-ink">SKU</span> — A unique code for each variant used for inventory tracking. Click the refresh icon to auto-generate one.</li>
                    <li><span className="font-medium text-ink">Price</span> — Each variant can have its own price. Leave it the same if all sizes cost the same.</li>
                    <li><span className="font-medium text-ink">Stock</span> — How many units are available. Set to 0 to show "Sold out" on the store.</li>
                    <li><span className="font-medium text-ink">Visible</span> — Hide a variant from the store without deleting it. Useful for out-of-season sizes.</li>
                    <li><span className="font-medium text-ink">No options?</span> — If the product comes in only one version, skip this tab and set price and stock in Pricing &amp; Delivery.</li>
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════
              TAB: Pricing & Delivery
          ══════════════════════════════════════════ */}
          {activeTab === 'pricing' && (
            <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-6">
                <Card title="Pricing" description="USD is the base currency. Variants can override these defaults.">
                  <div className="space-y-4">
                    <div>
                      <TextField id="base-price" label="Base price" prefix="USD" type="number" step="0.01" min={0} required error={formState.errors.basePrice?.message} {...register('basePrice', { setValueAs: num })} />
                      <PricePreview usdMajor={basePrice} />
                    </div>
                    <div>
                      <TextField id="sale-price" label="Sale price" prefix="USD" type="number" step="0.01" min={0} hint="Optional. Must be lower than the base price." error={formState.errors.baseSalePrice?.message} {...register('baseSalePrice', { setValueAs: numOrNull })} />
                      <PricePreview usdMajor={salePrice} />
                    </div>
                  </div>
                </Card>

                <Card title="Shipping details">
                  <div className="space-y-4">
                    <div className="flex gap-2">
                      <TextField id="weight" label="Weight" type="number" step="any" min={0} containerClassName="flex-1" error={formState.errors.weight?.value?.message} {...register('weight.value', { setValueAs: numOrNull })} />
                      <SelectField label="Unit" containerClassName="w-20" {...register('weight.unit')}>
                        <option value="g">g</option>
                        <option value="kg">kg</option>
                      </SelectField>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <TextField label="Length" type="number" step="any" min={0} error={formState.errors.dimensions?.length?.message} {...register('dimensions.length', { setValueAs: numOrNull })} />
                      <TextField label="Width" type="number" step="any" min={0} error={formState.errors.dimensions?.width?.message} {...register('dimensions.width', { setValueAs: numOrNull })} />
                      <TextField label="Height" type="number" step="any" min={0} error={formState.errors.dimensions?.height?.message} {...register('dimensions.height', { setValueAs: numOrNull })} />
                    </div>
                    <SelectField label="Dimension unit" {...register('dimensions.unit')}>
                      <option value="cm">Centimetres (cm)</option>
                      <option value="in">Inches (in)</option>
                    </SelectField>
                  </div>
                </Card>
              </div>

              <div className="space-y-6">
                <Card title="Returns & exchanges" description="These settings appear on the product page for customers.">
                  <div className="space-y-4">
                    <CheckboxField label="Returns accepted" {...register('returnsAllowed')} />
                    <p className="-mt-2 text-xs text-ink-muted">Customer can return this item after delivery.</p>
                    <CheckboxField label="Exchanges accepted" {...register('exchangeAllowed')} />
                    <p className="-mt-2 text-xs text-ink-muted">Customer can exchange this item after delivery.</p>
                    <TextField
                      id="return-days"
                      label="Return / exchange window (days)"
                      type="number"
                      min={1}
                      max={365}
                      step={1}
                      hint="Number of days after delivery during which returns and exchanges are accepted."
                      error={formState.errors.returnDays?.message}
                      {...register('returnDays', { setValueAs: (v) => (v === '' || v === null ? 30 : Number(v)) })}
                    />
                  </div>
                </Card>
                <Card title="Tips">
                  <ul className="space-y-3 text-sm text-ink-muted">
                    <li><span className="font-medium text-ink">Base price</span> — The default selling price shown on the store. Variants can override this individually.</li>
                    <li><span className="font-medium text-ink">Sale price</span> — Optional discounted price. Must be lower than the base price. Shows a strikethrough on the store.</li>
                    <li><span className="font-medium text-ink">Weight & dimensions</span> — Used by shipping carriers to calculate rates. Optional but recommended.</li>
                    <li><span className="font-medium text-ink">Returns accepted</span> — Whether customers can return or exchange this item after delivery.</li>
                    <li><span className="font-medium text-ink">Return window</span> — Days after delivery during which returns are allowed. Default is 30 days.</li>
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════
              TAB: How It's Made
          ══════════════════════════════════════════ */}
          {activeTab === 'made' && (
            <div className="grid gap-6 xl:grid-cols-[1fr_280px]">
              <Card title="Materials, care & specifications">
                <div className="space-y-4">
                  <LocalizedField name="materials" label="Materials" multiline rows={2} />
                  <LocalizedField name="care" label="Care instructions" multiline rows={3} />
                  <SpecsSection />
                </div>
              </Card>
              <div className="xl:self-start xl:sticky xl:top-6">
                <Card title="Tips">
                  <ul className="space-y-3 text-sm text-ink-muted">
                    <li><span className="font-medium text-ink">Materials</span> — List what the product is made from, e.g. "100% wool, natural dyes". Builds trust with customers.</li>
                    <li><span className="font-medium text-ink">Care instructions</span> — How to clean, store or maintain the product, e.g. "Hand wash only, lay flat to dry".</li>
                    <li><span className="font-medium text-ink">Specifications</span> — Add any technical details like thickness, thread count, country of origin, certifications.</li>
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════
              TAB: Legal
          ══════════════════════════════════════════ */}
          {activeTab === 'legal' && (
            <div className="grid gap-6 xl:grid-cols-[1fr_280px]">
              <Card title="Search engine listing" description="Optional. Falls back to the product name and short description.">
                <div className="space-y-4">
                  <LocalizedField name="seo.title" label="SEO title" maxLength={70} />
                  <LocalizedField name="seo.description" label="SEO description" multiline rows={2} maxLength={160} />
                </div>
              </Card>
              <div className="xl:self-start xl:sticky xl:top-6">
                <Card title="Tips">
                  <ul className="space-y-3 text-sm text-ink-muted">
                    <li><span className="font-medium text-ink">SEO title</span> — The title shown in Google search results. Keep it under 60 characters. If left empty, the product name is used.</li>
                    <li><span className="font-medium text-ink">SEO description</span> — The short summary shown below the title in search results. Aim for 120–160 characters. If left empty, the short description is used.</li>
                    <li><span className="font-medium text-ink">Best practice</span> — Include the main keyword naturally, e.g. "Handwoven Kilim Rug – 12×12 inch, Wool, Natural Dyes".</li>
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════
              TAB: Settings
          ══════════════════════════════════════════ */}
          {activeTab === 'settings' && (
            <div className="grid gap-6 xl:grid-cols-[1fr_280px]">
              <div className="space-y-6">
                <Card title="Organisation">
                  <div className="space-y-4">
                    <SelectField id="category" label="Category" error={formState.errors.categoryId?.message} {...register('categoryId')}>
                      <option value="">Select…</option>
                      {(categories ?? []).map((c) => (
                        <option key={c.id} value={c.id}>{c.name.en}{c.isActive ? '' : ' (inactive)'}</option>
                      ))}
                    </SelectField>
                    <SelectField id="item-group" label="Item Group" error={formState.errors.itemGroupId?.message} {...register('itemGroupId')}>
                      <option value="">None</option>
                      {(itemGroups ?? []).filter((g) => g.isActive).map((g) => (
                        <option key={g.id} value={g.id}>{g.nameEn}</option>
                      ))}
                    </SelectField>
                    <SelectField id="nav-link" label="Nav Link" error={formState.errors.navLinkId?.message} {...register('navLinkId')}>
                      <option value="">None</option>
                      {(navLinks ?? []).filter((l) => l.isActive).map((l) => (
                        <option key={l.id} value={l.id}>{l.label.en} ({l.href})</option>
                      ))}
                    </SelectField>
                    <SelectField id="collection" label="Collection" hint="Curated collection pages group products by theme." error={formState.errors.collectionId?.message} {...register('collectionId')}>
                      <option value="">None</option>
                      {(collections ?? []).filter((c) => c.status === 'published').map((c) => (
                        <option key={c.id} value={c.id}>{c.title.en}</option>
                      ))}
                    </SelectField>
                  </div>
                </Card>
                <Card title="Inventory & display">
                  <div className="space-y-4">
                    <TextField id="barcode" label="Barcode" hint="EAN / UPC for stock-taking. Optional." error={formState.errors.barcode?.message} {...register('barcode')} />
                    <TextField id="cost" label="Cost price" prefix="USD" type="number" step="0.01" min={0} hint="Internal only — never shown on the storefront." error={formState.errors.costPrice?.message} {...register('costPrice', { setValueAs: numOrNull })} />
                    <TextField id="order" label="Display order" type="number" min={0} step={1} hint='Lower numbers show first in "Featured" sorting.' error={formState.errors.displayOrder?.message} {...register('displayOrder', { setValueAs: num })} />
                    <fieldset className="space-y-2">
                      <legend className="label">Merchandising flags</legend>
                      <CheckboxField label="Featured" {...register('isFeatured')} />
                      <CheckboxField label="Bestseller" {...register('isBestseller')} />
                      <CheckboxField label="New arrival" {...register('isNew')} />
                    </fieldset>
                  </div>
                </Card>
              </div>
              <div className="xl:self-start xl:sticky xl:top-6">
                <Card title="Tips">
                  <ul className="space-y-3 text-sm text-ink-muted">
                    <li><span className="font-medium text-ink">Category</span> — Controls where the product appears in store navigation.</li>
                    <li><span className="font-medium text-ink">Item Group</span> — Groups related products together (e.g. same design, different sizes).</li>
                    <li><span className="font-medium text-ink">Nav Link</span> — Links the product directly from a header navigation item.</li>
                    <li><span className="font-medium text-ink">Collection</span> — Adds the product to a curated landing page (e.g. Wedding Guide, Top Gifts).</li>
                    <li><span className="font-medium text-ink">Display order</span> — Lower numbers appear first in Featured sorting. Default is 100.</li>
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {/* ── Sticky bottom action bar ── */}
          <ActionBar className="!mt-auto" status={formState.isDirty ? 'Unsaved changes' : product ? 'All changes saved' : 'New product — not saved yet'}>
            {product && status !== 'archived' && (
              <Button variant="ghost" onClick={() => void archive()}>Archive</Button>
            )}
            {status === 'active' ? (
              <>
                <Button variant="outline" loading={saving} onClick={() => void save('draft')}>Move to draft</Button>
                <Button loading={saving} onClick={() => void save('active')}>Save changes</Button>
              </>
            ) : status === 'archived' ? (
              <>
                <Button variant="outline" loading={saving} onClick={() => void save('archived')}>Save</Button>
                <Button loading={saving} onClick={() => void save('draft')}>Restore as draft</Button>
              </>
            ) : (
              <>
                <Button variant="outline" loading={saving} onClick={() => void save('draft')}>Save draft</Button>
                <Button loading={saving} onClick={() => void save('active')}>{product ? 'Activate' : 'Save & activate'}</Button>
              </>
            )}
          </ActionBar>
        </form>
      </FormProvider>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Leave without saving?"
        confirmLabel="Discard changes"
        tone="danger"
        onConfirm={() => blocker.proceed?.()}
      >
        <p className="text-sm text-ink-soft">You have unsaved changes to this product. They will be lost.</p>
      </ConfirmDialog>
    </ContentLangProvider>
  );
}

export default function ProductEditorPage() {
  const { id } = useParams();
  const { data, error, isLoading, refetch } = useQuery(id ? `product:${id}` : null, () => productService.get(id!));
  usePageMeta(id ? (data?.name.en ?? 'Edit product') : 'New product', [{ label: 'Catalog' }, { label: 'Products', to: '/products' }]);
  if (!id) return <Editor key="new" product={null} />;
  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (!data) {
    const notFound = error instanceof ApiError && error.code === 'not_found';
    return (
      <div className="card">
        {notFound ? (
          <EmptyState title="Product not found" body="It may have been removed in this preview session (data resets on refresh)." action={<Link to="/products" className="link">Back to products</Link>} />
        ) : (
          <ErrorState error={error} onRetry={refetch} />
        )}
      </div>
    );
  }
  return <Editor key={data.id} product={data} />;
}
