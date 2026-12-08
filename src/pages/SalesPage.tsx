import { useMemo, useState } from 'react';
import { Pencil, Plus, StopCircle, Tag, Trash2 } from 'lucide-react';
import { salesApi, API_MODE } from '@/api';
import type { AdminSale } from '@/api/sales';
import { ChoiceGroup, SearchableChecklist, type ChecklistItem } from '@/components/settings/Choices';
import { countryName, countryOptions } from '@/components/settings/countryNames';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Dialog';
import { Badge, EmptyState, Notice } from '@/components/ui/Feedback';
import { SelectField, TextField, TextareaField } from '@/components/ui/Form';
import { Menu } from '@/components/ui/Menu';
import { PageHeader } from '@/components/ui/Page';
import { usePageMeta } from '@/hooks/misc';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { productService } from '@/services/productService';
import { confirmAction, toast } from '@/store';
import { dateInputToIso, formatDate, isoToDateInput } from '@/utils/dates';
import { MAX_SALE_DAYS, MAX_SALE_TERMS, discountedPrice, saleDays, validateCustomise, validateListings, type SaleDraft } from '@/utils/saleRules';
import { formatUsd } from '@/utils/money';
import { pluralize } from '@/utils/misc';

const STATUS_TONE: Record<AdminSale['status'], 'success' | 'info' | 'muted' | 'neutral'> = { live: 'success', scheduled: 'info', ended: 'muted', inactive: 'neutral' };
const STATUS_LABEL: Record<AdminSale['status'], string> = { live: 'Live', scheduled: 'Scheduled', ended: 'Ended', inactive: 'Inactive' };
const PRESET_PERCENTS = [10, 20, 25, 30, 50];

type Step = 'customise' | 'listings' | 'review';
interface Draft extends SaleDraft {
  /** Where the offer is valid: 'everywhere' or an ISO-2 code. */
  countryScope: string;
}

const todayKey = () => isoToDateInput(new Date().toISOString());
const tomorrowKey = () => isoToDateInput(new Date(Date.now() + 24 * 3600 * 1000).toISOString());

const blankDraft = (): Draft => ({ percentOff: 20, startDate: todayKey(), endDate: tomorrowKey(), terms: '', name: '', scope: 'all', productIds: [], countryScope: 'everywhere' });

const draftFromSale = (s: AdminSale): Draft => ({
  percentOff: s.percentOff,
  startDate: isoToDateInput(s.startsAt),
  endDate: isoToDateInput(s.endsAt),
  terms: s.terms,
  name: s.name,
  scope: s.scope,
  productIds: s.productIds,
  countryScope: s.countryScope,
});

function scopeLabel(s: AdminSale, names: Map<string, string>): string {
  if (s.scope === 'all') return 'Whole shop';
  const first = s.productIds.slice(0, 2).map((id) => names.get(id)).filter(Boolean);
  return s.productIds.length <= 2 && first.length === s.productIds.length ? first.join(', ') : pluralize(s.productIds.length, 'listing');
}

