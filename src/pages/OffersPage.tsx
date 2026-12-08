import { useState } from 'react';
import { Check, HandCoins, MessageSquare, X } from 'lucide-react';
import { API_MODE, offersApi } from '@/api';
import type { AdminOffer, OfferTab } from '@/api/offers';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Dialog';
import { Badge, EmptyState, Notice } from '@/components/ui/Feedback';
import { TextField } from '@/components/ui/Form';
import { PageHeader, Tabs } from '@/components/ui/Page';
import { usePageMeta } from '@/hooks/misc';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { confirmAction, toast } from '@/store';
import { formatDateTime } from '@/utils/dates';
import { formatUsd, toMinor } from '@/utils/money';
import { OFFER_STATUS_LABEL, OFFER_STATUS_TONE, canDecide, percentOfPrice, validateCounter } from '@/utils/offerRules';

const TABS: Array<{ id: OfferTab; label: string }> = [
  { id: 'pending', label: 'Pending' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'declined', label: 'Declined' },
  { id: 'all', label: 'All' },
];

function CounterDialog({ offer, onClose }: { offer: AdminOffer; onClose: () => void }) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const counter = value.trim() === '' ? null : toMinor(Number(value));
  const problem = validateCounter(counter, offer.amount, offer.currentPrice);

  const send = async () => {
    if (problem || counter === null) return;
    setSaving(true);
    setServerError(null);
    try {
      await offersApi.decideOffer(offer.id, { action: 'counter', counterAmount: counter });
      invalidate('offers');
      toast('Counter offer sent.', 'success');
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
      title="Counter offer"
      description={`${offer.productName}${offer.variantLabel ? ` · ${offer.variantLabel}` : ''}`}
      footer={(
        <div className="flex w-full justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={!!problem || saving} loading={saving} onClick={() => void send()}>Send counter offer</Button>
        </div>
      )}
    >
      <div className="space-y-3 text-[13px]">
        <p>
          {offer.customer.name} offered <strong className="num">{formatUsd(offer.amount)}</strong> per item
          {offer.currentPrice !== null && <> against a current price of <strong className="num">{formatUsd(offer.currentPrice)}</strong></>}.
        </p>
        <TextField
          id="counter-amount"
          label="Your counter (per item)"
          prefix="USD"
          type="number"
          step="0.01"
          min={0}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={value !== '' ? problem ?? undefined : undefined}
          hint={`Between ${formatUsd(offer.amount + 1)} and ${offer.currentPrice !== null ? formatUsd(offer.currentPrice - 1) : 'the current price'}. The buyer has 48 hours to accept.`}
        />
        {serverError && <Notice tone="error">{serverError}</Notice>}
      </div>
    </Modal>
  );
}

