import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import type { Category } from '@/types';
import { cn } from '@/utils/misc';
import { categoryPath, flattenCategories } from '@/utils/categoryTree';
import { FieldShell } from './Form';

/**
 * Searchable category picker for the 2-level tree. Top-level categories that have sub-categories are
 * shown as group headings and cannot be chosen (products live on leaf categories only).
 */
export function CategoryPicker({ label, categories, value, onChange, error, hint, required }: {
  label: string;
  categories: Category[];
  value: string | null | undefined;
  onChange: (id: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return flattenCategories(categories).filter((r) => !q || r.label.toLowerCase().includes(q) || (r.depth === 0 && r.children.some((c) => c.name.en.toLowerCase().includes(q))));
  }, [categories, query]);

  const current = categoryPath(categories, value);

  return (
    <FieldShell id={id} label={label} required={required} hint={hint} error={error}>
      <div ref={rootRef} className="relative">
        <button
          type="button"
          id={id}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-invalid={error ? true : undefined}
          onClick={() => setOpen((o) => !o)}
          className={cn('input flex w-full items-center justify-between text-left', !current && 'text-ink-muted')}
        >
          <span className="truncate">{current ?? 'Select…'}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
        </button>
        {open && (
          <div className="absolute z-30 mt-1 w-full rounded-lg border border-sand-200 bg-white shadow-lg">
            <div className="relative border-b border-sand-200 p-2">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search categories…" aria-label="Search categories" className="input w-full pl-8" />
            </div>
            <ul role="listbox" aria-label={label} className="max-h-64 overflow-auto py-1">
              {value && (
                <li>
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-ink-muted hover:bg-sand-100" onClick={() => { onChange(''); setOpen(false); }}>
                    <X className="h-3.5 w-3.5" aria-hidden /> Clear selection
                  </button>
                </li>
              )}
              {rows.length === 0 && <li className="px-3 py-2 text-[13px] text-ink-muted">No categories found.</li>}
              {rows.map((r) => (
                <li key={r.category.id} role="option" aria-selected={r.category.id === value} aria-disabled={!r.selectable}>
                  <button
                    type="button"
                    disabled={!r.selectable}
                    onClick={() => { onChange(r.category.id); setOpen(false); setQuery(''); }}
                    className={cn(
                      'flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px]',
                      r.depth === 1 && 'pl-8',
                      r.selectable ? 'hover:bg-sand-100' : 'cursor-default font-semibold text-ink-muted',
                      r.category.id === value && 'bg-brand-50 text-brand-700',
                    )}
                  >
                    {r.category.name.en}
                    {!r.category.isActive && <span className="text-xs text-ink-faint">(inactive)</span>}
                    {!r.selectable && <span className="ml-auto text-xs font-normal text-ink-faint">choose a sub-category</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </FieldShell>
  );
}
