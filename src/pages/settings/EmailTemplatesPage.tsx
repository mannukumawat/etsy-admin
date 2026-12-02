import { useEffect, useMemo, useState } from 'react';
import { Mail, RotateCcw, Save } from 'lucide-react';
import { emailTemplatesApi, type EmailTemplate } from '@/api';
import { Button } from '@/components/ui/Button';
import { Notice, Spinner } from '@/components/ui/Feedback';
import { TextField, TextareaField } from '@/components/ui/Form';
import { Card, PageHeader } from '@/components/ui/Page';
import { usePageMeta } from '@/hooks/misc';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { toast } from '@/store';
import { cn } from '@/utils/misc';

const SAMPLE: Record<string, string> = {
  code: '482913', expiresMinutes: '10', name: 'Mannu Kumawat', reply: 'Thank you for contacting us. We will help you with your request.',
  subject: 'Product question', reference: 'MSG-1234ABCD', originalMessage: 'Please share more information about this product.',
};

const fill = (value: string) => value.replace(/{{\s*([A-Za-z]+)\s*}}/g, (_match, name: string) => SAMPLE[name] ?? '');

function Editor({ template }: { template: EmailTemplate }) {
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setSubject(template.subject); setBody(template.body); }, [template]);
  const dirty = subject !== template.subject || body !== template.body;

  const save = async () => {
    setSaving(true); setError(null);
    try {
      const saved = await emailTemplatesApi.saveEmailTemplate(template.key, { subject, body });
      setSubject(saved.subject); setBody(saved.body);
      invalidate('email-templates');
      toast(`${template.label} saved.`, 'success');
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };

  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
      <Card title={template.label} description={template.description}>
        <div className="space-y-5">
          {error && <Notice tone="error">{error}</Notice>}
          <TextField id={`${template.key}-subject`} label="Email subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} required />
          <TextareaField id={`${template.key}-body`} label="Message body" value={body} rows={14} maxLength={10000} onChange={(e) => setBody(e.target.value)} required hint="Plain text is converted to a branded, mobile-friendly HTML email automatically." />
          <div>
            <p className="label">Available placeholders</p>
            <div className="flex flex-wrap gap-2">
              {template.placeholders.map((name) => <button key={name} type="button" className="rounded-md border border-sand-300 bg-ivory px-2 py-1 font-mono text-xs text-brand-800" onClick={() => setBody((value) => `${value}{{${name}}}`)}>{`{{${name}}}`}</button>)}
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={!dirty || saving} onClick={() => { setSubject(template.subject); setBody(template.body); }} icon={<RotateCcw className="h-4 w-4" />}>Discard</Button>
            <Button disabled={!dirty} loading={saving} onClick={() => void save()} icon={<Save className="h-4 w-4" />}>Save template</Button>
          </div>
        </div>
      </Card>
      <div className="xl:sticky xl:top-6 xl:self-start">
        <Card title="Email preview" description="Example placeholder values are used below.">
          <div className="overflow-hidden rounded-xl border border-sand-200 bg-[#f7f3ed] p-4">
            <div className="overflow-hidden rounded-lg border border-sand-200 bg-white shadow-card">
              <div className="bg-ink px-5 py-4 font-brand text-xl font-semibold text-white">Dignity Art Edge</div>
              <div className="p-5">
                <h3 className="mb-4 font-brand text-2xl font-semibold text-ink">{fill(subject) || 'Email subject'}</h3>
                <p className="whitespace-pre-wrap text-sm leading-7 text-ink-soft">{fill(body)}</p>
              </div>
              <div className="border-t border-sand-200 px-5 py-4 text-xs leading-5 text-ink-muted">Dignity Art Edge Pvt. Ltd.<br />Transactional email</div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function EmailTemplatesPage() {
  usePageMeta('Email templates', [{ label: 'Settings' }]);
  const { data, error, isLoading, refetch } = useQuery('email-templates', emailTemplatesApi.listEmailTemplates);
  const [active, setActive] = useState<EmailTemplate['key']>('registration_otp');
  const template = useMemo(() => data?.items.find((item) => item.key === active), [data, active]);
  if (isLoading) return <Spinner />;
  if (error) return <Notice tone="error" action={<Button size="sm" onClick={() => void refetch()}>Retry</Button>}>{errorMessage(error)}</Notice>;
  return (
    <>
      <PageHeader description="Edit the emails sent for customer verification, password recovery and message replies." />
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-sand-200" role="tablist" aria-label="Email templates">
        {data?.items.map((item) => <button key={item.key} type="button" role="tab" aria-selected={active === item.key} onClick={() => setActive(item.key)} className={cn('-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium', active === item.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-muted hover:text-ink')}><Mail className="h-4 w-4" />{item.label}</button>)}
      </div>
      {template && <Editor key={template.key} template={template} />}
    </>
  );
}
