import { apiClient } from './client';

export interface ReturnPolicy {
  id: string;
  name: string;
  returnsAccepted: boolean;
  exchangesAccepted: boolean;
  /** One of 7, 14, 30, 45, 60, 90. */
  windowDays: number;
  isDefault: boolean;
  /** Generated "Conditions of return" bullets. */
  conditions: string[];
  productCount?: number;
}

export interface ReturnPolicyInput {
  /** Blank = the server names it ("Returns and exchanges 30 days"). */
  name: string;
  returnsAccepted: boolean;
  exchangesAccepted: boolean;
  windowDays: number;
  isDefault: boolean;
}

export async function fetchReturnPolicies(signal?: AbortSignal): Promise<ReturnPolicy[]> {
  const { items } = await apiClient.get<{ items: ReturnPolicy[] }>('/api/admin/return-policies', { signal });
  return items;
}
export function createReturnPolicy(input: ReturnPolicyInput): Promise<ReturnPolicy> {
  return apiClient.post<ReturnPolicy>('/api/admin/return-policies', input);
}
export function updateReturnPolicy(id: string, input: ReturnPolicyInput): Promise<ReturnPolicy> {
  return apiClient.put<ReturnPolicy>(`/api/admin/return-policies/${encodeURIComponent(id)}`, input);
}
export function deleteReturnPolicy(id: string, reassignTo?: string): Promise<{ ok: boolean; moved: number }> {
  return apiClient.delete<{ ok: boolean; moved: number }>(`/api/admin/return-policies/${encodeURIComponent(id)}`, { query: reassignTo ? { reassignTo } : undefined });
}
