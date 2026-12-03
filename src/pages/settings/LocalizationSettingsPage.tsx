import { useEffect, useState } from 'react';
import { Globe2, Plus, Trash2 } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Form';
import { Spinner } from '@/components/ui/Feedback';
import { SettingsActionBar } from '@/components/settings/SettingsKit';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { settingsApi } from '@/api';
import type { LocaleItem } from '@/api/settings';
import { LOCALE_DIRECTORY } from '@/data/localeDirectory';
import { toast } from '@/store';
import { usePageMeta } from '@/hooks/misc';
import { errorMessage } from '@/services/api';
import { invalidate } from '@/hooks/useQuery';

/** Locales that cannot be deleted (base currency region). */
const PROTECTED_REGIONS = new Set(['US']);

/** Well-known region → language + currency defaults. Selecting a region auto-fills these. */
const REGION_DEFAULTS: Record<string, { langCode: string; langName: string; currency: string }> = {
  IN: { langCode: 'en-IN', langName: 'English (IN)', currency: 'INR' },
  US: { langCode: 'en-US', langName: 'English (US)', currency: 'USD' },
  GB: { langCode: 'en-GB', langName: 'English (UK)', currency: 'GBP' },
  AU: { langCode: 'en-AU', langName: 'English (AU)', currency: 'AUD' },
  CA: { langCode: 'en-CA', langName: 'English (CA)', currency: 'CAD' },
  DE: { langCode: 'de',    langName: 'Deutsch',       currency: 'EUR' },
  FR: { langCode: 'fr',    langName: 'Français',      currency: 'EUR' },
  IT: { langCode: 'it',    langName: 'Italiano',      currency: 'EUR' },
  ES: { langCode: 'es',    langName: 'Español',       currency: 'EUR' },
  NL: { langCode: 'nl',    langName: 'Nederlands',    currency: 'EUR' },
  PT: { langCode: 'pt',    langName: 'Português',     currency: 'EUR' },
  BE: { langCode: 'fr',    langName: 'Français',      currency: 'EUR' },
  AT: { langCode: 'de',    langName: 'Deutsch',       currency: 'EUR' },
  CH: { langCode: 'de',    langName: 'Deutsch',       currency: 'CHF' },
  JP: { langCode: 'ja',    langName: '日本語',         currency: 'JPY' },
  CN: { langCode: 'zh',    langName: '中文',           currency: 'CNY' },
  SG: { langCode: 'en-SG', langName: 'English (SG)',  currency: 'SGD' },
  AE: { langCode: 'ar',    langName: 'العربية',        currency: 'AED' },
  SA: { langCode: 'ar',    langName: 'العربية',        currency: 'SAR' },
  BR: { langCode: 'pt-BR', langName: 'Português (BR)', currency: 'BRL' },
  MX: { langCode: 'es-MX', langName: 'Español (MX)',  currency: 'MXN' },
  ZA: { langCode: 'en-ZA', langName: 'English (ZA)',  currency: 'ZAR' },
  NZ: { langCode: 'en-NZ', langName: 'English (NZ)',  currency: 'NZD' },
  KR: { langCode: 'ko',    langName: '한국어',          currency: 'KRW' },
  RU: { langCode: 'ru',    langName: 'Русский',        currency: 'RUB' },
  PL: { langCode: 'pl',    langName: 'Polski',         currency: 'PLN' },
  SE: { langCode: 'sv',    langName: 'Svenska',        currency: 'SEK' },
  NO: { langCode: 'nb',    langName: 'Norsk',          currency: 'NOK' },
  DK: { langCode: 'da',    langName: 'Dansk',          currency: 'DKK' },
  TH: { langCode: 'th',    langName: 'ภาษาไทย',        currency: 'THB' },
  ID: { langCode: 'id',    langName: 'Bahasa Indonesia', currency: 'IDR' },
  MY: { langCode: 'ms',    langName: 'Bahasa Melayu',  currency: 'MYR' },
  PH: { langCode: 'en-PH', langName: 'English (PH)',  currency: 'PHP' },
  PK: { langCode: 'ur',    langName: 'اردو',           currency: 'PKR' },
  BD: { langCode: 'bn',    langName: 'বাংলা',          currency: 'BDT' },
  HK: { langCode: 'zh-HK', langName: '繁體中文',        currency: 'HKD' },
  TW: { langCode: 'zh-TW', langName: '繁體中文 (TW)',   currency: 'TWD' },
  EG: { langCode: 'ar',    langName: 'العربية',        currency: 'EGP' },
  NG: { langCode: 'en-NG', langName: 'English (NG)',  currency: 'NGN' },
  KE: { langCode: 'en-KE', langName: 'English (KE)',  currency: 'KES' },
  GH: { langCode: 'en-GH', langName: 'English (GH)',  currency: 'GHS' },
  IL: { langCode: 'he',    langName: 'עברית',          currency: 'ILS' },
  TR: { langCode: 'tr',    langName: 'Türkçe',         currency: 'TRY' },
};

