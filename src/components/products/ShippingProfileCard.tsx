import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { shippingProfilesApi } from '@/api';
import { Button } from '@/components/ui/Button';
import { Notice, Spinner } from '@/components/ui/Feedback';
import { Card } from '@/components/ui/Page';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/misc';
import { errorMessage } from '@/services/api';
import { settingsService } from '@/services/settingsService';
import { toast } from '@/store';
import type { ShippingMethodRate, ShippingZone } from '@/types';
import { formatUsd, toMajor, toMinor } from '@/utils/money';

/** Catch-all zone code: every country not listed in another zone ("Everyone else"). */
const EVERYONE = '*';
const zoneKey = (countries: string[]) => [...countries].sort().join(',');
const zoneLabel = (z: { name: string; countries: string[] }) => (z.countries.includes(EVERYONE) ? 'Everyone else' : z.name);
const rateLine = (m?: ShippingMethodRate) => (!m?.enabled ? 'off' : `${m.rate === 0 ? 'Free' : formatUsd(m.rate)} · ${m.minDays}–${m.maxDays} days`);

type Row = { key: string; zone: ShippingZone; selected: boolean; rate: string; minDays: string; maxDays: string };

/**
 * Pricing & Delivery card. Two simple choices instead of "delivery profiles":
 *  - Same as the store: the product uses Settings → Shipping (shippingProfileId = null).
 *  - Different for this product: the store's zones are listed; tick the ones this product ships to and
 *    change their price/days. "Everyone else" covers every country not ticked separately. Saved as a
 *    hidden per-product profile ("Product: <slug>") that the product points at.
 */
