import { useState } from 'react';
import { processingProfilesApi, returnPoliciesApi } from '@/api';
import { Button } from '@/components/ui/Button';
import { Notice, Spinner } from '@/components/ui/Feedback';
import { Card } from '@/components/ui/Page';
import { useQuery } from '@/hooks/useQuery';
import { conditionsOfReturn, policySummary, processingKindLabel } from '@/utils/profileRules';
import { ChangePolicyModal, ChangeProfileModal } from './ProfilePolicyModals';

/** Pricing & Delivery card: which processing profile this product uses ("Processing profile*"). */
export function ProcessingProfileCard({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const { data: profiles, isLoading, isError, error } = useQuery('processing-profiles', () => processingProfilesApi.fetchProcessingProfiles());
  const [open, setOpen] = useState(false);
  const current = profiles?.find((p) => p.id === (value ?? profiles.find((x) => x.isDefault)?.id));

  return (
    <Card title="Processing profile" description="How long you need to prepare this item. It sets the dispatch-by date on orders.">
      {isLoading && !profiles && <Spinner />}
      {isError && !profiles && <Notice tone="error">Couldn’t load processing profiles. {error instanceof Error ? error.message : ''}</Notice>}
      {profiles && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-sand-300 px-3 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{current ? processingKindLabel(current.kind) : 'Store default'}</p>
            <p className="text-xs text-ink-muted">{current ? `${current.label}${!value ? ' · store default' : ''}` : 'No profile set'}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Change profile</Button>
        </div>
      )}
      {profiles && <ChangeProfileModal open={open} onClose={() => setOpen(false)} profiles={profiles} value={value} onSelect={onChange} />}
    </Card>
  );
}

/** Pricing & Delivery card: which return/exchange policy this product uses. */
export function ReturnPolicyCard({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const { data: policies, isLoading, isError, error } = useQuery('return-policies', () => returnPoliciesApi.fetchReturnPolicies());
  const [open, setOpen] = useState(false);
  const current = policies?.find((p) => p.id === (value ?? policies.find((x) => x.isDefault)?.id));

  return (
    <Card title="Returns & exchanges" description="These settings appear on the product page for customers.">
      {isLoading && !policies && <Spinner />}
      {isError && !policies && <Notice tone="error">Couldn’t load policies. {error instanceof Error ? error.message : ''}</Notice>}
      {policies && (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3 rounded-lg border border-sand-300 px-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{current ? policySummary(current.returnsAccepted, current.exchangesAccepted, current.windowDays) : 'Store default'}</p>
              {current && !value && <p className="text-xs text-ink-muted">Store default</p>}
            </div>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Change policy</Button>
          </div>
          {current && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-ink-muted">
              {conditionsOfReturn(current.returnsAccepted, current.exchangesAccepted, current.windowDays).map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
        </div>
      )}
      {policies && <ChangePolicyModal open={open} onClose={() => setOpen(false)} policies={policies} value={value} onSelect={onChange} />}
    </Card>
  );
}
