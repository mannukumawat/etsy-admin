import { useCallback, useEffect, useState } from 'react';
import { MapPin, GripVertical, Plus, Trash2 } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Form';
import { Spinner } from '@/components/ui/Feedback';
import { SettingsActionBar } from '@/components/settings/SettingsKit';
import { settingsApi } from '@/api';
import type { RegionItem } from '@/api/settings';
import { toast } from '@/store';
import { usePageMeta } from '@/hooks/misc';
import { errorMessage } from '@/services/api';
import { invalidate } from '@/hooks/useQuery';

const EMPTY_NEW = { code: '', name: '', languageCode: '', currency: '' };

export default function RegionsSettingsPage() {
  usePageMeta('Regions', [{ label: 'Settings', href: '/settings/store' }, { label: 'Regions' }]);
  const [items, setItems] = useState<RegionItem[]>([]);
  const [saved, setSaved] = useState<RegionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newItem, setNewItem] = useState(EMPTY_NEW);

  useEffect(() => {
    settingsApi.fetchRegions()
      .then((data) => { setItems(data); setSaved(data); })
      .catch(() => toast('Failed to load regions.', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const dirty = JSON.stringify(items) !== JSON.stringify(saved);

  const toggle = (code: string) =>
    setItems((prev) => prev.map((r) => r.code === code ? { ...r, enabled: !r.enabled } : r));

  const remove = (code: string) =>
    setItems((prev) => prev.filter((r) => r.code !== code));

  const add = () => {
    const code = newItem.code.trim().toUpperCase();
    const name = newItem.name.trim();
    const languageCode = newItem.languageCode.trim();
    const currency = newItem.currency.trim().toUpperCase();
    if (!code || !name || !languageCode || !currency) { toast('Fill in all fields to add a region.', 'error'); return; }
    if (items.some((r) => r.code === code)) { toast('Region code already exists.', 'error'); return; }
    setItems((prev) => [...prev, { code, name, languageCode, currency, enabled: true, position: prev.length }]);
    setNewItem(EMPTY_NEW);
  };

  const onReset = useCallback(() => setItems(saved), [saved]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = items.map((r, i) => ({ ...r, position: i }));
      const result = await settingsApi.saveRegions(updated);
      setSaved(result);
      setItems(result);
      invalidate('settings');
      toast('Regions saved.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <form onSubmit={onSubmit}>
      <PageHeader description="Manage which regions appear in the storefront preferences dialog. Each region maps to a language and currency." />
      <Card title="Supported Regions">
        <div className="space-y-2">
          {items.map((region) => (
            <div key={region.code} className="flex items-center gap-3 rounded-lg border border-sand-200 px-4 py-3">
              <GripVertical className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-ink">{region.name}</p>
                <p className="text-xs text-ink-muted">
                  <span className="font-mono">{region.code}</span>
                  {' · '}
                  <span className="font-mono">{region.languageCode}</span>
                  {' · '}
                  <span className="font-mono">{region.currency}</span>
                </p>
              </div>
              <Switch
                checked={region.enabled}
                onChange={() => toggle(region.code)}
                label={region.enabled ? 'Enabled' : 'Disabled'}
              />
              <button
                type="button"
                onClick={() => remove(region.code)}
                className="p-1.5 text-ink-muted hover:text-red-600 rounded transition-colors"
                aria-label={`Remove ${region.name}`}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ))}
          {items.length === 0 && (
            <p className="py-4 text-center text-sm text-ink-muted">No regions yet. Add one below.</p>
          )}
        </div>

        <div className="mt-4 border-t border-sand-100 pt-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-ink-muted">Code (e.g. IN)</label>
              <input
                className="input w-full"
                placeholder="IN"
                value={newItem.code}
                onChange={(e) => setNewItem((p) => ({ ...p, code: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-muted">Name (e.g. India)</label>
              <input
                className="input w-full"
                placeholder="India"
                value={newItem.name}
                onChange={(e) => setNewItem((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-muted">Language Code</label>
              <input
                className="input w-full"
                placeholder="en-IN"
                value={newItem.languageCode}
                onChange={(e) => setNewItem((p) => ({ ...p, languageCode: e.target.value }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-muted">Currency</label>
              <input
                className="input w-full"
                placeholder="INR"
                value={newItem.currency}
                onChange={(e) => setNewItem((p) => ({ ...p, currency: e.target.value }))}
              />
            </div>
          </div>
          <Button type="button" variant="outline" onClick={add} icon={<MapPin className="h-4 w-4" aria-hidden />} className="mt-2">
            Add Region
          </Button>
        </div>
      </Card>

      <SettingsActionBar dirty={dirty} saving={saving} onReset={onReset} />
    </form>
  );
}
