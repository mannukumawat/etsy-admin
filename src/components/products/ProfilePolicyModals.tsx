import { useEffect, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { processingProfilesApi, returnPoliciesApi } from '@/api';
import type { ProcessingProfile } from '@/api/processingProfiles';
import type { ReturnPolicy } from '@/api/returnPolicies';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Dialog';
import { Badge, Notice } from '@/components/ui/Feedback';
import { SelectField, Switch, TextField } from '@/components/ui/Form';
import { invalidate } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { toast } from '@/store';
import { cn } from '@/utils/misc';
import {
  PROCESSING_PRESETS,
  RETURN_WINDOW_OPTIONS,
  conditionsOfReturn,
  policySummary,
  presetValueFor,
  processingKindLabel,
  validateProcessingRange,
  type ProcessingKind,
  type ProcessingUnit,
} from '@/utils/profileRules';

// Modals shared by the product editor (Pricing & Delivery tab) and the "Profiles & policies" settings page.
// Profiles/policies only exist in live API mode; callers hide the cards otherwise.

// ---------------------------------------------------------------------------------------------
// Processing profile: create / edit
// ---------------------------------------------------------------------------------------------

export function ProcessingProfileModal({
  open,
  onClose,
  profile,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  /** null = create. */
  profile: ProcessingProfile | null;
  onSaved: (profile: ProcessingProfile) => void;
}) {
  const [kind, setKind] = useState<ProcessingKind>('ready_to_dispatch');
  const [preset, setPreset] = useState('1-2');
  const [min, setMin] = useState('1');
  const [max, setMax] = useState('2');
  const [unit, setUnit] = useState<ProcessingUnit>('days');
  const [name, setName] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKind(profile?.kind ?? 'ready_to_dispatch');
    setPreset(profile ? presetValueFor(profile.minDays, profile.maxDays, profile.unit) : '');
    setMin(String(profile?.minDays ?? 1));
    setMax(String(profile?.maxDays ?? 2));
    setUnit(profile?.unit ?? 'days');
    setName(profile?.name ?? '');
    setIsDefault(profile?.isDefault ?? false);
    setTouched(false);
    setApiError(null);
  }, [open, profile]);

  const custom = preset === 'custom';
  const range = (() => {
    if (custom) return { min: Number(min), max: Number(max), unit };
    const p = PROCESSING_PRESETS.find((x) => x.value === preset);
    return p ? { min: p.min, max: p.max, unit: 'days' as ProcessingUnit } : null;
  })();
  const rangeErrors = range ? validateProcessingRange(range.min, range.max, range.unit) : {};
  const valid = !!range && !rangeErrors.minDays && !rangeErrors.maxDays;

  const choosePreset = (value: string) => {
    setPreset(value);
    const p = PROCESSING_PRESETS.find((x) => x.value === value);
    if (p) { setMin(String(p.min)); setMax(String(p.max)); setUnit('days'); }
  };

  const save = async () => {
    setTouched(true);
    if (!valid || !range) return;
    setSaving(true); setApiError(null);
    try {
      const input = { name: name.trim(), kind, minDays: range.min, maxDays: range.max, unit: range.unit, isDefault };
      const saved = profile ? await processingProfilesApi.updateProcessingProfile(profile.id, input) : await processingProfilesApi.createProcessingProfile(input);
      invalidate('processing-profiles');
      toast(profile ? 'Processing profile saved.' : 'Processing profile created.', 'success');
      onSaved(saved);
      onClose();
    } catch (e) { setApiError(errorMessage(e)); } finally { setSaving(false); }
  };

  const kindCards: Array<{ value: ProcessingKind; title: string; body: string }> = [
    { value: 'made_to_order', title: 'Made to order', body: 'Item is created or personalised once the order is placed' },
    { value: 'ready_to_dispatch', title: 'Ready to dispatch', body: 'Item is already made' },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={profile ? 'Edit processing profile' : 'Create processing profile'}
      description="These details help us know how you prepare items when receiving an order."
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving || (touched && !valid)}>{saving ? 'Saving…' : 'Apply'}</Button>
        </div>
      )}
    >
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-ink-soft">Are your items made to order, or ready to dispatch?<span className="text-brand-700"> *</span></legend>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
            {kindCards.map((card) => (
              <label key={card.value} className={cn('cursor-pointer rounded-lg border px-3 py-3 transition-colors', kind === card.value ? 'border-ink bg-ivory-50' : 'border-sand-300 hover:border-ink-faint')}>
                <input type="radio" name="processing-kind" value={card.value} checked={kind === card.value} onChange={() => setKind(card.value)} className="sr-only" />
                <span className="block text-sm font-semibold text-ink">{card.title}</span>
                <span className="mt-0.5 block text-xs text-ink-muted">{card.body}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <SelectField
            label="How much processing time do you need?"
            required
            value={preset}
            onChange={(e) => choosePreset(e.target.value)}
            error={touched && !range ? 'Select processing time.' : undefined}
            hint="We use an item's processing time to calculate your dispatch-by dates."
          >
            <option value="">Select processing time</option>
            {PROCESSING_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            <option value="custom">Custom range</option>
          </SelectField>

          {custom && (
            <div className="mt-3 flex flex-wrap items-start gap-3">
              <TextField label="From" type="number" min={1} step={1} value={min} onChange={(e) => setMin(e.target.value)} containerClassName="w-24" error={rangeErrors.minDays} />
              <span className="mt-8 text-ink-muted" aria-hidden>–</span>
              <TextField label="To" type="number" min={1} step={1} value={max} onChange={(e) => setMax(e.target.value)} containerClassName="w-24" error={rangeErrors.maxDays} />
              <fieldset className="mt-7 flex items-center gap-4 text-sm">
                <legend className="sr-only">Unit</legend>
                {(['days', 'weeks'] as const).map((u) => (
                  <label key={u} className="flex items-center gap-1.5">
                    <input type="radio" name="processing-unit" checked={unit === u} onChange={() => setUnit(u)} />
                    {u === 'days' ? 'Days' : 'Weeks'}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
        </div>

        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} hint="Optional. Left blank, it is named after the type and time (for example “Made to order 3-5 days”)." />
        <Switch checked={isDefault} onChange={setIsDefault} label="Use as the store default" description="Products without a profile use the default." />
        {apiError && <Notice tone="error">{apiError}</Notice>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Processing profile: change (pick one for a product)
// ---------------------------------------------------------------------------------------------

export function ChangeProfileModal({
  open,
  onClose,
  profiles,
  value,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  profiles: ProcessingProfile[];
  /** Selected profile id; null = the store default. */
  value: string | null;
  onSelect: (id: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const applied = value ?? profiles.find((p) => p.isDefault)?.id ?? null;
  return (
    <>
      <Modal open={open && !creating} onClose={onClose} title="Change profile" description="Choose how long you need to prepare this item." footer={<Button variant="ghost" onClick={onClose}>Cancel</Button>}>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold text-ink">More profiles</p>
            <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setCreating(true)}>Create new</Button>
          </div>
          <ul className="space-y-2">
            {profiles.map((p) => {
              const isApplied = p.id === applied;
              return (
                <li key={p.id} className={cn('flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5', isApplied ? 'border-ink' : 'border-sand-300')}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{processingKindLabel(p.kind)}</p>
                    <p className="text-xs text-ink-muted">{p.label}{p.isDefault && ' · store default'}</p>
                  </div>
                  {isApplied ? (
                    <Badge tone="success"><Check className="mr-1 inline h-3 w-3" aria-hidden />Applied</Badge>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => { onSelect(p.id); onClose(); }}>Apply</Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </Modal>
      <ProcessingProfileModal open={open && creating} onClose={() => setCreating(false)} profile={null} onSaved={(saved) => { onSelect(saved.id); setCreating(false); onClose(); }} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Return policy: create / edit
// ---------------------------------------------------------------------------------------------

export function ReturnPolicyModal({
  open,
  onClose,
  policy,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  /** null = create. */
  policy: ReturnPolicy | null;
  onSaved: (policy: ReturnPolicy) => void;
}) {
  const [returns, setReturns] = useState(true);
  const [exchanges, setExchanges] = useState(true);
  const [windowDays, setWindowDays] = useState(30);
  const [name, setName] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReturns(policy?.returnsAccepted ?? true);
    setExchanges(policy?.exchangesAccepted ?? true);
    setWindowDays(policy?.windowDays ?? 30);
    setName(policy?.name ?? '');
    setIsDefault(policy?.isDefault ?? false);
    setApiError(null);
  }, [open, policy]);

  const accepts = returns || exchanges;

  const save = async () => {
    setSaving(true); setApiError(null);
    try {
      const input = { name: name.trim(), returnsAccepted: returns, exchangesAccepted: exchanges, windowDays, isDefault };
      const saved = policy ? await returnPoliciesApi.updateReturnPolicy(policy.id, input) : await returnPoliciesApi.createReturnPolicy(input);
      invalidate('return-policies');
      toast(policy ? 'Policy saved.' : 'Policy created.', 'success');
      onSaved(saved);
      onClose();
    } catch (e) { setApiError(errorMessage(e)); } finally { setSaving(false); }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={policy ? 'Edit policy' : 'Create a policy'}
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : policy ? 'Save' : 'Save and apply'}</Button>
        </div>
      )}
    >
      <div className="space-y-5">
        <Switch checked={returns} onChange={setReturns} label="Returns" description="I accept returns of this item" />
        <Switch checked={exchanges} onChange={setExchanges} label="Exchanges" description="I accept exchanges of this item" />
        {accepts && (
          <SelectField label="Time-frame" required value={String(windowDays)} onChange={(e) => setWindowDays(Number(e.target.value))} hint="Buyer must contact me and send item back within">
            {RETURN_WINDOW_OPTIONS.map((d) => <option key={d} value={d}>{d} days of delivery</option>)}
          </SelectField>
        )}
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-ink">Conditions of return</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">
            {conditionsOfReturn(returns, exchanges, windowDays).map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} hint="Optional. Left blank, it is named after the policy (for example “Returns and exchanges 30 days”)." />
        <Switch checked={isDefault} onChange={setIsDefault} label="Use as the store default" description="Products without a policy use the default." />
        {apiError && <Notice tone="error">{apiError}</Notice>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Return policy: change (pick one for a product)
// ---------------------------------------------------------------------------------------------

export function ChangePolicyModal({
  open,
  onClose,
  policies,
  value,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  policies: ReturnPolicy[];
  /** Selected policy id; null = the store default. */
  value: string | null;
  onSelect: (id: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const applied = value ?? policies.find((p) => p.isDefault)?.id ?? null;
  return (
    <>
      <Modal open={open && !creating} onClose={onClose} title="Return and exchange policies" description="Select a policy or create a new option." footer={<Button variant="ghost" onClick={onClose}>Cancel</Button>}>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Link to="/settings/profiles" className="link text-[13px]">Policy settings</Link>
            <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setCreating(true)}>Create policy</Button>
          </div>
          <ul className="space-y-2">
            {policies.map((p) => {
              const isApplied = p.id === applied;
              return (
                <li key={p.id} className={cn('flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5', isApplied ? 'border-ink' : 'border-sand-300')}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{policySummary(p.returnsAccepted, p.exchangesAccepted, p.windowDays)}{p.isDefault && <span className="ml-2 text-xs font-normal text-ink-muted">store default</span>}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{p.conditions[2] ?? p.conditions[0]}</p>
                  </div>
                  {isApplied ? (
                    <Badge tone="success"><Check className="mr-1 inline h-3 w-3" aria-hidden />Applied</Badge>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => { onSelect(p.id); onClose(); }}>Apply</Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </Modal>
      <ReturnPolicyModal open={open && creating} onClose={() => setCreating(false)} policy={null} onSaved={(saved) => { onSelect(saved.id); setCreating(false); onClose(); }} />
    </>
  );
}
