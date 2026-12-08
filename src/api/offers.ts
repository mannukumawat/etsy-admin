import { apiClient } from './client';

export type OfferStatus = 'pending' | 'countered' | 'accepted' | 'declined' | 'withdrawn' | 'used' | 'expired';
export type OfferTab = 'pending' | 'accepted' | 'declined' | 'all';

/** One buyer offer. All amounts are USD minor units PER UNIT. */
export interface AdminOffer {
  id: string;
  status: OfferStatus;
  productId: string;
  productSlug: string;
  productName: string;
  imageUrl: string;
  variantId: string | null;
  variantLabel: string;
  quantity: number;
  amount: number;
  counterAmount: number | null;
  agreedAmount: number | null;
  message: string;
  /** The live price (sale included) per unit, null when the variant no longer exists. */
  currentPrice: number | null;
  percentOfPrice: number | null;
  expiresAt: string;
  decidedAt: string | null;
  createdAt: string;
  customer: { id: string; name: string; email: string };
}

export interface AdminOfferList {
  items: AdminOffer[];
  pendingCount: number;
}

export type OfferDecision = { action: 'accept' } | { action: 'decline' } | { action: 'counter'; counterAmount: number };

export function fetchOffers(tab: OfferTab, signal?: AbortSignal): Promise<AdminOfferList> {
  return apiClient.get<AdminOfferList>(`/api/admin/offers?tab=${tab}`, { signal });
}
export async function fetchPendingOfferCount(signal?: AbortSignal): Promise<number> {
  const { count } = await apiClient.get<{ count: number }>('/api/admin/offers/pending-count', { signal });
  return count;
}
export function decideOffer(id: string, decision: OfferDecision): Promise<AdminOffer> {
  return apiClient.post<AdminOffer>(`/api/admin/offers/${encodeURIComponent(id)}/decide`, decision);
}