export default function OffersPage() {
  usePageMeta('Offers');
  const [tab, setTab] = useState<OfferTab>('pending');
  const { data, isLoading: loading, error, refetch } = useQuery(API_MODE ? `offers:${tab}` : null, () => offersApi.fetchOffers(tab));
  const [counter, setCounter] = useState<AdminOffer | null>(null);

  const decide = async (offer: AdminOffer, action: 'accept' | 'decline') => {
    const accept = action === 'accept';
    const ok = await confirmAction({
      title: accept ? `Accept ${formatUsd(offer.amount)} from ${offer.customer.name}?` : `Decline this offer from ${offer.customer.name}?`,
      body: accept
        ? `They can buy up to ${offer.quantity} item(s) at ${formatUsd(offer.amount)} each during the next 48 hours.`
        : 'The buyer is told the offer was declined.',
      confirmLabel: accept ? 'Accept offer' : 'Decline',
      tone: accept ? 'primary' : 'danger',
    });
    if (!ok) return;
    try {
      await offersApi.decideOffer(offer.id, { action });
      invalidate('offers');
      toast(accept ? 'Offer accepted.' : 'Offer declined.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const columns: Column<AdminOffer>[] = [
    {
      key: 'product',
      header: 'Product',
      cell: (o) => (
        <div className="flex items-center gap-3">
          {o.imageUrl && <img src={o.imageUrl} alt="" className="h-10 w-10 rounded-md object-cover" />}
          <div className="min-w-0">
            <p className="truncate font-medium">{o.productName}</p>
            {o.variantLabel && <p className="truncate text-xs text-ink-muted">{o.variantLabel}</p>}
          </div>
        </div>
      ),
    },
    { key: 'buyer', header: 'Buyer', cell: (o) => <div><p className="font-medium">{o.customer.name}</p><p className="text-xs text-ink-muted">{o.customer.email}</p></div>, hideBelow: 'md' },
    { key: 'price', header: 'Price', cell: (o) => <span className="num">{o.currentPrice !== null ? formatUsd(o.currentPrice) : '—'}</span>, hideBelow: 'sm' },
    {
      key: 'offer',
      header: 'Offer',
      cell: (o) => {
        const pct = percentOfPrice(o.amount, o.currentPrice);
        return (
          <div className="num">
            <p className="font-semibold">{formatUsd(o.amount)}{o.quantity > 1 && <span className="font-normal text-ink-muted"> × {o.quantity}</span>}</p>
            {pct !== null && <p className="text-xs text-ink-muted">{pct}% of price</p>}
            {o.counterAmount !== null && <p className="text-xs text-ink-muted">Countered at {formatUsd(o.counterAmount)}</p>}
          </div>
        );
      },
    },
    { key: 'message', header: 'Message', cell: (o) => <span className="line-clamp-2 max-w-[16rem] text-[13px] text-ink-soft">{o.message || '—'}</span>, hideBelow: 'xl' },
    { key: 'date', header: 'Sent', cell: (o) => formatDateTime(o.createdAt), hideBelow: 'lg' },
    { key: 'status', header: 'Status', cell: (o) => <Badge tone={OFFER_STATUS_TONE[o.status]}>{OFFER_STATUS_LABEL[o.status]}</Badge> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (o) => canDecide(o) ? (
        <div className="flex justify-end gap-1.5">
          <Button size="xs" icon={<Check className="h-3.5 w-3.5" aria-hidden />} onClick={() => void decide(o, 'accept')}>Accept</Button>
          <Button size="xs" variant="outline" icon={<MessageSquare className="h-3.5 w-3.5" aria-hidden />} onClick={() => setCounter(o)}>Counter</Button>
          <Button size="xs" variant="ghost" icon={<X className="h-3.5 w-3.5" aria-hidden />} onClick={() => void decide(o, 'decline')}>Decline</Button>
        </div>
      ) : null,
    },
  ];

  return (
    <div>
      <PageHeader description="Price offers from signed-in buyers on products that have “Accept offers” turned on. An accepted offer becomes a private price for that buyer for 48 hours." />
      {!API_MODE && <Notice tone="info">Offers are stored on the server. Connect the admin to the live API to manage them.</Notice>}
      {API_MODE && (
        <>
          <Tabs
            label="Offer status"
            value={tab}
            onChange={(id) => setTab(id as OfferTab)}
            tabs={TABS.map((t) => ({ id: t.id, label: t.id === 'pending' && data?.pendingCount ? `Pending (${data.pendingCount})` : t.label }))}
            className="mb-4"
          />
          <DataTable
            caption="Offers"
            columns={columns}
            rows={data?.items}
            getRowId={(o) => o.id}
            loading={loading}
            error={error}
            onRetry={refetch}
            empty={<EmptyState icon={<HandCoins className="h-6 w-6" aria-hidden />} title={tab === 'pending' ? 'No pending offers' : 'No offers here'} body="Turn on “Accept offers” in a product’s Pricing & Delivery tab to let buyers send you offers." />}
          />
        </>
      )}
      {counter && <CounterDialog offer={counter} onClose={() => setCounter(null)} />}
    </div>
  );
}
