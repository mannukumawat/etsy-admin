import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, PackageCheck, RotateCcw } from 'lucide-react';
import { mediaUrl } from '@/api';
import { useMediaMap } from '@/components/media/MediaPicker';
import { Button } from '@/components/ui/Button';
import { ErrorState, Notice, Spinner } from '@/components/ui/Feedback';
import { Card, PageHeader } from '@/components/ui/Page';
import { usePageMeta } from '@/hooks/misc';
import { useQuery, invalidate } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { toast } from '@/store';
import { formatDateTime } from '@/utils/dates';
import { formatWithCode } from '@/utils/money';
import { cn } from '@/utils/misc';
import {
  fetchReturn,
  approveReturn,
  rejectReturn,
  arrangePickup,
  confirmShipping,
  receiveReturn,
  inspectReturn,
  processRefund,
  verifyRefund,
  addReturnNote,
  type AdminReturn,
} from '@/api/returns';

const STATUS_BADGE: Record<string, string> = {
  requested: 'bg-sky-50 border-sky-200 text-sky-900',
  approved: 'bg-amber-50 border-amber-200 text-amber-900',
  rejected: 'bg-red-50 border-red-200 text-red-900',
  shipping_arranged: 'bg-purple-50 border-purple-200 text-purple-900',
  in_transit: 'bg-indigo-50 border-indigo-200 text-indigo-900',
  received: 'bg-teal-50 border-teal-200 text-teal-900',
  inspected: 'bg-orange-50 border-orange-200 text-orange-900',
  refunded: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  withdrawn: 'bg-sand-100 border-sand-300 text-ink-muted',
  closed: 'bg-sand-100 border-sand-300 text-ink-muted',
};

const STATUS_LABELS: Record<string, string> = {
  requested: 'Needs review', approved: 'Ready for return', rejected: 'Rejected',
  shipping_arranged: 'Pickup arranged', in_transit: 'In transit', received: 'Needs inspection',
  inspected: 'Ready to refund', refunded: 'Refunded', withdrawn: 'Withdrawn', closed: 'Closed',
};

const REASON_LABELS: Record<string, string> = {
  damaged: 'Damaged', wrong_item: 'Wrong item', not_as_described: 'Not as described',
  changed_mind: 'Changed mind', quality_issue: 'Quality issue', other: 'Other',
};

const STEPS = [
  { id: 'requested', label: 'Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'shipping_arranged', label: 'Pickup' },
  { id: 'in_transit', label: 'In transit' },
  { id: 'received', label: 'Received' },
  { id: 'inspected', label: 'Inspected' },
  { id: 'refunded', label: 'Refunded' },
] as const;

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cn('inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold', STATUS_BADGE[status] ?? 'bg-sand-100 border-sand-300 text-ink-muted')}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function ReturnProgress({ status }: { status: string }) {
  if (status === 'rejected' || status === 'withdrawn' || status === 'closed') {
    return <div className="card border-sand-300 bg-sand-50 px-4 py-3 text-sm font-medium text-ink-soft">Return {STATUS_LABELS[status]?.toLowerCase() ?? status}</div>;
  }
  const current = Math.max(0, STEPS.findIndex((step) => step.id === status));
  return (
    <section className="card px-4 py-4 sm:px-5" aria-label="Return progress">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Return progress</h2>
          <p className="mt-0.5 text-xs text-ink-muted">{current < STEPS.length - 1 ? `Next: ${STEPS[current + 1].label}` : 'Refund complete'}</p>
        </div>
        <StatusBadge status={status} />
      </div>
      <ol className="grid grid-cols-7">
        {STEPS.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={step.id} className="relative min-w-0 text-center">
              {index > 0 && <span className={cn('absolute left-0 right-1/2 top-3 h-0.5', index <= current ? 'bg-brand-600' : 'bg-sand-200')} aria-hidden />}
              {index < STEPS.length - 1 && <span className={cn('absolute left-1/2 right-0 top-3 h-0.5', index < current ? 'bg-brand-600' : 'bg-sand-200')} aria-hidden />}
              <span className={cn('relative mx-auto flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white', done || active ? 'border-brand-600 text-brand-700' : 'border-sand-300 text-ink-faint')}>
                {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <span className="text-[10px] font-semibold">{index + 1}</span>}
              </span>
              <span className={cn('mt-1.5 block truncate px-0.5 text-[9px] sm:text-[11px]', active ? 'font-semibold text-ink' : 'text-ink-muted')}>{step.label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide">{label}</p>
      <p className="mt-0.5 text-sm text-ink">{value ?? '—'}</p>
    </div>
  );
}

function ApprovePanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const [approvedQty, setApprovedQty] = useState(String(ret.requestedQty));
  const [shippingFee, setShippingFee] = useState('0');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      const shippingFeeMinor = Math.round((Number(shippingFee) || 0) * 100);
      await approveReturn(ret.id, { approvedQty: Number(approvedQty), shippingFee: shippingFeeMinor, note: note || undefined });
      toast('Return approved.', 'success');
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-ink">Approve return</h4>
      <div>
        <label className="label">Approved quantity (of {ret.requestedQty})</label>
        <input type="number" min={1} max={ret.requestedQty} value={approvedQty} onChange={(e) => setApprovedQty(e.target.value)} className="input w-full" />
      </div>
      <div>
        <label className="label">Return shipping fee ({ret.currency ?? 'USD'})</label>
        <input type="number" min={0} step={0.01} value={shippingFee} onChange={(e) => setShippingFee(e.target.value)} className="input w-full" />
        <p className="mt-1 text-xs text-ink-muted">Enter 0 when the store covers return shipping.</p>
      </div>
      <div>
        <label className="label">Note (visible to customer)</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input w-full" placeholder="Optional instructions…" />
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <Button size="sm" onClick={submit} loading={busy}>Approve</Button>
    </div>
  );
}

function RejectPanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!reason.trim()) { setErr('Reason required.'); return; }
    setBusy(true); setErr('');
    try {
      await rejectReturn(ret.id, { reason });
      toast('Return rejected.', 'success');
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3 mt-4 pt-4 border-t border-sand-200">
      <h4 className="text-sm font-semibold text-red-700">Reject return</h4>
      <div>
        <label className="label">Reason (shown to customer)</label>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="input w-full" placeholder="Explain why the return cannot be accepted…" />
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <Button size="sm" variant="outline" onClick={submit} loading={busy} className="border-red-300 text-red-700 hover:bg-red-50">Reject</Button>
    </div>
  );
}

function PickupPanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const [pickupAddress, setPickupAddress] = useState(ret.customerAddress ?? '');
  const [carrier, setCarrier] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!pickupAddress.trim()) { setErr('Pickup address required.'); return; }
    setBusy(true); setErr('');
    try {
      await arrangePickup(ret.id, { pickupAddress, carrier: carrier || undefined, note: note || undefined });
      toast('Pickup arranged.', 'success');
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-ink">Arrange pickup</h4>
      <div>
        <label className="label">Pickup address</label>
        <textarea value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} rows={3} className="input w-full" placeholder="Address where item will be collected…" />
      </div>
      <div>
        <label className="label">Carrier (optional)</label>
        <input type="text" value={carrier} onChange={(e) => setCarrier(e.target.value)} className="input w-full" placeholder="e.g. Delhivery" />
      </div>
      <div>
        <label className="label">Customer note (optional)</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input w-full" />
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <Button size="sm" onClick={submit} loading={busy}>Arrange pickup</Button>
    </div>
  );
}

function ShippingPanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!carrier.trim() || !tracking.trim()) { setErr('Carrier and tracking required.'); return; }
    setBusy(true); setErr('');
    try {
      await confirmShipping(ret.id, { carrier, tracking });
      toast('Self-ship confirmed.', 'success');
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3 mt-4 pt-4 border-t border-sand-200">
      <h4 className="text-sm font-semibold text-ink">Confirm self-ship tracking</h4>
      <div>
        <label className="label">Carrier</label>
        <input type="text" value={carrier} onChange={(e) => setCarrier(e.target.value)} className="input w-full" placeholder="e.g. India Post" />
      </div>
      <div>
        <label className="label">Tracking number</label>
        <input type="text" value={tracking} onChange={(e) => setTracking(e.target.value)} className="input w-full" />
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <Button size="sm" onClick={submit} loading={busy}>Confirm shipping</Button>
    </div>
  );
}

function ReceivePanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const [receivedQty, setReceivedQty] = useState(String(ret.approvedQty ?? ret.requestedQty));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      await receiveReturn(ret.id, { receivedQty: Number(receivedQty), note: note || undefined });
      toast('Receipt recorded.', 'success');
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-ink">Record receipt</h4>
      <div>
        <label className="label">Received quantity</label>
        <input type="number" min={0} max={ret.approvedQty ?? ret.requestedQty} value={receivedQty} onChange={(e) => setReceivedQty(e.target.value)} className="input w-full" />
      </div>
      <div>
        <label className="label">Note (optional)</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input w-full" />
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <Button size="sm" onClick={submit} loading={busy}>Record receipt</Button>
    </div>
  );
}

function InspectPanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const max = ret.receivedQty ?? 0;
  const [acceptedQty, setAcceptedQty] = useState(String(max));
  const [rejectedQty, setRejectedQty] = useState('0');
  const [restockAccepted, setRestockAccepted] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const accepted = Number(acceptedQty) || 0;
  const rejected = Number(rejectedQty) || 0;
  const classified = accepted + rejected;
  const remaining = Math.max(0, max - classified);
  const invalid = accepted < 0 || rejected < 0 || classified > max;

  const submit = async () => {
    const a = Number(acceptedQty); const r = Number(rejectedQty);
    if (a + r > max) { setErr(`Accepted + rejected cannot exceed received qty (${max}).`); return; }
    setBusy(true); setErr('');
    try {
      await inspectReturn(ret.id, { acceptedQty: a, rejectedQty: r, restockAccepted, note: note || undefined });
      toast('Inspection recorded.', 'success');
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3.5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 shadow-sm"><PackageCheck className="h-5 w-5" aria-hidden /></span>
          <div>
            <h4 className="text-sm font-semibold text-ink">Inspect returned items</h4>
            <p className="mt-0.5 text-xs leading-5 text-ink-muted">You received <strong className="text-ink">{max} {max === 1 ? 'item' : 'items'}</strong>. Record how many passed inspection.</p>
          </div>
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Inspection result</legend>
        <div className="grid grid-cols-2 gap-3">
          <label className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
            <span className="block text-xs font-medium text-emerald-900">Accepted</span>
            <span className="mt-0.5 block text-[11px] text-emerald-800/70">Eligible for refund</span>
            <input aria-label="Accepted quantity" type="number" min={0} max={max} value={acceptedQty} onChange={(e) => setAcceptedQty(e.target.value)} className="input mt-2 w-full bg-white text-center text-base font-semibold" />
          </label>
          <label className="rounded-xl border border-red-200 bg-red-50/50 p-3">
            <span className="block text-xs font-medium text-red-900">Rejected</span>
            <span className="mt-0.5 block text-[11px] text-red-800/70">Not accepted</span>
            <input aria-label="Rejected quantity" type="number" min={0} max={max} value={rejectedQty} onChange={(e) => setRejectedQty(e.target.value)} className="input mt-2 w-full bg-white text-center text-base font-semibold" />
          </label>
        </div>
        <div className={cn('mt-2 flex items-center justify-between rounded-lg px-3 py-2 text-xs', invalid ? 'bg-red-50 text-red-700' : 'bg-sand-50 text-ink-muted')}>
          <span>{classified} of {max} classified</span>
          <span>{invalid ? `${classified - max} over limit` : `${remaining} remaining`}</span>
        </div>
      </fieldset>

      <label className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors', restockAccepted ? 'border-brand-300 bg-brand-50/40' : 'border-sand-200 bg-white')}>
        <input type="checkbox" checked={restockAccepted} onChange={(e) => setRestockAccepted(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
        <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden />
        <span>
          <span className="block text-sm font-medium text-ink">Return accepted items to inventory</span>
          <span className="mt-0.5 block text-xs leading-5 text-ink-muted">Adds accepted quantities back to available stock.</span>
        </span>
      </label>
      <div>
        <label className="label">Inspection note <span className="font-normal text-ink-faint">(optional)</span></label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="input w-full" placeholder="Add condition details or explain rejected items…" />
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <Button className="w-full" onClick={submit} loading={busy} disabled={invalid}>Save inspection & continue</Button>
    </div>
  );
}

function RefundPanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const isWalletOrder = ret.orderPaymentMethod === 'wallet';
  const defaultMethod = isWalletOrder ? 'store_credit'
    : ret.customerRefundPreference === 'wallet' ? 'store_credit'
    : ret.customerRefundPreference === 'original' ? 'original'
    : 'original';
  // Show amounts in major units (dollars) — convert to minor on submit
  const [amountMajor, setAmountMajor] = useState((ret.refundableAmount / 100).toFixed(2));
  const [method, setMethod] = useState(defaultMethod);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    const amountMinor = Math.round(parseFloat(amountMajor) * 100);
    if (!amountMinor || amountMinor <= 0) { setErr('Enter a valid amount.'); return; }
    if (amountMinor > ret.refundableAmount) { setErr(`Max refundable: ${formatWithCode(ret.refundableAmount, ret.currency ?? 'USD')}`); return; }
    setBusy(true); setErr('');
    try {
      await processRefund(ret.id, { amount: amountMinor, method, reference: reference || undefined, note: note || undefined });
      toast(
        method === 'original'
          ? 'Refund issued via the payment provider.'
          : method === 'store_credit'
            ? 'Refund credited to the customer wallet.'
            : 'Manual refund recorded as pending — verify it once the money has been sent.',
        'success',
      );
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-ink">Process refund</h4>
      {isWalletOrder && (
        <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
          Order was paid via wallet — refund via store credit.
        </p>
      )}
      {!isWalletOrder && ret.customerRefundPreference && (
        <p className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-800">
          Customer preference: <strong>{ret.customerRefundPreference === 'wallet' ? 'Store Wallet' : ret.customerRefundPreference === 'original' ? 'Original payment method' : ret.customerRefundPreference}</strong>
        </p>
      )}
      <div>
        <label className="label">Amount ({ret.currency ?? 'USD'}, max {formatWithCode(ret.refundableAmount, ret.currency ?? 'USD')})</label>
        <input type="number" min={0.01} step={0.01} max={ret.refundableAmount / 100} value={amountMajor} onChange={(e) => setAmountMajor(e.target.value)} className="input w-full" />
      </div>
      <div>
        <label className="label">Method</label>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className="input w-full">
          {!isWalletOrder && <option value="original">Original payment method</option>}
          <option value="store_credit">Store credit (wallet)</option>
          <option value="manual_bank">Manual bank transfer</option>
          <option value="manual_upi">Manual UPI</option>
        </select>
      </div>
      {(method === 'manual_bank' || method === 'manual_upi') && (
        <div>
          <label className="label">Reference / UTR number</label>
          <input type="text" value={reference} onChange={(e) => setReference(e.target.value)} className="input w-full" />
        </div>
      )}
      <div>
        <label className="label">Internal note</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input w-full" />
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
      <Button size="sm" onClick={submit} loading={busy}>Record refund</Button>
    </div>
  );
}

function ActionPanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const s = ret.status;

  if (s === 'requested') {
    return (
      <Card title="Actions">
        <ApprovePanel ret={ret} onDone={onDone} />
        <RejectPanel ret={ret} onDone={onDone} />
      </Card>
    );
  }
  if (s === 'approved') {
    return (
      <Card title="Actions">
        <PickupPanel ret={ret} onDone={onDone} />
        <ShippingPanel ret={ret} onDone={onDone} />
      </Card>
    );
  }
  if (s === 'shipping_arranged' || s === 'in_transit') {
    return <Card title="Actions"><ReceivePanel ret={ret} onDone={onDone} /></Card>;
  }
  if (s === 'received') {
    return <Card title="Next action" description="Inspect the returned items before issuing a refund."><InspectPanel ret={ret} onDone={onDone} /></Card>;
  }
  if (s === 'inspected') {
    return <Card title="Actions"><RefundPanel ret={ret} onDone={onDone} /></Card>;
  }
  // L-O5: the terminal states used to render nothing here, leaving the owner to
  // guess whether anything could still be done. Say so explicitly.
  const guidance: Record<string, string> = {
    rejected: 'This return was rejected, so the customer keeps the item and no refund is due. There is nothing left to do on this return.',
    withdrawn: 'The customer withdrew this return. There is nothing left to do on this return.',
    closed: 'This return is closed. There is nothing left to do on this return.',
    refunded: 'The refund for this return is complete — see the timeline and the refund card for the details. There is nothing left to do on this return.',
  };
  if (guidance[s]) {
    return (
      <Card title="Actions">
        <p className="text-[13px] text-ink-soft">{guidance[s]}</p>
        <p className="mt-2 text-[13px] text-ink-soft">You can still add an internal note below for the record.</p>
      </Card>
    );
  }
  return null;
}