function SaleWizard({ sale, onClose }: { sale: AdminSale | null; onClose: () => void }) {
  const [step, setStep] = useState<Step>('customise');
  const [draft, setDraft] = useState<Draft>(() => (sale ? draftFromSale(sale) : blankDraft()));
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const { data: products, isLoading: loading } = useQuery('products:all', () => productService.all());
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const errors = validateCustomise(draft);
  const listingError = validateListings(draft);
  const items: ChecklistItem[] = useMemo(() => (products ?? []).map((p): ChecklistItem => ({ id: p.id, label: p.name.en, keywords: p.slug })), [products]);
  const countries = useMemo(() => countryOptions(), []);
  const days = saleDays(draft.startDate, draft.endDate);

  const next = () => {
    setShowErrors(true);
    if (step === 'customise') {
      if (Object.keys(errors).length) return;
      setShowErrors(false);
      setStep('listings');
    } else if (step === 'listings') {
      if (listingError) return;
      setShowErrors(false);
      setStep('review');
    }
  };

  const submit = async () => {
    setSaving(true);
    setServerError(null);
    const input = {
      name: draft.name.trim(),
      percentOff: draft.percentOff as number,
      startsAt: dateInputToIso(draft.startDate) as string,
      endsAt: dateInputToIso(draft.endDate, true) as string,
      countryScope: draft.countryScope,
      terms: draft.terms.trim(),
      scope: draft.scope,
      productIds: draft.scope === 'selected' ? draft.productIds : [],
      isActive: true,
    };
    try {
      if (sale) await salesApi.updateSale(sale.id, input);
      else await salesApi.createSale(input);
      invalidate('sales');
      toast(sale ? 'Sale saved.' : 'Sale created.', 'success');
      onClose();
    } catch (e) {
      setServerError(errorMessage(e));
      setSaving(false);
    }
  };

  const title = { customise: 'Customise your sale', listings: 'Which listings are included in your sale?', review: 'Review your sale details' }[step];
  const sample = 10000; // a $100 item, to show what the percentage means

  return (
    <Modal
      open
      onClose={onClose}
      title={sale ? `Edit sale · ${sale.name}` : 'Set up a sale'}
      description={`Step ${['customise', 'listings', 'review'].indexOf(step) + 1} of 3 · ${title}`}
      size="lg"
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <div className="flex gap-2">
            {step !== 'customise' && <Button variant="outline" onClick={() => setStep(step === 'review' ? 'listings' : 'customise')}>Go back</Button>}
            {step === 'review' ? (
              <Button loading={saving} onClick={submit}>{sale ? 'Save sale' : 'Confirm and create sale'}</Button>
            ) : (
              <Button onClick={next}>{step === 'customise' ? 'Continue' : 'Review and confirm'}</Button>
            )}
          </div>
        </div>
      )}
    >
      {step === 'customise' && (
        <div className="space-y-6">
          <p className="text-[13px] text-ink-muted">Running a sale can help you clear out inventory, attract new customers and encourage shoppers to spend more. The discount you offer is totally up to you.</p>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Discount amount</h3>
            <p className="text-xs text-ink-muted">Sellers that offered at least 25% off received more orders during their sale.</p>
            <div className="flex flex-wrap items-start gap-2">
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PERCENTS.map((p) => (
                  <Button key={p} size="xs" variant={draft.percentOff === p ? 'primary' : 'outline'} onClick={() => set('percentOff', p)}>{p}%</Button>
                ))}
              </div>
              <div className="w-32">
                <TextField id="sale-percent" label="Custom" hideLabel type="number" min={1} max={99} step={1} suffix="%" value={draft.percentOff ?? ''} onChange={(e) => set('percentOff', e.target.value === '' ? null : Number(e.target.value))} error={showErrors ? errors.percentOff : undefined} />
              </div>
            </div>
            {draft.percentOff !== null && !errors.percentOff && (
              <p className="text-xs text-ink-muted">Example: a {formatUsd(sample)} item sells for <strong>{formatUsd(discountedPrice(sample, draft.percentOff))}</strong>. Where a listing already has a lower sale price, that lower price stays.</p>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Where is this offer valid?</h3>
            <SelectField label="Where is this offer valid?" hideLabel hint="You can limit your sale to one country. The country is matched against the shipping address at checkout." value={draft.countryScope} onChange={(e) => set('countryScope', e.target.value)}>
              <option value="everywhere">Everywhere</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </SelectField>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Sale duration</h3>
            <p className="text-xs text-ink-muted">Sales can be set to run up to {MAX_SALE_DAYS} days.</p>
            <div className="grid grid-cols-2 gap-3">
              <TextField id="sale-start" label="Starts" type="date" value={draft.startDate} onChange={(e) => set('startDate', e.target.value)} error={showErrors ? errors.startDate : undefined} />
              <TextField id="sale-end" label="Ends" type="date" value={draft.endDate} min={draft.startDate} onChange={(e) => set('endDate', e.target.value)} error={showErrors ? errors.endDate : undefined} />
            </div>
            {days > 0 && <p className="text-xs text-ink-muted">{pluralize(days, 'day')} (the sale ends at the end of the last day).</p>}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Terms and conditions <span className="font-normal text-ink-muted">(if applicable)</span></h3>
            <TextareaField label={<span className="sr-only">Terms and conditions</span>} rows={3} maxLength={MAX_SALE_TERMS} hint={`List any additional restrictions or terms you want buyers to know about. ${MAX_SALE_TERMS - draft.terms.length} characters remaining.`} value={draft.terms} onChange={(e) => set('terms', e.target.value)} error={showErrors ? errors.terms : undefined} />
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Sale name</h3>
            <TextField id="sale-name" label="Sale name" hideLabel maxLength={60} hint="Buyers won't see this. It's just for you to track the sale. Each name must be unique; use only letters and numbers." value={draft.name} onChange={(e) => set('name', e.target.value)} error={showErrors ? errors.name : undefined} />
          </section>
        </div>
      )}

      {step === 'listings' && (
        <div className="space-y-4">
          <p className="text-[13px] text-ink-muted">Your discount can apply shop-wide, or be limited to specific items.</p>
          <ChoiceGroup
            legend="Included listings"
            value={draft.scope}
            onChange={(v) => set('scope', v)}
            choices={[
              { value: 'all', label: 'All listings', description: 'This sale is shop-wide, and includes all current and future listings.' },
              { value: 'selected', label: 'Select listings', description: 'This sale is limited to specific listings.' },
            ]}
          />
          {draft.scope === 'selected' && (
            <SearchableChecklist legend="Listings in this sale" items={items} value={draft.productIds} onChange={(ids) => set('productIds', ids)} searchPlaceholder="Search listings" loading={loading} error={showErrors ? (listingError ?? undefined) : undefined} />
          )}
        </div>
      )}

      {step === 'review' && (
        <div className="space-y-4">
          <dl className="divide-y divide-sand-200 rounded-lg border border-sand-200 text-[13px]">
            {[
              ['Discount', `${draft.percentOff}% off`],
              ['Valid', draft.countryScope === 'everywhere' ? 'Everywhere' : countryName(draft.countryScope)],
              ['Duration', `${formatDate(dateInputToIso(draft.startDate))} – ${formatDate(dateInputToIso(draft.endDate))}`],
              ['Included listings', draft.scope === 'all' ? 'Whole shop' : pluralize(draft.productIds.length, 'listing')],
              ['Sale name', draft.name.trim()],
              ['Terms', draft.terms.trim() || 'None'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-3 py-2.5"><dt className="text-ink-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
          <p className="text-xs text-ink-muted">Buyers see the sale price, the percentage off and a countdown on the listing. Coupons still apply on top of the sale price.</p>
          {serverError && <Notice tone="error">{serverError}</Notice>}
        </div>
      )}
    </Modal>
  );
}

export default function SalesPage() {
  usePageMeta('Sales');
  const { data, isLoading: loading, error, refetch } = useQuery('sales', () => salesApi.fetchSales());
  const { data: products } = useQuery('products:all', () => productService.all());
  const [wizard, setWizard] = useState<AdminSale | 'new' | null>(null);
  const names = useMemo(() => new Map((products ?? []).map((p) => [p.id, p.name.en] as [string, string])), [products]);

  const end = async (s: AdminSale) => {
    if (!(await confirmAction({ title: `End “${s.name}” now?`, body: 'Prices go back to normal immediately.', confirmLabel: 'End sale', tone: 'danger' }))) return;
    try { await salesApi.endSale(s.id); invalidate('sales'); toast('Sale ended.', 'success'); } catch (e) { toast(errorMessage(e), 'error'); }
  };
  const remove = async (s: AdminSale) => {
    if (!(await confirmAction({ title: `Delete “${s.name}”?`, body: 'This removes the sale and its history.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try { await salesApi.deleteSale(s.id); invalidate('sales'); toast('Sale deleted.', 'success'); } catch (e) { toast(errorMessage(e), 'error'); }
  };

  const columns: Column<AdminSale>[] = [
    { key: 'name', header: 'Sale', cell: (s) => <span className="font-medium">{s.name}</span> },
    { key: 'pct', header: 'Discount', cell: (s) => <span className="num font-semibold">{s.percentOff}% off</span> },
    { key: 'dates', header: 'Dates', cell: (s) => `${formatDate(s.startsAt)} – ${formatDate(s.endsAt)}`, hideBelow: 'sm' },
    { key: 'scope', header: 'Listings', cell: (s) => scopeLabel(s, names), hideBelow: 'md' },
    { key: 'where', header: 'Valid in', cell: (s) => (s.countryScope === 'everywhere' ? 'Everywhere' : countryName(s.countryScope)), hideBelow: 'lg' },
    { key: 'status', header: 'Status', cell: (s) => <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (s) => (
        <Menu
          label={`Actions for ${s.name}`}
          items={[
            { label: 'Edit', icon: <Pencil className="h-4 w-4" aria-hidden />, onSelect: () => setWizard(s) },
            ...(s.status === 'live' || s.status === 'scheduled' ? [{ label: 'End sale', icon: <StopCircle className="h-4 w-4" aria-hidden />, onSelect: () => void end(s) }] : []),
            { label: 'Delete', icon: <Trash2 className="h-4 w-4" aria-hidden />, danger: true, onSelect: () => void remove(s) },
          ]}
        />
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        description="Automatic percentage-off sales. A listing can be in one sale at a time; coupons still apply on top of the sale price."
        actions={API_MODE ? <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setWizard('new')}>Set up a sale</Button> : undefined}
      />
      {!API_MODE && <Notice tone="info">Sales are stored on the server. Connect the admin to the live API to create them.</Notice>}
      {API_MODE && (
        <DataTable
          caption="Sales"
          columns={columns}
          rows={data}
          getRowId={(s) => s.id}
          loading={loading}
          error={error}
          onRetry={refetch}
          empty={<EmptyState icon={<Tag className="h-6 w-6" aria-hidden />} title="No sales yet" body="Set up a sale to discount your whole shop or selected listings for a few days." action={<Button onClick={() => setWizard('new')}>Set up a sale</Button>} />}
        />
      )}
      {wizard && <SaleWizard key={wizard === 'new' ? 'new' : wizard.id} sale={wizard === 'new' ? null : wizard} onClose={() => setWizard(null)} />}
    </div>
  );
}
