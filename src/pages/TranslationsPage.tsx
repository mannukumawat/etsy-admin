import { useEffect, useState } from 'react';
import { Languages, Wand2 } from 'lucide-react';
import { translationsApi, type ContentLang, type TranslationRow, settingsApi } from '@/api';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Notice, Skeleton } from '@/components/ui/Feedback';
import { PageHeader } from '@/components/ui/Page';
import { useDebounced, usePageMeta } from '@/hooks/misc';
import { useListParams } from '@/hooks/useListParams';
import { invalidate, useQuery } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { confirmAction, toast } from '@/store';
import { cn } from '@/utils/misc';

/** M-O16: the textarea id used to be `tr-<lang>-<first 20 chars of the source>`, so
 *  two sources sharing a 20-character prefix produced duplicate IDs (and spaces in
 *  an id are fragile). Hash the full source instead — unique per row, valid chars. */
function sourceId(source: string): string {
  let h = 5381;
  for (let i = 0; i < source.length; i++) h = ((h << 5) + h + source.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Fallback if backend not loaded yet
const DEFAULT_LANGS: Array<{ code: ContentLang; label: string }> = [
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
  { code: 'it', label: 'Italiano' },
  { code: 'es', label: 'Español' },
];

function Row({ row, lang, scope }: { row: TranslationRow; lang: ContentLang; scope: 'content' | 'ui' }) {
  const saved = row.translations[lang] ?? '';
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setText(saved);
  }, [saved]);
  const dirty = text.trim() !== saved;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (scope === 'ui' && row.key) await translationsApi.saveUiTranslation(row.key, lang, text.trim());
      else await translationsApi.saveTranslation(row.source, lang, text.trim());
      invalidate('translations');
      toast(text.trim() ? 'Translation saved.' : 'Translation removed — this text now shows in English.', 'success');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const long = row.source.length > 90;
  return (
    <li className="grid gap-3 px-4 py-4 sm:px-5 lg:grid-cols-2 lg:gap-6">
      <div className="min-w-0">
        <p className="whitespace-pre-line break-words text-[13px] text-ink">{row.source}</p>
        <p className="mt-1.5 flex flex-wrap gap-1">
          {row.where.slice(0, 3).map((w) => (
            <span key={w} className="rounded bg-sand-100 px-1.5 py-0.5 text-2xs text-ink-muted">
              {w}
            </span>
          ))}
          {row.where.length > 3 && <span className="text-2xs text-ink-muted">+{row.where.length - 3} more</span>}
        </p>
      </div>
      <div className="min-w-0">
        <label className="sr-only" htmlFor={`tr-${lang}-${sourceId(row.source)}`}>
          {lang} translation
        </label>
        <textarea
          id={`tr-${lang}-${sourceId(row.source)}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={long ? 4 : 2}
          placeholder="Not translated — shown in English"
          className={cn('input min-h-[60px] py-2 text-[13px]', !saved && 'border-amber-300 bg-amber-50/40')}
        />
        {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
        {dirty && (
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={save} loading={busy}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText(saved)} disabled={busy}>
              Undo
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

export default function TranslationsPage() {
  usePageMeta('Translations', [{ label: 'Localization' }]);
  // Fetch enabled non-English languages from backend (same source as Languages settings page)
  const [backendLangs, setBackendLangs] = useState<Array<{ code: ContentLang; label: string }> | null>(null);
  useEffect(() => {
    settingsApi.fetchLanguages().then((items) => {
      const nonEnglish = items
        .filter((l) => l.enabled && !l.code.startsWith('en'))
        .map((l) => ({ code: l.code as ContentLang, label: l.name }));
      setBackendLangs(nonEnglish.length > 0 ? nonEnglish : DEFAULT_LANGS);
    }).catch(() => setBackendLangs(DEFAULT_LANGS));
  }, []);
  const LANGS = backendLangs ?? DEFAULT_LANGS;

  const list = useListParams(['lang', 'status'], { pageSize: 25 });
  const f = list.query.filters ?? {};
  const lang = (LANGS.some((l) => l.code === f.lang) ? f.lang : LANGS[0]?.code ?? 'de') as ContentLang;
  const status = f.status ?? 'all';
  const [search, setSearch] = useState(list.query.q ?? '');
  const [scope, setScope] = useState<'content' | 'ui'>('content');
  const [autoTranslating, setAutoTranslating] = useState(false);

  const handleAutoTranslate = async () => {
    const missing = data ? data.sourceCount - (data.counts[lang] ?? 0) : 0;
    if (scope !== 'content') { toast('Auto-translate works for Store content only.', 'error'); return; }
    const ok = await confirmAction({
      title: `Auto-translate ${LANGS.find((l) => l.code === lang)?.label ?? lang}?`,
      body: `${missing} untranslated texts will be translated using Claude AI. Already-translated texts are skipped.`,
      confirmLabel: 'Translate all',
      tone: 'primary',
    });
    if (!ok) return;
    setAutoTranslating(true);
    try {
      const result = await translationsApi.autoTranslate(lang);
      invalidate('translations');
      toast(`Translated ${result.translated} texts${result.failed ? ` (${result.failed} failed)` : ''}.`, result.failed ? 'error' : 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setAutoTranslating(false);
    }
  };
  // M-O16: live search — the URL updates as you type (replace) and the request is
  // debounced 300ms, like every other list. (It used to apply only on submit/blur.)
  const q = useDebounced(search, 300);
  const { data, isLoading, error, refetch } = useQuery(
    `translations:${scope}:${lang}:${status}:${q}:${list.query.page}`,
    () => scope === 'ui'
      ? translationsApi.fetchUiTranslations({ q: q || undefined, lang, status, page: list.query.page, pageSize: 25 })
      : translationsApi.fetchTranslations({ q: q || undefined, lang, status, page: list.query.page, pageSize: 25 }),
    { keepPrevious: true },
  );

  return (
    <>
      <PageHeader
        description={
          <p>
            Store content is written in English.
            {LANGS.length > 0 && (
              <> Shoppers who pick <strong>{LANGS.map((l) => l.label).join(', ')}</strong> see these translations; anything not translated shows in English.</>
            )}
            {' '}Add more languages in <a href="/settings/localization" className="link">Localization settings</a>. When a language is added there, it appears here as a new tab.
          </p>
        }
      />
      <div className="card">
        <div className="flex gap-1 border-b border-sand-200 px-4 pt-3" role="tablist" aria-label="Translation type">
          {([['content', 'Store content'], ['ui', 'Interface labels']] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={scope === value} onClick={() => { setScope(value); list.update({ page: 1 }, false); }} className={cn('rounded-t-lg px-4 py-2 text-sm font-medium', scope === value ? 'bg-ink text-white' : 'text-ink-soft hover:bg-sand-100')}>{label}</button>
          ))}
        </div>
        <div className="flex flex-col gap-3 border-b border-sand-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div role="tablist" aria-label="Language" className="flex flex-wrap gap-1">
            {LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                role="tab"
                aria-selected={lang === l.code}
                onClick={() => list.update({ lang: l.code })}
                className={cn('rounded-lg px-3 py-1.5 text-[13px] font-medium', lang === l.code ? 'bg-ink text-white' : 'text-ink-soft hover:bg-sand-100')}
              >
                {l.label}
                {data && (
                  <span className={cn('ml-1.5 text-2xs', lang === l.code ? 'text-white/70' : 'text-ink-muted')}>
                    {data.counts[l.code]}/{data.sourceCount}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {scope === 'content' && (
              <Button size="sm" variant="outline" onClick={handleAutoTranslate} loading={autoTranslating} disabled={autoTranslating || !data || data.counts[lang] >= data.sourceCount} icon={<Wand2 className="h-3.5 w-3.5" aria-hidden />}>
                Auto-translate
              </Button>
            )}
            <select value={status} onChange={(e) => list.update({ status: e.target.value })} className="input h-9 w-40 py-1 text-[13px]" aria-label="Show">
              <option value="all">All texts</option>
              <option value="missing">Missing only</option>
              <option value="translated">Translated only</option>
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); list.update({ q: e.target.value }); }}
              placeholder="Search text or product"
              className="input h-9 w-56 py-1 text-[13px]"
            />
          </div>
        </div>

        {data && data.counts[lang] < data.sourceCount && status !== 'missing' && (
          <Notice tone="warning" className="m-4" title={`${data.sourceCount - data.counts[lang]} texts not translated yet`}>
            <button type="button" className="link" onClick={() => list.update({ status: 'missing' })}>
              Show missing only
            </button>
          </Notice>
        )}

        {error && !data ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : isLoading || !data ? (
          <div className="space-y-3 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : data.items.length === 0 ? (
          <EmptyState icon={<Languages className="h-6 w-6" aria-hidden />} title={status === 'missing' ? 'Everything is translated' : 'No texts match'} />
        ) : (
          <>
            <div className="hidden grid-cols-2 gap-6 border-b border-sand-200 px-5 py-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted lg:grid">
              <span>English (original)</span>
              <span>{LANGS.find((l) => l.code === lang)?.label ?? lang}</span>
            </div>
            <ul className="divide-y divide-sand-200">
              {data.items.map((row) => (
                <Row key={`${lang}:${row.key ?? row.source}`} row={row} lang={lang} scope={scope} />
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-sand-200 px-4 py-3 text-[13px] text-ink-muted">
              <span>
                {data.total} text{data.total === 1 ? '' : 's'}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => list.update({ page: data.page - 1 }, false)}>
                  Previous
                </Button>
                <span>
                  Page {data.page} of {data.pageCount}
                </span>
                <Button size="sm" variant="outline" disabled={data.page >= data.pageCount} onClick={() => list.update({ page: data.page + 1 }, false)}>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
