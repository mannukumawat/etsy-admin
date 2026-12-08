import { apiClient } from './client';

export type ProcessingKind = 'made_to_order' | 'ready_to_dispatch';
export type ProcessingUnit = 'days' | 'weeks';

export interface ProcessingProfile {
  id: string;
  name: string;
  kind: ProcessingKind;
  minDays: number;
  maxDays: number;
  unit: ProcessingUnit;
  isDefault: boolean;
  /** "1-2 days" */
  label: string;
  productCount?: number;
}

export interface ProcessingProfileInput {
  /** Blank = the server names it ("Made to order 3-5 days"). */
  name: string;
  kind: ProcessingKind;
  minDays: number;
  maxDays: number;
  unit: ProcessingUnit;
  isDefault: boolean;
}

export async function fetchProcessingProfiles(signal?: AbortSignal): Promise<ProcessingProfile[]> {
  const { items } = await apiClient.get<{ items: ProcessingProfile[] }>('/api/admin/processing-profiles', { signal });
  return items;
}
export function createProcessingProfile(input: ProcessingProfileInput): Promise<ProcessingProfile> {
  return apiClient.post<ProcessingProfile>('/api/admin/processing-profiles', input);
}
export function updateProcessingProfile(id: string, input: ProcessingProfileInput): Promise<ProcessingProfile> {
  return apiClient.put<ProcessingProfile>(`/api/admin/processing-profiles/${encodeURIComponent(id)}`, input);
}
export function deleteProcessingProfile(id: string, reassignTo?: string): Promise<{ ok: boolean; moved: number }> {
  return apiClient.delete<{ ok: boolean; moved: number }>(`/api/admin/processing-profiles/${encodeURIComponent(id)}`, { query: reassignTo ? { reassignTo } : undefined });
}
