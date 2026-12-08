import { apiClient } from './client';

export type SaleStatus = 'scheduled' | 'live' | 'ended' | 'inactive';

export interface AdminSale {
  id: string;
  name: string;
  percentOff: number;
  startsAt: string;
  endsAt: string;
  /** 'everywhere' or an ISO-2 country code. */
  countryScope: string;
  terms: string;
  scope: 'all' | 'selected';
  isActive: boolean;
  productIds: string[];
  status: SaleStatus;
  createdAt: string;
}

export interface SaleInput {
  name: string;
  percentOff: number;
  startsAt: string;
  endsAt: string;
  countryScope: string;
  terms: string;
  scope: 'all' | 'selected';
  productIds: string[];
  isActive: boolean;
}

export async function fetchSales(signal?: AbortSignal): Promise<AdminSale[]> {
  const { items } = await apiClient.get<{ items: AdminSale[] }>('/api/admin/sales', { signal });
  return items;
}
export function createSale(input: SaleInput): Promise<AdminSale> {
  return apiClient.post<AdminSale>('/api/admin/sales', input);
}
export function updateSale(id: string, input: SaleInput): Promise<AdminSale> {
  return apiClient.put<AdminSale>(`/api/admin/sales/${encodeURIComponent(id)}`, input);
}
export function endSale(id: string): Promise<AdminSale> {
  return apiClient.post<AdminSale>(`/api/admin/sales/${encodeURIComponent(id)}/end`, {});
}
export function deleteSale(id: string): Promise<void> {
  return apiClient.delete<void>(`/api/admin/sales/${encodeURIComponent(id)}`);
}
