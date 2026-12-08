import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { processingProfilesApi, returnPoliciesApi } from '@/api';
import type { ProcessingProfile } from '@/api/processingProfiles';
import type { ReturnPolicy } from '@/api/returnPolicies';
import { Button, IconButton } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Dialog';
import { Badge, ErrorState, Notice, Spinner } from '@/components/ui/Feedback';
import { SelectField } from '@/components/ui/Form';
import { Card, PageHeader } from '@/components/ui/Page';
import { ProcessingProfileModal, ReturnPolicyModal } from '@/components/products/ProfilePolicyModals';
import { API_MODE } from '@/api';
import { usePageMeta } from '@/hooks/misc';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { toast } from '@/store';
import { policySummary, processingKindLabel } from '@/utils/profileRules';

type Deleting = { kind: 'profile'; item: ProcessingProfile } | { kind: 'policy'; item: ReturnPolicy } | null;

function DeleteDialog({ target, profiles, policies, onClose }: { target: Deleting; profiles: ProcessingProfile[]; policies: ReturnPolicy[]; onClose: () => void }) {
  const [reassignTo, setReassignTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!target) return null;
  const inUse = (target.item.productCount ?? 0) > 0;
  const others = target.kind === 'profile' ? profiles.filter((p) => p.id !== target.item.id) : policies.filter((p) => p.id !== target.item.id);
  const noun = target.kind === 'profile' ? 'profile' : 'policy';

  const run = async () => {
    setBusy(true); setError(null);
    try {
      if (target.kind === 'profile') await processingProfilesApi.deleteProcessingProfile(target.item.id, reassignTo || undefined);
      else await returnPoliciesApi.deleteReturnPolicy(target.item.id, reassignTo || undefined);
      invalidate(target.kind === 'profile' ? 'processing-profiles' : 'return-policies');
      toast(`${noun === 'profile' ? 'Profile' : 'Policy'} deleted.`, 'success');
      onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete this ${noun}?`}
      footer={(
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={() => void run()} disabled={busy || (inUse && !reassignTo)}>{busy ? 'Deleting…' : 'Delete'}</Button>
        </div>
      )}
    >
      <div className="space-y-4">
        {inUse ? (
          <>
            <p className="text-sm text-ink-soft">{target.item.productCount} product(s) use this {noun}. Choose another {noun} for them first.</p>
            <SelectField label={`Move products to`} required value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
              <option value="">Select a {noun}</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {'kind' in o ? `${processingKindLabel(o.kind)} ${o.label}` : policySummary(o.returnsAccepted, o.exchangesAccepted, o.windowDays)}
                </option>
              ))}
            </SelectField>
          </>
        ) : (
          <p className="text-sm text-ink-soft">No products use this {noun}.</p>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}

export default function ProfilesPoliciesPage() {
  usePageMeta('Profiles & policies');
  const profilesQ = useQuery('processing-profiles', () => processingProfilesApi.fetchProcessingProfiles());
  const policiesQ = useQuery('return-policies', () => returnPoliciesApi.fetchReturnPolicies());
  const [editProfile, setEditProfile] = useState<ProcessingProfile | null | undefined>(undefined); // undefined = closed, null = create
  const [editPolicy, setEditPolicy] = useState<ReturnPolicy | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<Deleting>(null);

  if (!API_MODE) {
    return <Notice tone="info">Processing profiles and return policies are available when the admin is connected to the API.</Notice>;
  }
  if (profilesQ.isError && !profilesQ.data) return <ErrorState error={profilesQ.error} onRetry={profilesQ.refetch} />;
  if (policiesQ.isError && !policiesQ.data) return <ErrorState error={policiesQ.error} onRetry={policiesQ.refetch} />;
  if (!profilesQ.data || !policiesQ.data) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageHeader description="Reusable processing times and return/exchange policies. Each product picks one of each in Pricing & Delivery." />

      <Card
        title="Processing profiles"
        description="How long items take to prepare. The longest profile in an order sets its dispatch-by date."
        actions={<Button size="sm" icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setEditProfile(null)}>Create profile</Button>}
      >
        <ul className="divide-y divide-sand-200">
          {profilesQ.data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{p.name} {p.isDefault && <Badge tone="brand">Default</Badge>}</p>
                <p className="text-xs text-ink-muted">{processingKindLabel(p.kind)} · {p.label} · {p.productCount ?? 0} product(s)</p>
              </div>
              <div className="flex items-center gap-1">
                <IconButton label={`Edit ${p.name}`} onClick={() => setEditProfile(p)}><Pencil className="h-4 w-4" aria-hidden /></IconButton>
                <IconButton label={`Delete ${p.name}`} onClick={() => setDeleting({ kind: 'profile', item: p })}><Trash2 className="h-4 w-4 text-red-700" aria-hidden /></IconButton>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title="Return & exchange policies"
        description="What buyers can return or exchange, and for how long after delivery."
        actions={<Button size="sm" icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setEditPolicy(null)}>Create policy</Button>}
      >
        <ul className="divide-y divide-sand-200">
          {policiesQ.data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{p.name} {p.isDefault && <Badge tone="brand">Default</Badge>}</p>
                <p className="text-xs text-ink-muted">{policySummary(p.returnsAccepted, p.exchangesAccepted, p.windowDays)} · {p.productCount ?? 0} product(s)</p>
              </div>
              <div className="flex items-center gap-1">
                <IconButton label={`Edit ${p.name}`} onClick={() => setEditPolicy(p)}><Pencil className="h-4 w-4" aria-hidden /></IconButton>
                <IconButton label={`Delete ${p.name}`} onClick={() => setDeleting({ kind: 'policy', item: p })}><Trash2 className="h-4 w-4 text-red-700" aria-hidden /></IconButton>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <ProcessingProfileModal open={editProfile !== undefined} onClose={() => setEditProfile(undefined)} profile={editProfile ?? null} onSaved={() => undefined} />
      <ReturnPolicyModal open={editPolicy !== undefined} onClose={() => setEditPolicy(undefined)} policy={editPolicy ?? null} onSaved={() => undefined} />
      <DeleteDialog target={deleting} profiles={profilesQ.data} policies={policiesQ.data} onClose={() => setDeleting(null)} />
    </div>
  );
}