const SORTED_COUNTRIES = [...LOCALE_DIRECTORY].sort((a, b) => a.name.localeCompare(b.name));

const EMPTY: Omit<LocaleItem, 'position'> = {
  regionCode: '', regionName: '', langCode: '', langName: '', currency: '', enabled: true,
};

export default function LocalizationSettingsPage() {
  usePageMeta('Localization');
  const [items, setItems] = useState<LocaleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [newItem, setNewItem] = useState({ ...EMPTY });
  const [deleting, setDeleting] = useState<LocaleItem | null>(null);

  useEffect(() => {
    settingsApi.fetchLocales()
      .then((data) => { setItems(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const toggle = (regionCode: string) => {
    setItems((prev) => prev.map((r) => r.regionCode === regionCode ? { ...r, enabled: !r.enabled } : r));
    setDirty(true);
  };

  const remove = async () => {
    if (!deleting) return;
    const updated = items
      .filter((item) => item.regionCode !== deleting.regionCode)
      .map((item, position) => ({ ...item, position }));
    try {
      const result = await settingsApi.saveLocales(updated);
      setItems(result);
      setDirty(false);
      setDeleting(null);
      invalidate('settings');
      toast(`${deleting.regionName} locale deleted.`, 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  };

  const onRegionSelect = (code: string) => {
    const country = LOCALE_DIRECTORY.find((c) => c.code === code);
    const defaults = REGION_DEFAULTS[code];
    setNewItem({
      regionCode: code,
      regionName: country?.name ?? code,
      langCode: defaults?.langCode ?? `en-${code}`,
      langName: defaults?.langName ?? `English (${code})`,
      currency: defaults?.currency ?? country?.currency ?? '',
      enabled: true,
    });
  };

  const add = () => {
    const rc = newItem.regionCode.trim().toUpperCase();
    const lc = newItem.langCode.trim();
    const cur = newItem.currency.trim().toUpperCase();
    if (!rc || !newItem.regionName.trim() || !lc || !newItem.langName.trim() || !cur) {
      toast('Select a region and fill Language + Currency.', 'error');
      return;
    }
    if (items.some((r) => r.regionCode === rc)) {
      toast(`Region "${rc}" already added.`, 'error');
      return;
    }
    setItems((prev) => [
      ...prev,
      { regionCode: rc, regionName: newItem.regionName.trim(), langCode: lc, langName: newItem.langName.trim(), currency: cur, enabled: true, position: prev.length },
    ]);
    setNewItem({ ...EMPTY });
    setDirty(true);
  };

  const reset = () => {
    settingsApi.fetchLocales()
      .then((data) => { setItems(data); setDirty(false); })
      .catch(() => {});
  };

  const save = async () => {
    setSaving(true);
    try {
      const updated = items.map((r, i) => ({ ...r, position: i }));
      await settingsApi.saveLocales(updated);
      setDirty(false);
      invalidate('settings');
      toast('Localization saved. Languages + Regions updated.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <PageHeader
        description="Each row is one locale — a region with its language and currency. Saving here updates both Regions and Languages automatically. Languages appear in Translations; Regions appear in storefront Preferences."
      />

      <Card title={<span className="flex items-center gap-2"><Globe2 className="h-5 w-5" /> Locales</span>}>
        <div className="flex flex-col">
        <div className="overflow-hidden rounded-lg border border-sand-200">
        {/* Header row */}
        <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1.1fr)_90px_150px_32px] gap-5 bg-sand-50 px-4 py-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted sm:grid">
          <span>Region</span>
          <span>Language</span>
          <span>Currency</span>
          <span>Enabled</span>
          <span />
        </div>

        <div>
          {items.length === 0 && (
            <p className="py-6 text-center text-sm text-ink-muted">No locales yet. Add one below.</p>
          )}
          {items.map((item) => (
            <div
              key={item.regionCode}
              className="grid grid-cols-1 gap-1.5 border-t border-sand-200 px-4 py-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.1fr)_90px_150px_32px] sm:items-center sm:gap-5"
            >
              <div>
                <p className="text-sm font-medium leading-5 text-ink">{item.regionName}</p>
                <p className="text-xs leading-4 text-ink-muted">{item.regionCode}</p>
              </div>
              <div>
                <p className="text-sm leading-5 text-ink">{item.langName}</p>
                <p className="text-xs leading-4 text-ink-muted">{item.langCode}</p>
              </div>
              <p className="text-sm font-medium text-ink">{item.currency}</p>
              <div className="flex items-center gap-4">
                <Switch
                  checked={item.enabled}
                  onChange={() => toggle(item.regionCode)}
                  label={item.enabled ? 'On' : 'Off'}
                />
              </div>
              {PROTECTED_REGIONS.has(item.regionCode) ? (
                <div className="flex h-9 w-9 items-center justify-center" title="Cannot delete — base currency region">
                  <Trash2 className="h-4 w-4 text-sand-200" aria-hidden />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeleting(item)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-red-50 hover:text-red-600"
                  aria-label={`Delete ${item.regionName} locale`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          ))}
        </div>
        </div>

        {/* Add new locale form */}
        <div className="order-first mb-5 rounded-xl border border-dashed border-sand-300 p-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">Add Locale</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Region dropdown — auto-fills rest */}
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="mb-1 block text-xs text-ink-muted">Region / Country</label>
              <select
                className="input w-full"
                value={newItem.regionCode}
                onChange={(e) => onRegionSelect(e.target.value)}
              >
                <option value="">Select country…</option>
                {SORTED_COUNTRIES
                  .filter((country) => !items.some((item) => item.regionCode === country.code))
                  .map((c) => (
                  <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
                  ))}
              </select>
            </div>

            {/* Language — auto-filled but editable */}
            <div>
              <label className="mb-1 block text-xs text-ink-muted">Language Code</label>
              <input
                className="input w-full"
                placeholder="en-IN"
                value={newItem.langCode}
                onChange={(e) => setNewItem((p) => ({ ...p, langCode: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-muted">Language Name</label>
              <input
                className="input w-full"
                placeholder="English (IN)"
                value={newItem.langName}
                onChange={(e) => setNewItem((p) => ({ ...p, langName: e.target.value }))}
              />
            </div>

            {/* Currency — auto-filled but editable */}
            <div>
              <label className="mb-1 block text-xs text-ink-muted">Currency Code</label>
              <input
                className="input w-full"
                placeholder="INR"
                value={newItem.currency}
                onChange={(e) => setNewItem((p) => ({ ...p, currency: e.target.value }))}
              />
            </div>
          </div>
          <Button variant="outline" onClick={add} icon={<Plus className="h-4 w-4" />} className="mt-3">
            Add Locale
          </Button>
        </div>
        </div>
      </Card>

      <SettingsActionBar dirty={dirty} saving={saving} onReset={reset} />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.regionName ?? ''} locale?`}
        confirmLabel="Delete locale"
        tone="danger"
        onConfirm={remove}
      >
        {deleting && (() => {
          const languageShared = items.some((item) => item.regionCode !== deleting.regionCode && item.langCode === deleting.langCode);
          const currencyShared = items.some((item) => item.regionCode !== deleting.regionCode && item.currency === deleting.currency);
          return (
            <div className="space-y-3 text-sm text-ink-muted">
              <p>This takes effect immediately after confirmation.</p>
              <div>
                <p className="font-medium text-ink">Will be deleted</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li>{deleting.regionName} ({deleting.regionCode}) from Localization and storefront region preferences.</li>
                  {!languageShared && <li>{deleting.langName} ({deleting.langCode}) from enabled Languages.</li>}
                  {!currencyShared && deleting.currency !== 'USD' && <li>{deleting.currency} from Currencies.</li>}
                </ul>
              </div>
              {(languageShared || currencyShared) && (
                <div>
                  <p className="font-medium text-ink">Will be kept</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5">
                    {languageShared && <li>{deleting.langName} is used by another locale.</li>}
                    {currencyShared && <li>{deleting.currency} is used by another locale.</li>}
                  </ul>
                </div>
              )}
              <p>Existing orders, product content, saved translation memory, and shipping zones are not deleted.</p>
              {dirty && <p className="font-medium text-amber-700">Other unsaved localization changes on this page will also be saved.</p>}
            </div>
          );
        })()}
      </ConfirmDialog>
    </form>
  );
}
