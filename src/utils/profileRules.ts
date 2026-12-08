// Pure rules for processing profiles and return policies (the editor modals and the manage page share them).

export type ProcessingKind = 'made_to_order' | 'ready_to_dispatch';
export type ProcessingUnit = 'days' | 'weeks';

export const RETURN_WINDOW_OPTIONS = [7, 14, 30, 45, 60, 90] as const;
export const MAX_PROCESSING_DAYS = 90;
export const MAX_PROCESSING_WEEKS = 12;

/** The ready-made time ranges offered in the "How much processing time do you need?" select. */
export const PROCESSING_PRESETS: ReadonlyArray<{ value: string; label: string; min: number; max: number }> = [
  { value: '1-1', label: '1 day', min: 1, max: 1 },
  { value: '1-2', label: '1-2 days', min: 1, max: 2 },
  { value: '1-3', label: '1-3 days', min: 1, max: 3 },
  { value: '3-5', label: '3-5 days', min: 3, max: 5 },
  { value: '5-7', label: '5-7 days', min: 5, max: 7 },
];

/** "1 day", "1-2 days", "2-3 weeks". */
export function processingLabel(min: number, max: number, unit: ProcessingUnit): string {
  const word = unit === 'weeks' ? (max === 1 ? 'week' : 'weeks') : max === 1 ? 'day' : 'days';
  return min === max ? `${max} ${word}` : `${min}-${max} ${word}`;
}

/** The preset select value for a range, or 'custom' when it is not one of the presets (or the unit is weeks). */
export function presetValueFor(min: number, max: number, unit: ProcessingUnit): string {
  if (unit !== 'days') return 'custom';
  return PROCESSING_PRESETS.find((p) => p.min === min && p.max === max)?.value ?? 'custom';
}

/** Field errors for a processing range; empty object = valid. Mirrors the backend schema. */
export function validateProcessingRange(min: number, max: number, unit: ProcessingUnit): { minDays?: string; maxDays?: string } {
  const errors: { minDays?: string; maxDays?: string } = {};
  if (!Number.isInteger(min) || min < 1) errors.minDays = 'Use a whole number, 1 or more.';
  if (!Number.isInteger(max) || max < 1) errors.maxDays = 'Use a whole number, 1 or more.';
  if (!errors.minDays && !errors.maxDays) {
    if (max < min) errors.maxDays = 'The longest time cannot be shorter than the shortest.';
    else {
      const limit = unit === 'weeks' ? MAX_PROCESSING_WEEKS : MAX_PROCESSING_DAYS;
      if (max > limit) errors.maxDays = `At most ${limit} ${unit}.`;
    }
  }
  return errors;
}

export function processingKindLabel(kind: ProcessingKind): string {
  return kind === 'made_to_order' ? 'Made to order' : 'Ready to dispatch';
}

/** The buyer-facing "Conditions of return" bullets (same wording as the backend). */
export function conditionsOfReturn(returnsAccepted: boolean, exchangesAccepted: boolean, windowDays: number): string[] {
  if (!returnsAccepted && !exchangesAccepted) return ['Returns and exchanges are not accepted for this item'];
  const what = returnsAccepted && exchangesAccepted ? 'return or exchange' : returnsAccepted ? 'return' : 'exchange';
  return [
    `Buyer can ${what} this item`,
    `Buyer must ${what === 'exchange' ? 'exchange' : 'return'} item within ${windowDays} days of delivery`,
    'Buyer is responsible for return postage costs',
    "Buyer is responsible for loss in value (as agreed upon with seller) if an item isn't returned in original condition",
  ];
}

/** "Returns and exchanges 30 days" style summary used on cards. */
export function policySummary(returnsAccepted: boolean, exchangesAccepted: boolean, windowDays: number): string {
  if (!returnsAccepted && !exchangesAccepted) return 'No returns or exchanges';
  const what = returnsAccepted && exchangesAccepted ? 'Returns and exchanges' : returnsAccepted ? 'Returns only' : 'Exchanges only';
  return `${what} ${windowDays} days`;
}
