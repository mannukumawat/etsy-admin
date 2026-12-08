import type { AdminOffer, OfferStatus } from '@/api/offers';
import type { Minor } from '@/types';

// Client-side mirror of the server's counter rule (offers/offer.rules.ts): the server is the authority,
// this only gives instant feedback in the Counter dialog.

/** Error message for a counter amount (USD minor), or null when valid. */
export function validateCounter(counter: Minor | null, offerAmount: Minor, currentPrice: Minor | null): string | null {
  if (counter === null || !Number.isInteger(counter) || counter <= 0) return 'Enter a counter amount.';
  if (counter <= offerAmount) return 'A counter must be higher than the buyer’s offer.';
  if (currentPrice !== null && counter >= currentPrice) return 'A counter must be lower than the current price.';
  return null;
}

export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  pending: 'Pending',
  countered: 'Countered',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  used: 'Used in an order',
  expired: 'Expired',
};

export const OFFER_STATUS_TONE: Record<OfferStatus, 'success' | 'info' | 'muted' | 'neutral' | 'warning' | 'danger'> = {
  pending: 'warning',
  countered: 'info',
  accepted: 'success',
  declined: 'danger',
  withdrawn: 'muted',
  used: 'success',
  expired: 'muted',
};

/** The owner can answer only a pending offer. */
export const canDecide = (o: Pick<AdminOffer, 'status'>): boolean => o.status === 'pending';

/** "Offer is 72% of the price" helper text. */
export function percentOfPrice(amount: Minor, currentPrice: Minor | null): number | null {
  return currentPrice ? Math.round((amount / currentPrice) * 100) : null;
}
