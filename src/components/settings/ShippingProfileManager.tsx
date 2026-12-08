import { useEffect, useState } from 'react';
import { Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { shippingProfilesApi } from '@/api';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Dialog';
import { Badge, Notice } from '@/components/ui/Feedback';
import { Switch, TextField } from '@/components/ui/Form';
import { Card } from '@/components/ui/Page';
import { invalidate } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { confirmAction, toast } from '@/store';
import type { ShippingProfileSettings } from '@/types';
import { pluralize } from '@/utils/misc';

/** Create / rename modal for one delivery profile. */
function ProfileNameModal({ open, onClose, profile, onSaved }: { open: boolean; onClose: () => void; profile: ShippingProfileSettings | null; onSaved: (id: string) => void }) {
  const [name, setName] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(profile?.name ?? '');
    setIsDefault(profile?.isDefault ?? false);
    setError(null);
  }, [open, profile]);

  const save = async () => {
    if (!name.trim()) { setError('Give the profile a name.'); return; }
    setSaving(true);
    setError(null);
    try {
      const saved = profile
        ? await shippingProfilesApi.updateShippingProfile(profile.id, { name: name.trim(), isDefault })
        : await shippingProfilesApi.createShippingProfile({ name: name.trim(), isDefault });
      invalidate('settings', 'shipping-profiles');
      toast(profile ? 'Delivery profile updated.' : 'Delivery profile created.', 'success');
      onSaved(saved.id);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={profile ? 'Rename delivery profile' : 'Create delivery profile'}
      description={profile ? undefined : 'Step 1: give it a name. Step 2: after you click Create, this profile opens below with a copy of your default zones — edit its rates there and click Save changes. Step 3: pick this profile on the products that need it (product editor → Pricing & Delivery → Delivery profile).'}
      size="md"
      footer={(
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>{profile ? 'Save' : 'Create profile'}</Button>
        </div>
      )}
    >
      <div className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <TextField label="Profile name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} hint='For example "Heavy items" or "Free delivery".' />
        <Switch checked={isDefault} onChange={setIsDefault} disabled={profile?.isDefault} label="Default profile" description="Products without their own profile use the default." />
      </div>
    </Modal>
  );
}

/**
 * Delivery profiles manager (Shipping settings): pick which profile's zones/rates are being edited, and
 * create / rename / make default / delete profiles. Live API only (the caller hides it when the settings
 * carry no `profiles`).
 */
export function ShippingProfileManager({
  profiles,
  activeId,
  onSelect,
  dirty,
}: {
  profiles: ShippingProfileSettings[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Unsaved zone edits: switching profile would discard them, so ask first. */
  dirty: boolean;
}) {
  const [editing, setEditing] = useState<ShippingProfileSettings | null>(null);
  const [creating, setCreating] = useState(false);
  const active = profiles.find((p) => p.id === activeId) ?? profiles[0];

  const choose = async (id: string) => {
    if (id === activeId) return;
    if (dirty) {
      const ok = await confirmAction({ title: 'Discard unsaved changes?', body: 'You have unsaved zone changes for this profile.', confirmLabel: 'Discard and switch', tone: 'danger' });
      if (!ok) return;
    }
    onSelect(id);
  };

  const makeDefault = async (p: ShippingProfileSettings) => {
    try {
      await shippingProfilesApi.updateShippingProfile(p.id, { name: p.name, isDefault: true });
      invalidate('settings', 'shipping-profiles');
      toast(`“${p.name}” is now the default profile.`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const remove = async (p: ShippingProfileSettings) => {
    const ok = await confirmAction({
      title: `Delete “${p.name}”?`,
      body: p.productCount > 0 ? `${pluralize(p.productCount, 'product')} still use it, so deleting will be refused until you switch them to another profile.` : 'Its zones and rates are deleted with it.',
      confirmLabel: 'Delete profile',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await shippingProfilesApi.deleteShippingProfile(p.id);
      invalidate('settings', 'shipping-profiles');
      toast('Delivery profile deleted.', 'success');
      onSelect(profiles.find((x) => x.isDefault)?.id ?? '');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  return (
    <Card title="Delivery profiles" description="A profile is a set of zones and rates. A product uses one profile; a cart with products from several profiles pays the sum of each profile’s shipping.">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Delivery profiles">
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === activeId}
              onClick={() => void choose(p.id)}
              className={`rounded-lg border px-3 py-2 text-left text-[13px] transition-colors ${p.id === activeId ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-sand-300 bg-white text-ink hover:border-brand-400'}`}
            >
              <span className="flex items-center gap-2 font-semibold">{p.name}{p.isDefault && <Badge tone="info">Default</Badge>}</span>
              <span className="block text-xs text-ink-muted">{p.regions} · {pluralize(p.activeListings, 'active listing')}</span>
            </button>
          ))}
          <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setCreating(true)}>New profile</Button>
        </div>

        {active && (
          <div className="flex flex-wrap items-center gap-2 border-t border-sand-200 pt-3">
            <p className="mr-auto text-xs text-ink-muted">Editing the zones of <strong className="text-ink">{active.name}</strong>.</p>
            <Button size="xs" variant="outline" icon={<Pencil className="h-3.5 w-3.5" aria-hidden />} onClick={() => setEditing(active)}>Rename</Button>
            {!active.isDefault && <Button size="xs" variant="outline" icon={<Star className="h-3.5 w-3.5" aria-hidden />} onClick={() => void makeDefault(active)}>Make default</Button>}
            {!active.isDefault && <Button size="xs" variant="outline" icon={<Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden />} onClick={() => void remove(active)}>Delete</Button>}
          </div>
        )}
      </div>

      <ProfileNameModal open={creating} onClose={() => setCreating(false)} profile={null} onSaved={(id) => onSelect(id)} />
      <ProfileNameModal open={!!editing} onClose={() => setEditing(null)} profile={editing} onSaved={() => undefined} />
    </Card>
  );
}
