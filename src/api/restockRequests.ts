import { apiClient } from './client';

export interface RestockRequestList {
  /** Requests that have not been mailed yet. */
  pending: number;
  items: Array<{ id: string; email: string; createdAt: string; notifiedAt: string | null }>;
}

/** Read-only "notify me when it's back" list for one product (shown in the product editor). */
export function fetchRestockRequests(productId: string, signal?: AbortSignal): Promise<RestockRequestList> {
  return apiClient.get<RestockRequestList>(`/api/admin/restock-requests?productId=${encodeURIComponent(productId)}`, { signal });
}
