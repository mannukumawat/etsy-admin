import { useCallback, useEffect, useState } from 'react';
import { Languages, GripVertical, Plus, Trash2 } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/Page';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Form';
import { Spinner } from '@/components/ui/Feedback';
import { SettingsActionBar } from '@/components/settings/SettingsKit';
import { settingsApi } from '@/api';
import type { LangItem } from '@/api/settings';
import { toast } from '@/store';
import { usePageMeta } from '@/hooks/misc';
import { errorMessage } from '@/services/api';
import { invalidate } from '@/hooks/useQuery';

export default function LanguagesSettingsPage() {
  usePageMeta('Languages', [{ label: 'Settings', href: '/settings/store' }, { label: 'Languages' }]);
  const [items, setItems] = useState<LangItem[]>([]);
  const [saved, setSaved] = useState<LangItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');

  useEffect(() => {
    settingsApi.fetchLanguages()
      .then((data) => { setItems(data); setSaved(data); })
      .catch(() => toast('Failed to load languages.', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const dirty = JSON.stringify(items) !== JSON.stringify(saved);

  const toggle = (code: string) =>
    setItems((prev) => prev.map((l) => l.code === code ? { ...l, enabled: !l.enabled } : l));

  const remove = (code: string) =>
    setItems((prev) => prev.filter((l) => l.code !== code));

  const add = () => {
    const code = newCode.trim();
    const name = newName.trim();
    if (!code || !name) return;
    if (items.some((l) => l.code === code)) { toast('Language code already exists.', 'error'); return; }
    setItems((prev) => [...prev, { code, name, enabled: true, position: prev.length }]);
    setNewCode('');
    setNewName('');
  };

  const onReset = useCallback(() => setItems(saved), [saved]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = items.map((l, i) => ({ ...l, position: i }));
      const result = await settingsApi.saveLanguages(updated);
      setSaved(result);
      setItems(result);
      invalidate('settings');
      toast('Languages saved.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <form onSubmit={onSubmit}>
      <PageHeader description="Manage which languages are available in the storefront preferences dialog." />
      <Card title="Supported Languages">
        <div className="space-y-2">
          {items.map((lang) => (
            <div key={lang.code} className="flex items-center gap-3 rounded-lg border border-sand-200 px-4 py-3">
              <GripVertical className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-ink">{lang.name}</p>
                <p className="text-xs text-ink-muted font-mono">{lang.code}</p>
              </div>
              <Switch
                checked={lang.enabled}
                onChange={() => toggle(lang.code)}
                label={lang.enabled ? 'Enabled' : 'Disabled'}
              />
              <button
                type="button"
                onClick={() => remove(lang.code)}
                className="p-1.5 text-ink-muted hover:text-red-600 rounded transition-colors"
                aria-label={`Remove ${lang.name}`}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ))}
          {items.length === 0 && (
            <p className="py-4 text-center text-sm text-ink-muted">No languages yet. Add one below.</p>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-sand-100 pt-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1 block text-xs text-ink-muted">Code (e.g. en-IN)</label>
            <input
              className="input w-full"
              placeholder="en-IN"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
            />
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-xs text-ink-muted">Name (e.g. English (IN))</label>
            <input
              className="input w-full"
              placeholder="English (IN)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
            />
          </div>
          <Button type="button" variant="outline" onClick={add} icon={<Plus className="h-4 w-4" aria-hidden />}>
            Add
          </Button>
        </div>
      </Card>

      <SettingsActionBar dirty={dirty} saving={saving} onReset={onReset} />
    </form>
  );
}