export function ShippingProfileCard({ value, onChange, productName }: { value: string | null; onChange: (id: string | null) => void; productName?: string }) {
  const { data: settings } = useSettings();
  const { data: profiles, isLoading } = useQuery('shipping-profiles', () => shippingProfilesApi.fetchShippingProfiles());
  const defaultProfile = profiles?.find((p) => p.isDefault);
  const custom = !!value && value !== defaultProfile?.id;
  const storeZones = useMemo(() => settings?.shipping.zones ?? [], [settings]);
  const ownZones = useMemo(() => (custom ? settings?.shipping.profiles?.find((p) => p.id === value)?.zones ?? [] : []), [custom, settings, value]);

  const buildRows = (): Row[] =>
    storeZones.map((z) => {
      const own = ownZones.find((o) => zoneKey(o.countries) === zoneKey(z.countries));
      const m = (own ?? z).standard;
      return { key: zoneKey(z.countries), zone: own ?? z, selected: custom ? !!own : z.countries.includes(EVERYONE) || !storeZones.some((x) => x.countries.includes(EVERYONE)), rate: String(toMajor(m.rate)), minDays: String(m.minDays), maxDays: String(m.maxDays) };
    });

  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setRows(buildRows());
  }, [custom, storeZones, ownZones]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (key: string, p: Partial<Row>) => setRows((cur) => cur.map((r) => (r.key === key ? { ...r, ...p } : r)));
  // Either "Everyone" (one rate for all buyers) OR a hand-picked set of zones — never both.
  const toggle = (key: string, on: boolean) =>
    setRows((cur) => {
      const target = cur.find((r) => r.key === key);
      const isEveryone = !!target?.zone.countries.includes(EVERYONE);
      return cur.map((r) => {
        if (r.key === key) return { ...r, selected: on };
        if (on && isEveryone) return { ...r, selected: false };
        if (on && !isEveryone && r.zone.countries.includes(EVERYONE)) return { ...r, selected: false };
        return r;
      });
    });
  const hasEveryone = rows.some((r) => r.selected && r.zone.countries.includes(EVERYONE));

  const saveCustom = async () => {
    if (!settings) return;
    const chosen = rows.filter((r) => r.selected);
    if (!chosen.length) {
      toast('Tick at least one zone this product ships to.', 'error');
      return;
    }
    for (const r of chosen) {
      const rate = Number(r.rate);
      const min = Number(r.minDays);
      const max = Number(r.maxDays);
      if (!Number.isFinite(rate) || rate < 0 || !Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < min || max > 90) {
        toast(`${zoneLabel(r.zone)}: enter a price (0 or more) and delivery days (from ≤ to, up to 90).`, 'error');
        return;
      }
    }
    setSaving(true);
    try {
      let profileId = custom ? value! : null;
      if (!profileId) {
        const created = await shippingProfilesApi.createShippingProfile({ name: `Product: ${(productName || 'item').slice(0, 50)}`, isDefault: false });
        profileId = created.id;
      }
      const zones = chosen.map((r) => ({
        ...(custom && ownZones.some((o) => o.id === r.zone.id) ? { id: r.zone.id } : {}),
        name: zoneLabel(r.zone),
        countries: r.zone.countries,
        standard: { enabled: true, rate: toMinor(Number(r.rate)), minDays: Number(r.minDays), maxDays: Number(r.maxDays) },
        express: r.zone.express,
      })) as ShippingZone[];
      await settingsService.updateShipping({
        zones,
        unsupportedMessage: settings.shipping.unsupportedMessage,
        freeShippingThreshold: settings.shipping.freeShippingThreshold,
        profileId,
      });
      invalidate('settings', 'shipping-profiles');
      onChange(profileId);
      toast('Shipping for this product saved. Save the product to keep it.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Shipping" description="How much buyers pay for delivery of this product.">
      {(isLoading && !profiles) || !settings ? (
        <Spinner />
      ) : (
        <div className="space-y-3" aria-label="Shipping for this product">
          <p className="text-xs text-ink-muted">
            Tick <strong>Everyone else</strong> for one rate for all buyers, or tick the zones this product ships to and set their price. Zones come from <Link to="/settings/shipping" className="link">Settings → Shipping</Link>.
            {!custom && ' Until you click “Save shipping”, the store rates apply.'}
          </p>
          {(
            <div className="space-y-2">
              <ul className="divide-y divide-sand-200 rounded-lg border border-sand-200">
                {rows.map((r) => (
                  <li key={r.key} className="px-3 py-2.5">
                    <label className="flex items-start gap-2">
                      <input type="checkbox" checked={r.selected} onChange={(e) => toggle(r.key, e.target.checked)} className="mt-1" />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-ink">{zoneLabel(r.zone)}</span>
                        <span className="block text-xs text-ink-muted">
                          {r.zone.countries.includes(EVERYONE) ? 'All buyers, one rate (unticks the zones below)' : r.zone.countries.join(', ')} · store: {rateLine(storeZones.find((z) => zoneKey(z.countries) === r.key)?.standard)}
                        </span>
                      </span>
                    </label>
                    {r.selected && (
                      <div className="mt-2 grid grid-cols-3 gap-2 pl-6">
                        <input aria-label={`Price for ${zoneLabel(r.zone)} (USD)`} className="input py-1.5" type="number" min={0} step={0.01} value={r.rate} onChange={(e) => patch(r.key, { rate: e.target.value })} placeholder="USD" />
                        <input aria-label="Delivery from (days)" className="input py-1.5" type="number" min={0} max={90} value={r.minDays} onChange={(e) => patch(r.key, { minDays: e.target.value })} placeholder="from days" />
                        <input aria-label="Delivery up to (days)" className="input py-1.5" type="number" min={0} max={90} value={r.maxDays} onChange={(e) => patch(r.key, { maxDays: e.target.value })} placeholder="to days" />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-ink-muted">Price in USD (0 = free) · delivery from–to days. {hasEveryone ? 'One rate for every buyer.' : 'Only the ticked zones can buy this product.'}</p>
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={() => void saveCustom()} loading={saving}>Save shipping</Button>
                {!custom && <span className="text-xs text-ink-muted">Then save the product.</span>}
              </div>
            </div>
          )}
          {!storeZones.length && <Notice tone="warning">Set up store shipping first (Settings → Shipping).</Notice>}
        </div>
      )}
    </Card>
  );
}
