import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Banknote, Check, ChevronDown, ExternalLink, Mail, Package, PackageCheck, PackageOpen, PackageX, Pencil, Phone, Truck, Undo2 } from 'lucide-react';
import { AddNoteForm } from '@/components/orders/AddNoteForm';
import { CancelOrderDialog } from '@/components/orders/CancelOrderDialog';
import { CustomerKindBadge } from '@/components/orders/CustomerKindBadge';
import { ACTOR_LABEL, countryName, customerIdFor, customerPath, EVENT_LABEL, formatRate, itemCount, paymentMethodLabel, refreshSales } from '@/components/orders/orderDisplay';
import { RefundDialog } from '@/components/orders/RefundDialog';
import { TrackingDialog } from '@/components/orders/TrackingDialog';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Badge, EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { Card, DefinitionList, PageHeader } from '@/components/ui/Page';
import { Menu, type MenuItem } from '@/components/ui/Menu';
import { FulfilmentBadge, PaymentBadge } from '@/components/ui/StatusBadges';
import { usePageMeta } from '@/hooks/misc';
import { useQuery } from '@/hooks/useQuery';
import { ApiError, errorMessage } from '@/services/api';
import { orderService } from '@/services/salesServices';
import { API_MODE } from '@/api';
import { confirmAction, toast } from '@/store';
import type { Order } from '@/types';
import { formatDateTime } from '@/utils/dates';
import { cn, isHttpUrl, pluralize } from '@/utils/misc';
import { formatUsd, formatWithCode, toUsd } from '@/utils/money';
import { canMarkPaid, checkCancel, netPaid, nextFulfilment, refundableAmount, wasPaid } from '@/utils/orderRules';

// M-O12: in live mode a status change IS saved and the storefront reads it (on
// refresh); only customer notification is missing (email is not configured). In
// demo mode the change stays in this admin preview.
const NO_NOTIFY = API_MODE
  ? 'The customer is not emailed about this change (email is not configured). The storefront shows the updated status when the page is refreshed.'
  : 'Demo mode: the customer is not notified and the storefront is not updated — the change stays in this admin preview.';

type DialogKind = 'ship' | 'tracking' | 'cancel' | 'refund' | null;
type BusyKind = 'processing' | 'delivered' | 'paid' | 'verify' | 'restock' | null;