function NotePanel({ ret, onDone }: { ret: AdminReturn; onDone: () => void }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!body.trim()) return;
    setBusy(true); setErr('');
    try {
      await addReturnNote(ret.id, { body });
      setBody('');
      onDone();
    } catch (e) { setErr(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const notes = ret.events.filter((e) => e.type === 'note' && e.actor === 'admin');

  return (
    <Card title="Internal notes">
      {notes.length > 0 && (
        <ul className="mb-3 space-y-2 text-sm">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg bg-sand-50 border border-sand-200 px-3 py-2">
              <p className="text-ink">{n.message}</p>
              <p className="mt-1 text-xs text-ink-muted">{formatDateTime(n.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} className="input w-full text-sm" placeholder="Add internal note…" />
        {err && <p className="text-xs text-red-700">{err}</p>}
        <Button size="sm" variant="outline" onClick={submit} loading={busy} disabled={!body.trim()}>Add note</Button>
      </div>
    </Card>
  );
}

export default function ReturnDetailPage() {
  const { id = '' } = useParams();
  const { data: ret, isLoading, error, refetch } = useQuery(`return:${id}`, () => fetchReturn(id));
  usePageMeta(ret?.reference ?? 'Return', [{ label: 'Sales' }, { label: 'Returns', to: '/returns' }]);
  // H10: resolve photo ids to real URLs. The media map holds the stored URL in both
  // modes (demo blob URLs and live Cloudinary URLs); mediaUrl(id) is the live-mode
  // fallback for media the list has not loaded yet. The old `/media/:id` relative
  // links pointed at a route that does not exist in the admin.
  const { map: mediaMap } = useMediaMap();

  const reload = () => {
    invalidate(`return:${id}`, 'returns:list:');
    refetch();
  };

  if (isLoading) return <Spinner />;
  if (error || !ret) return <ErrorState onRetry={refetch} />;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Link to="/returns" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Returns
        </Link>
      </div>

      <PageHeader
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-ink">{ret.reference}</span>
            <span>for</span>
            <Link to={`/orders/${ret.orderId}`} className="font-medium text-brand-700 hover:underline">{ret.orderNumber ?? 'order'}</Link>
            {ret.status === 'rejected' && ret.rejectionReason && <span className="text-red-700">— {ret.rejectionReason}</span>}
          </span>
        }
      />

      <ReturnProgress status={ret.status} />

      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        {/* Left: evidence + info */}
        <div className="space-y-5">
          <Card title="Return details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Order" value={<Link to={`/orders/${ret.orderId}`} className="font-medium text-brand-700 hover:underline">{ret.orderNumber ?? ret.orderId}</Link>} />
              <Field label="Reason" value={REASON_LABELS[ret.reason] ?? ret.reason} />
              <Field label="Requested qty" value={ret.requestedQty} />
              {ret.approvedQty != null && <Field label="Approved qty" value={ret.approvedQty} />}
              {ret.receivedQty != null && <Field label="Received qty" value={ret.receivedQty} />}
              {ret.acceptedQty != null && <Field label="Accepted qty" value={ret.acceptedQty} />}
              {ret.restockQty != null && <Field label="Restocked qty" value={ret.restockQty} />}
              <Field label="Return window" value={`${ret.returnWindowDays} days`} />
              <Field label="Refundable amount" value={formatWithCode(ret.refundableAmount, ret.currency ?? 'USD')} />
              {ret.shippingFee > 0 && <Field label="Return shipping fee" value={formatWithCode(ret.shippingFee, ret.currency ?? 'USD')} />}
            </div>
            {ret.customerNote && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-1">Customer note</p>
                <p className="text-sm text-ink rounded-lg bg-sand-50 border border-sand-200 px-3 py-2">{ret.customerNote}</p>
              </div>
            )}
            {ret.adminNote && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-1">Admin note (visible to customer)</p>
                <p className="text-sm text-ink rounded-lg bg-amber-50 border border-amber-200 px-3 py-2">{ret.adminNote}</p>
              </div>
            )}
            {ret.photos.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Customer photos</p>
                <div className="flex flex-wrap gap-2">
                  {ret.photos.map((photoId) => {
                    const url = mediaMap.get(photoId)?.url ?? mediaUrl(photoId);
                    return (
                      <a key={photoId} href={url} target="_blank" rel="noopener noreferrer" title="Open full photo" className="h-16 w-16 rounded-lg border border-sand-200 overflow-hidden block hover:border-brand-400">
                        <img src={url} alt="Return photo" className="h-full w-full object-cover" />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          {/* Shipping info */}
          {(ret.shippingMethod || ret.customerCarrier || ret.returnCarrier) && (
            <Card title="Shipping">
              <div className="grid gap-4 sm:grid-cols-2">
                {ret.shippingMethod && <Field label="Method" value={ret.shippingMethod === 'self_ship' ? 'Customer self-ships' : 'Store pickup'} />}
                {ret.customerCarrier && <Field label="Customer carrier" value={ret.customerCarrier} />}
                {ret.customerTracking && <Field label="Customer tracking" value={<span className="font-mono">{ret.customerTracking}</span>} />}
                {ret.returnCarrier && <Field label="Return carrier" value={ret.returnCarrier} />}
                {ret.returnTracking && <Field label="Return tracking" value={<span className="font-mono">{ret.returnTracking}</span>} />}
                {ret.pickupAddress && <Field label="Pickup address" value={ret.pickupAddress} />}
              </div>
            </Card>
          )}

          {/* Refund info */}
          {ret.refund && (
            <Card title="Refund">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Amount" value={formatWithCode(ret.refund.amount, ret.currency ?? 'USD')} />
                <Field label="Method" value={ret.refund.method} />
                <Field label="Status" value={ret.refund.status} />
                {ret.refund.reference && <Field label="Reference / UTR" value={<span className="font-mono">{ret.refund.reference}</span>} />}
                {ret.refund.recordedBy && <Field label="Recorded by" value={ret.refund.recordedBy} />}
                {ret.refund.completedAt && <Field label="Completed" value={formatDateTime(ret.refund.completedAt)} />}
                {ret.refund.failedAt && <Field label="Failed" value={formatDateTime(ret.refund.failedAt)} />}
                {ret.refund.note && <Field label="Notes" value={ret.refund.note} />}
              </div>
              {ret.refund.method.startsWith('manual_') && ret.refund.status === 'pending' && (
                <div className="mt-3 space-y-2">
                  <Notice tone="warning">
                    Recorded as pending — the order totals have not moved yet. Verify it once the money has actually arrived.
                  </Notice>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await verifyRefund(ret.id);
                        toast('Refund verified.', 'success');
                        await refetch();
                      } catch (e) {
                        toast(errorMessage(e), 'error');
                      }
                    }}
                  >
                    Mark as verified
                  </Button>
                </div>
              )}
              {ret.refund.method.startsWith('manual_') && ret.refund.status === 'completed' && (
                <Notice tone="info" className="mt-3">
                  Manually recorded and verified — the money was confirmed received before the order totals moved.
                </Notice>
              )}
              {ret.refund.status === 'processing' && (
                <Notice tone="info" className="mt-3">
                  The payment provider has accepted this refund; the order totals will update once it settles.
                </Notice>
              )}
            </Card>
          )}

          {/* Audit timeline */}
          <Card title="Timeline">
            {ret.events.length === 0 ? (
              <p className="text-sm text-ink-muted">No events.</p>
            ) : (
              <ol className="space-y-3">
                {ret.events.map((ev) => (
                  <li key={ev.id} className="flex gap-3 text-sm">
                    <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-sand-300" aria-hidden />
                    <div>
                      <p className="font-medium text-ink">{ev.type}</p>
                      {ev.message && <p className="text-ink-soft">{ev.message}</p>}
                      <p className="text-xs text-ink-muted">{ev.actor} · {formatDateTime(ev.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        {/* Right: action panel + notes */}
        <div className="space-y-5">
          <ActionPanel ret={ret} onDone={reload} />
          <NotePanel ret={ret} onDone={reload} />
        </div>
      </div>
    </div>
  );
}
