// Pure rules for the Sales wizard. The backend re-checks everything; these give instant feedback.

export const MAX_SALE_DAYS = 30;
export const MAX_SALE_TERMS = 500;
export const SALE_NAME_RE = /^[A-Za-z0-9]+$/;
const DAY_MS = 24 * 3600 * 1000;

export interface SaleDraft {
  percentOff: number | null;
  /** yyyy-mm-dd (date inputs). */
  startDate: string;
  endDate: string;
  terms: string;
  name: string;
  scope: 'all' | 'selected';
  productIds: string[];
}

/** Whole days a sale runs, counting both the start and the end day (07-12 -> 08-12 is 2 days). */
export function saleDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const a = Date.parse(`${startDate}T00:00:00Z`);
  const b = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  return Math.round((b - a) / DAY_MS) + 1;
}

/** Errors for wizard step 1 ("Customise your sale"), keyed by field. */
export function validateCustomise(d: Pick<SaleDraft, 'percentOff' | 'startDate' | 'endDate' | 'terms' | 'name'>): Partial<Record<'percentOff' | 'startDate' | 'endDate' | 'terms' | 'name', string>> {
  const e: Partial<Record<'percentOff' | 'startDate' | 'endDate' | 'terms' | 'name', string>> = {};
  if (d.percentOff === null || !Number.isInteger(d.percentOff) || d.percentOff < 1 || d.percentOff > 99) e.percentOff = 'Enter a whole number from 1 to 99.';
  if (!d.startDate) e.startDate = 'Choose a start date.';
  if (!d.endDate) e.endDate = 'Choose an end date.';
  if (d.startDate && d.endDate) {
    if (d.endDate < d.startDate) e.endDate = 'The sale must end on or after its start date.';
    else if (saleDays(d.startDate, d.endDate) > MAX_SALE_DAYS) e.endDate = `Sales can run up to ${MAX_SALE_DAYS} days.`;
  }
  if (d.terms.length > MAX_SALE_TERMS) e.terms = `At most ${MAX_SALE_TERMS} characters.`;
  if (!d.name.trim()) e.name = 'Give the sale a name.';
  else if (!SALE_NAME_RE.test(d.name.trim())) e.name = 'Use only letters and numbers.';
  return e;
}

export function validateListings(d: Pick<SaleDraft, 'scope' | 'productIds'>): string | null {
  return d.scope === 'selected' && d.productIds.length === 0 ? 'Choose at least one listing.' : null;
}

/** The discounted price shown in previews; mirrors the server's rounding (half up, never below 1 cent). */
export function discountedPrice(price: number, percentOff: number): number {
  if (price <= 0) return price;
  return Math.max(1, Math.round((price * (100 - percentOff)) / 100));
}
