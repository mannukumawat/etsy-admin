import { useEffect, useId, useState, type ReactNode } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { useDebounced } from '@/hooks/misc';
import { cn } from '@/utils/misc';

export interface FilterDef {
  key: string;
  label: string;
  options: Array<{ value: string; label: string }>;
}

interface FilterBarProps {
  search: string;
  onSearch: (q: string) => void;
  searchPlaceholder: string;
  filters?: FilterDef[];
  values?: Record<string, string | undefined>;
  onFilter?: (key: string, value: string) => void;
  activeCount?: number;
  onClear?: () => void;
  children?: ReactNode;
  /** Small fix 15: when set, only this many filters show up front and the rest sit
   *  behind a "More filters" toggle. Unset = all filters show, as before. */
  visibleFilterCount?: number;
}

/** Search box (debounced) + filter selects + clear. Lives at the top of a list card. */
export function FilterBar({ search, onSearch, searchPlaceholder, filters = [], values = {}, onFilter, activeCount = 0, onClear, children, visibleFilterCount }: FilterBarProps) {
  const id = useId();
  const [text, setText] = useState(search);
  const debounced = useDebounced(text, 300);
  const [showMore, setShowMore] = useState(false);
  // Filters hidden behind "More filters" that currently have a value must stay
  // visible, or the user could not see (or clear) an active filter.
  const hiddenFilters = visibleFilterCount === undefined ? [] : filters.slice(visibleFilterCount);
  const hiddenActiveCount = hiddenFilters.filter((f) => values[f.key]).length;
  const moreOpen = showMore || hiddenActiveCount > 0;
  const shownFilters = visibleFilterCount === undefined ? filters : [...filters.slice(0, visibleFilterCount), ...(moreOpen ? hiddenFilters : [])];
  useEffect(() => {
    setText(search);
  }, [search]);
  useEffect(() => {
    if (debounced !== search) onSearch(debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div className="flex flex-col flex-wrap gap-2 border-b border-sand-200 px-4 py-3 lg:flex-row lg:items-center">
      {/* Small fix 15: the search box was capped at max-w-sm and could be squeezed
       *  to a sliver (showing only the magnifier) once six filters shared its row.
       *  It is now a fixed 320px that never shrinks, and the filters wrap inside
       *  their own area instead. The placeholder is shorter too (the search still
       *  covers name, slug, SKU and tag). */}
      <div className="relative w-full shrink-0 lg:w-80">
        <label htmlFor={`${id}-q`} className="sr-only">
          {searchPlaceholder}
        </label>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
        <input id={`${id}-q`} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={searchPlaceholder} className="input h-9 pl-9" />
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {shownFilters.map((f) => (
          <div key={f.key} className="relative">
            <label htmlFor={`${id}-${f.key}`} className="sr-only">
              {f.label}
            </label>
            <select
              id={`${id}-${f.key}`}
              value={values[f.key] ?? 'all'}
              onChange={(e) => onFilter?.(f.key, e.target.value)}
              className={cn('input h-9 appearance-none py-1 pr-8 text-[13px]', values[f.key] && 'border-brand-600 bg-brand-50/40')}
            >
              <option value="all">{f.label}: all</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {f.label}: {o.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" aria-hidden />
          </div>
        ))}
        {hiddenFilters.length > 0 && (
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={moreOpen}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-sand-300 bg-white px-2.5 text-[13px] font-medium text-ink-soft hover:bg-ivory-50"
          >
            More filters
            {hiddenActiveCount > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold leading-4 text-white">{hiddenActiveCount}</span>}
            <ChevronDown className={cn('h-3.5 w-3.5 text-ink-muted transition-transform', moreOpen && 'rotate-180')} aria-hidden />
          </button>
        )}
        {children}
        {activeCount > 0 && onClear && (
          <button type="button" onClick={onClear} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-[13px] font-medium text-brand-700 hover:bg-brand-50">
            <X className="h-3.5 w-3.5" aria-hidden /> Clear ({activeCount})
          </button>
        )}
      </div>
    </div>
  );
}