const FULFILMENT_STEPS = [
  { id: 'unfulfilled', label: 'Order received' },
  { id: 'processing', label: 'Processing' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
] as const;

function FulfilmentProgress({ status }: { status: Order['fulfilment']['status'] }) {
  if (status === 'cancelled') {
    return <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Order cancelled</div>;
  }
  const current = Math.max(0, FULFILMENT_STEPS.findIndex((step) => step.id === status));
  return (
    <section className="card mb-5 px-4 py-4 sm:px-5" aria-label="Fulfilment progress">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Fulfilment progress</h2>
          <p className="mt-0.5 text-xs text-ink-muted">Next: {current < FULFILMENT_STEPS.length - 1 ? FULFILMENT_STEPS[current + 1].label : 'Order complete'}</p>
        </div>
        <FulfilmentBadge status={status} />
      </div>
      <ol className="grid grid-cols-4" aria-label={`Current status: ${FULFILMENT_STEPS[current].label}`}>
        {FULFILMENT_STEPS.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={step.id} className="relative min-w-0 text-center">
              {index > 0 && <span className={cn('absolute left-0 right-1/2 top-3 h-0.5', index <= current ? 'bg-brand-600' : 'bg-sand-200')} aria-hidden />}
              {index < FULFILMENT_STEPS.length - 1 && <span className={cn('absolute left-1/2 right-0 top-3 h-0.5', index < current ? 'bg-brand-600' : 'bg-sand-200')} aria-hidden />}
              <span className={cn('relative mx-auto flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white', done || active ? 'border-brand-600 text-brand-700' : 'border-sand-300 text-ink-faint')}>
                {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <span className="text-[10px] font-semibold">{index + 1}</span>}
              </span>
              <span className={cn('mt-1.5 block truncate px-1 text-[11px] sm:text-xs', active ? 'font-semibold text-ink' : 'text-ink-muted')}>{step.label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function TotalsRow({ label, sub, value, strong, className }: { label: ReactNode; sub?: ReactNode; value: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 py-1.5', className)}>
      <dt className={cn('min-w-0', strong ? 'font-semibold text-ink' : 'text-ink-muted')}>
        {label}
        {sub && <span className="block text-xs font-normal text-ink-faint">{sub}</span>}
      </dt>
      <dd className={cn('num shrink-0 text-right', strong ? 'font-semibold text-ink' : 'font-medium text-ink')}>{value}</dd>
    </div>
  );
}

function ItemsCard({ order }: { order: Order }) {
  const money = (minor: number) => formatWithCode(minor, order.currency);
  const taxPct = `${Number(order.taxRate.toFixed(2))}%`;
  const paid = wasPaid(order.payment.status);
  return (
    <Card title={`Items (${itemCount(order)})`} description="Prices and product details are a snapshot from checkout — later catalogue changes don’t affect this order.">
      <ul className="-mt-2 divide-y divide-sand-200/70">
        {order.lines.map((line, index) => (
          // The same variant can appear twice with different personalisation, so the variant alone is not a unique key.
          <li key={line.id ?? `${line.variantId}-${line.sku}-${index}`} className="flex gap-3 py-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-sand-200 bg-sand-100">
              {line.imageUrl ? <img src={line.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" /> : <Package className="h-5 w-5 text-ink-faint" aria-hidden />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="break-words font-medium text-ink">{line.name.en}</p>
                {line.variantLabel && <p className="text-xs text-ink-soft">{line.variantLabel}</p>}
                <p className="break-all font-mono text-xs text-ink-muted">SKU {line.sku}</p>
                {(line.personalisation?.length ?? 0) > 0 && (
                  <dl className="mt-1.5 space-y-0.5 rounded-md border border-brand-200 bg-brand-50 px-2 py-1.5 text-xs" aria-label="Personalisation">
                    {line.personalisation!.map((p, i) => (
                      <div key={`${p.title}-${i}`} className="flex gap-1.5">
                        <dt className="shrink-0 font-semibold text-ink-soft">{p.title}:</dt>
                        <dd className="min-w-0 whitespace-pre-wrap break-words text-ink">{p.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {(line.cancelledQty ?? 0) > 0 && (
                  <p className="mt-1 inline-block rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-800">
                    Customer cancelled {line.cancelledQty} of {line.quantity}
                  </p>
                )}
                {(line.returnedQty ?? 0) > 0 && (
                  <p className="mt-1 ml-1 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                    Returned {line.returnedQty} of {line.quantity}
                  </p>
                )}
              </div>
              <div className="shrink-0 sm:text-right">
                <p className="num text-xs text-ink-muted">
                  {money(line.unitPrice)} × {line.quantity}
                </p>
                <p className="num font-medium text-ink">{money(line.lineTotal)}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <dl className="mt-2 border-t border-sand-200 pt-2 text-[13px]">
        <TotalsRow label="Subtotal" value={money(order.subtotal)} />
        {order.discount > 0 && (
          <TotalsRow
            label={
              <span className="inline-flex flex-wrap items-center gap-1.5">
                Discount {order.couponCode && <Badge tone="brand" className="font-mono">{order.couponCode}</Badge>}
              </span>
            }
            value={`−${money(order.discount)}`}
          />
        )}
        <TotalsRow label="Shipping" sub={`${order.shippingMethod.label} · ${order.shippingMethod.minDays}–${order.shippingMethod.maxDays} business days`} value={money(order.shipping)} />
        <TotalsRow
          label={`Tax (${taxPct}, ${order.taxInclusive ? 'included' : 'added'})`}
          sub={order.taxInclusive ? 'Included in the prices above — not added to the total.' : 'Added on top of the prices above.'}
          value={order.taxInclusive ? <span className="text-ink-muted">incl. {money(order.tax)}</span> : money(order.tax)}
        />
        <TotalsRow label="Total" value={money(order.total)} strong className="mt-1 border-t border-sand-200 pt-2.5 text-sm" />
        {order.refundedTotal > 0 && <TotalsRow label="Refunded" value={`−${money(order.refundedTotal)}`} />}
        <TotalsRow label="Net paid" sub={paid ? 'Total minus refunds.' : 'No payment has been captured.'} value={money(netPaid(order))} strong />
      </dl>
    </Card>
  );
}

function TimelineCard({ order }: { order: Order }) {
  const events = [...order.events].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <Card title="Timeline" description="Oldest first.">
      <ol className="ml-1.5 space-y-4 border-l border-sand-300 pl-5">
        {events.map((ev) => (
          <li key={ev.id} className="relative">
            <span
              className={cn(
                'absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white ring-1',
                ev.type === 'cancelled' || ev.type === 'refund' ? 'bg-red-600 ring-red-200' : ev.actor === 'admin' ? 'bg-brand-600 ring-brand-200' : 'bg-sand-400 ring-sand-300',
              )}
              aria-hidden
            />
            <p className="text-[13px] text-ink">
              <span className="font-semibold">{EVENT_LABEL[ev.type]}</span> — {ev.message}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {ACTOR_LABEL[ev.actor]} · <time dateTime={ev.at}>{formatDateTime(ev.at)}</time>
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function NotesCard({ order }: { order: Order }) {
  const notes = [...order.notes].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <Card title="Internal notes" description="Internal — never shown to the customer. Oldest first.">
      {notes.length ? (
        <ul className="mb-4 space-y-2.5">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border border-sand-200 bg-ivory-50 px-3.5 py-2.5">
              <p className="whitespace-pre-wrap break-words text-[13px] text-ink">{n.body}</p>
              <p className="mt-1 text-xs text-ink-muted">
                {n.author} · <time dateTime={n.at}>{formatDateTime(n.at)}</time>
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-4 text-[13px] text-ink-muted">No notes yet.</p>
      )}
      <AddNoteForm orderId={order.id} />
    </Card>
  );
}

function CustomerCard({ order }: { order: Order }) {
  const c = order.customer;
  return (
    <Card
      title="Customer"
      actions={
        <Link to={customerPath(customerIdFor(c))} className="link text-[13px]">
          View customer
        </Link>
      }
    >
      <div className="space-y-1.5 text-[13px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink">{c.name}</span>
          <CustomerKindBadge kind={c.kind} />
        </div>
        <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 break-all text-ink-soft hover:text-ink hover:underline">
          <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {c.email}
        </a>
        {c.phone && (
          <p className="flex items-center gap-1.5 text-ink-soft">
            <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {c.phone}
          </p>
        )}
        {c.kind === 'guest' && <p className="pt-1 text-xs text-ink-muted">Guest checkout — not linked to any account, even if an account uses the same email.</p>}
      </div>
    </Card>
  );
}

function AddressCard({ order }: { order: Order }) {
  const a = order.shippingAddress;
  const cityLine = [a.city, a.region, a.postalCode].filter(Boolean).join(', ');
  return (
    <Card title="Shipping address">
      <address className="text-[13px] not-italic leading-relaxed text-ink-soft">
        <span className="font-medium text-ink">{a.fullName}</span>
        <br />
        {a.line1}
        {a.line2 && (
          <>
            <br />
            {a.line2}
          </>
        )}
        {cityLine && (
          <>
            <br />
            {cityLine}
          </>
        )}
        <br />
        {countryName(a.country)} <span className="text-ink-faint">({a.country})</span>
        {a.phone && (
          <>
            <br />
            <span className="text-ink-muted">{a.phone}</span>
          </>
        )}
      </address>
      <p className="mt-3 border-t border-sand-200 pt-3 text-xs text-ink-muted">
        {order.shippingMethod.label} · {order.shippingMethod.minDays}–{order.shippingMethod.maxDays} business days
      </p>
    </Card>
  );
}

function PaymentCard({ order }: { order: Order }) {
  const money = (n: number) => formatWithCode(n, order.currency);
  return (
    <Card title="Payment">
      <DefinitionList
        items={[
          ['Status', <PaymentBadge status={order.payment.status} />],
          ['Method', paymentMethodLabel(order.payment.method)],
          ['Reference', <span className="break-all font-mono text-xs">{order.payment.reference || '—'}</span>],
          ['Order total', <span className="num">{money(order.total)}</span>],
          ...(order.refundedTotal > 0 ? [['Refunded', <span className="num">{money(order.refundedTotal)}</span>] as [string, ReactNode]] : []),
        ]}
      />
    </Card>
  );
}

const REFUND_STATUS_TONE: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = {
  pending: 'warning',
  processing: 'info',
  completed: 'success',
  failed: 'danger',
};
const REFUND_STATUS_LABEL: Record<string, string> = {
  pending: 'Pending verification',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
};
const REFUND_METHOD_LABEL: Record<string, string> = {
  original: 'Original payment',
  manual_bank: 'Manual bank transfer',
  manual_upi: 'Manual UPI',
  store_credit: 'Store credit (wallet)',
};

/** Every refund on the order with its real state — gateway id, method, status — plus verification for pending manual refunds. */
function RefundsCard({ order, onVerify, busy }: { order: Order; onVerify: (refundId: string) => void; busy: boolean }) {
  const money = (n: number) => formatWithCode(n, order.currency);
  const refunds = order.refunds ?? [];
  if (!refunds.length) return null;
  return (
    <Card title="Refunds">
      <ul className="space-y-3">
        {refunds.map((r) => (
          <li key={r.id} className="rounded-lg border border-sand-200 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="num font-medium text-ink">{money(r.amount)}</span>
              <Badge tone={REFUND_STATUS_TONE[r.status] ?? 'neutral'}>{REFUND_STATUS_LABEL[r.status] ?? r.status}</Badge>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {REFUND_METHOD_LABEL[r.method] ?? r.method} · {r.reason}
            </p>
            {r.reference && <p className="mt-0.5 break-all font-mono text-xs text-ink-muted">Ref {r.reference}</p>}
            {r.completedAt && <p className="mt-0.5 text-xs text-ink-muted">Completed {formatDateTime(r.completedAt)}</p>}
            {r.status === 'processing' && <p className="mt-1 text-xs text-ink-muted">The provider has accepted this refund; the order totals will update once it settles.</p>}
            {r.status === 'failed' && r.note && <p className="mt-1 text-xs text-red-700">{r.note}</p>}
            {r.status === 'pending' && (r.method === 'manual_bank' || r.method === 'manual_upi') && (
              <Button size="xs" variant="outline" className="mt-2" disabled={busy} onClick={() => onVerify(r.id)}>
                Mark as verified
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function FulfilmentCard({ order, onEditTracking }: { order: Order; onEditTracking: () => void }) {
  const f = order.fulfilment;
  const shipped = f.status === 'shipped' || f.status === 'delivered';
  const url = f.trackingUrl && isHttpUrl(f.trackingUrl) ? f.trackingUrl : null;
  return (
    <Card
      title="Fulfilment"
      actions={
        shipped ? (
          <Button size="xs" variant="outline" icon={<Pencil className="h-3.5 w-3.5" aria-hidden />} onClick={onEditTracking}>
            Edit tracking
          </Button>
        ) : undefined
      }
    >
      <DefinitionList
        items={[
          ['Status', <FulfilmentBadge status={f.status} />],
          ...(f.carrier || f.trackingNumber
            ? ([
                ['Carrier', f.carrier ?? '—'],
                ['Tracking number', <span className="break-all font-mono text-xs">{f.trackingNumber ?? '—'}</span>],
                [
                  'Tracking link',
                  url ? (
                    <a href={url} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">
                      Track parcel <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  ) : (
                    <span className="text-ink-faint">None</span>
                  ),
                ],
              ] as Array<[string, ReactNode]>)
            : []),
          ...(f.status === 'cancelled' ? ([['Returned to stock', f.restocked ? 'Yes' : 'No']] as Array<[string, ReactNode]>) : []),
        ]}
      />
      {!shipped && f.status !== 'cancelled' && <p className="mt-2 text-xs text-ink-muted">Tracking is added when you mark the order as shipped.</p>}
    </Card>
  );
}

function CurrencyCard({ order }: { order: Order }) {
  const r = order.rateSnapshot;
  const captured = formatDateTime(r.capturedAt);
  return (
    <Card title="Currency snapshot">
      <div className="space-y-2 text-[13px] text-ink-soft">
        {order.currency === 'USD' ? (
          <p>Charged in USD, the base currency — no conversion was applied (captured {captured} at checkout).</p>
        ) : (
          <p>
            <span className="num font-medium text-ink">
              1 USD = {formatRate(r.rate)} {r.currency}
            </span>
            , captured {captured} at checkout.
          </p>
        )}
        <p>Changing current currency settings does not affect this order.</p>
        {order.currency !== 'USD' && (
          <p className="text-xs text-ink-muted">
            Total ≈ <span className="num">USD {formatUsd(toUsd(order.total, r.rate))}</span> at the checkout rate (used for reports and sorting).
          </p>
        )}
      </div>
    </Card>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <Skeleton className="h-12 w-80 max-w-full" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Skeleton className="h-96" />
        <div className="space-y-5">
          <Skeleton className="h-32" />
          <Skeleton className="h-40" />
          <Skeleton className="h-32" />
        </div>
      </div>
    </div>
  );
}

export default function OrderDetailPage() {
  const { id = '' } = useParams();
  const { data: order, isLoading, error, refetch } = useQuery(id ? `order:${id}` : null, () => orderService.get(id));
  const notFound = error instanceof ApiError && error.code === 'not_found';
  usePageMeta(order ? `Order ${order.number}` : notFound ? 'Order not found' : 'Order', [{ label: 'Sales' }, { label: 'Orders', to: '/orders' }]);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [busy, setBusy] = useState<BusyKind>(null);

  if (notFound || !id) {
    return (
      <div className="card">
        <EmptyState
          icon={<PackageX className="h-6 w-6" aria-hidden />}
          title="Order not found"
          body={API_MODE ? 'This order doesn’t exist.' : 'This order doesn’t exist, or the demo data was reset.'}
          action={
            <ButtonLink to="/orders" size="sm" icon={<ArrowLeft className="h-4 w-4" aria-hidden />}>
              Back to orders
            </ButtonLink>
          }
        />
      </div>
    );
  }
  if (error && !order) {
    return (
      <div className="card">
        <ErrorState error={error} onRetry={refetch} title="Couldn’t load this order" />
      </div>
    );
  }
  if (isLoading || !order) return <LoadingSkeleton />;

  const next = nextFulfilment(order)[0];
  const refundable = refundableAmount(order);
  const cancelBlock = checkCancel(order);
  const pay = order.payment.status;
  const ful = order.fulfilment.status;
  const open = ful === 'unfulfilled' || ful === 'processing';

  const advance = async (to: 'processing' | 'delivered') => {
    const ok = await confirmAction({
      title: to === 'processing' ? `Mark ${order.number} as processing?` : `Mark ${order.number} as delivered?`,
      body: (
        <>
          <p>{to === 'processing' ? 'Use this when you start preparing the items.' : 'Use this once the carrier confirms delivery.'}</p>
          <p className="mt-2">{NO_NOTIFY}</p>
        </>
      ),
      confirmLabel: to === 'processing' ? 'Mark as processing' : 'Mark as delivered',
    });
    if (!ok) return;
    setBusy(to);
    try {
      await orderService.advance(order.id, to);
      refreshSales();
      toast(`Order ${order.number} marked as ${to}.`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const restockNow = async () => {
    // L-I6: an order cancelled without restock can now be restocked afterwards.
    const ok = await confirmAction({
      title: `Return the items of ${order.number} to stock?`,
      body: 'Each item’s quantity is added back to its variant and logged as a stock adjustment. This can only be done once.',
      confirmLabel: 'Restock now',
    });
    if (!ok) return;
    setBusy('restock');
    try {
      await orderService.restock(order.id);
      refreshSales();
      toast(`Items from order ${order.number} returned to stock.`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const markPaid = async () => {
    const ok = await confirmAction({
      title: `Mark ${order.number} as paid?`,
      body: (
        <>
          <p>Records the payment as received so the order can be fulfilled.</p>
          <p className="mt-2">{NO_NOTIFY}</p>
        </>
      ),
      confirmLabel: 'Mark as paid',
    });
    if (!ok) return;
    setBusy('paid');
    try {
      await orderService.markPaid(order.id);
      refreshSales();
      toast(`Order ${order.number} marked as paid.`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  /** Verify a pending manual refund: only now do the order totals move. */
  const verifyRefund = async (refundId: string) => {
    const ok = await confirmAction({
      title: 'Mark this refund as verified?',
      body: <p>Only verify once the money has actually arrived. This moves the order totals and cannot be undone.</p>,
      confirmLabel: 'Mark as verified',
    });
    if (!ok) return;
    setBusy('verify');
    try {
      await orderService.verifyRefund(order.id, refundId);
      refreshSales();
      toast('Refund verified.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const actions: ReactNode[] = [];
  const secondaryActions: MenuItem[] = [];
  if (next === 'processing')
    actions.push(
      <Button key="next" icon={<PackageOpen className="h-4 w-4" aria-hidden />} loading={busy === 'processing'} disabled={!!busy} onClick={() => void advance('processing')}>
        Start processing
      </Button>,
    );
  if (next === 'shipped')
    actions.push(
      <Button key="next" icon={<Truck className="h-4 w-4" aria-hidden />} disabled={!!busy} onClick={() => setDialog('ship')}>
        Mark as shipped…
      </Button>,
    );
  if (next === 'delivered')
    actions.push(
      <Button key="next" icon={<PackageCheck className="h-4 w-4" aria-hidden />} loading={busy === 'delivered'} disabled={!!busy} onClick={() => void advance('delivered')}>
        Mark as delivered
      </Button>,
    );
  if (canMarkPaid(order))
    actions.push(
      <Button key="paid" variant="outline" icon={<Banknote className="h-4 w-4" aria-hidden />} loading={busy === 'paid'} disabled={!!busy} onClick={() => void markPaid()}>
        Mark as paid
      </Button>,
    );
  if (refundable > 0)
    secondaryActions.push({ label: 'Issue refund', icon: <Undo2 className="h-4 w-4" aria-hidden />, disabled: !!busy, onSelect: () => setDialog('refund') });
  if (cancelBlock === null)
    secondaryActions.push({ label: 'Cancel order', icon: <Ban className="h-4 w-4" aria-hidden />, danger: true, disabled: !!busy, onSelect: () => setDialog('cancel') });
  if (secondaryActions.length)
    actions.push(
      <Menu
        key="more"
        label="More order actions"
        items={secondaryActions}
        trigger={<span className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-sand-300 bg-white px-4 text-sm font-medium text-ink">More actions <ChevronDown className="h-4 w-4" aria-hidden /></span>}
      />,
    );

  return (
    <>
      <PageHeader
        description={
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-[15px] font-semibold text-ink">{order.number}</span>
              <span>
                Placed <time dateTime={order.createdAt}>{formatDateTime(order.createdAt)}</time> · {pluralize(itemCount(order), 'item')} ·{' '}
                {order.dispatchBy && <>Dispatch by <time dateTime={order.dispatchBy}>{formatDateTime(order.dispatchBy)}</time> · </>}
                <span className="num font-medium text-ink">{formatWithCode(order.total, order.currency)}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="sr-only">Payment status:</span>
              <PaymentBadge status={pay} />
              <span className="sr-only">Fulfilment status:</span>
              <FulfilmentBadge status={ful} />
            </div>
          </div>
        }
        actions={actions.length ? actions : undefined}
      />

      <FulfilmentProgress status={ful} />

      <div className="mb-5 space-y-2">
        {open && pay === 'unpaid' && (
          <Notice tone="warning" title="Fulfilment is available once payment is received.">
            This order is awaiting payment. If payment was confirmed outside the system, use "Mark as paid".
          </Notice>
        )}
        {open && pay === 'failed' && (
          <Notice tone="warning" title="Payment failed — fulfilment is blocked.">
            Fulfilment is available once payment is received. The customer needs to place a new order; you can cancel this one to close it.
          </Notice>
        )}
        {open && pay === 'refunded' && (
          <Notice tone="warning" title="Fully refunded — fulfilment is blocked.">
            Nothing is left to ship against. Cancel the order to close it out.
          </Notice>
        )}
        {ful === 'cancelled' && (
          <Notice
            tone="info"
            title="This order is cancelled."
            action={
              !order.fulfilment.restocked ? (
                <Button size="xs" variant="outline" disabled={!!busy} onClick={() => void restockNow()}>
                  Restock now
                </Button>
              ) : undefined
            }
          >
            {order.fulfilment.restocked ? 'Items were returned to stock.' : 'Items were not returned to stock — this order was cancelled without restock.'}
            {refundable > 0 && ' Part of the payment has not been refunded yet.'}
          </Notice>
        )}
        {(ful === 'shipped' || ful === 'delivered') && cancelBlock && <p className="text-xs text-ink-muted">{cancelBlock}</p>}
        <Notice tone="info" title="Customer notifications are off">
          Status changes are saved, but customers are not emailed or texted yet. The storefront reflects changes after refresh.
        </Notice>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <ItemsCard order={order} />
        </div>
        <div className="min-w-0 space-y-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <CustomerCard order={order} />
          <AddressCard order={order} />
          <PaymentCard order={order} />
          <RefundsCard order={order} onVerify={(refundId) => void verifyRefund(refundId)} busy={busy === 'verify'} />
          <FulfilmentCard order={order} onEditTracking={() => setDialog('tracking')} />
          <CurrencyCard order={order} />
        </div>
        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2 lg:self-start">
          <TimelineCard order={order} />
          <NotesCard order={order} />
        </div>
      </div>

      <TrackingDialog open={dialog === 'ship' || dialog === 'tracking'} mode={dialog === 'ship' ? 'ship' : 'edit'} order={order} onClose={() => setDialog(null)} />
      <CancelOrderDialog open={dialog === 'cancel'} order={order} onClose={() => setDialog(null)} />
      <RefundDialog open={dialog === 'refund'} order={order} onClose={() => setDialog(null)} />
    </>
  );
}
