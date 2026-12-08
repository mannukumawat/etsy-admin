import { apiClient } from './client';

export type AttributeInputType = 'single' | 'multi';

export interface AdminAttribute {
  id: string;
  key: string;
  name: string;
  inputType: AttributeInputType;
  maxSelect: number | null;
  position: number;
  isActive: boolean;
  values: Array<{ id: string; label: string }>;
  /** Empty = applies to every category. */
  categoryIds: string[];
  productCount: number;
}

export interface AttributeInput {
  key: string;
  name: string;
  inputType: AttributeInputType;
  maxSelect: number | null;
  position: number;
  isActive: boolean;
  /** Existing value ids are kept so products keep their selection; new values omit the id. */
  values: Array<{ id?: string; label: string }>;
  categoryIds: string[];
}

export async function fetchAttributes(signal?: AbortSignal): Promise<AdminAttribute[]> {
  const { items } = await apiClient.get<{ items: AdminAttribute[] }>('/api/admin/attributes', { signal });
  return items;
}
export function createAttribute(input: AttributeInput): Promise<AdminAttribute> {
  return apiClient.post<AdminAttribute>('/api/admin/attributes', input);
}
export function updateAttribute(id: string, input: AttributeInput): Promise<AdminAttribute> {
  return apiClient.put<AdminAttribute>(`/api/admin/attributes/${encodeURIComponent(id)}`, input);
}
export function deleteAttribute(id: string): Promise<{ ok: true; productValuesRemoved: number }> {
  return apiClient.delete<{ ok: true; productValuesRemoved: number }>(`/api/admin/attributes/${encodeURIComponent(id)}`);
}
