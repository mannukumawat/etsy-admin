import { apiClient } from './client';

export interface ShippingProfile {
  id: string;
  name: string;
  isDefault: boolean;
  zoneCount: number;
  /** "IN, US, GB +3" */
  regions: string;
  /** Active products using the profile (products without a profile count toward the default). */
  activeListings: number;
  productCount: number;
}

export interface ShippingProfileInput {
  name: string;
  isDefault: boolean;
}

export async function fetchShippingProfiles(signal?: AbortSignal): Promise<ShippingProfile[]> {
  const { items } = await apiClient.get<{ items: ShippingProfile[] }>('/api/admin/shipping-profiles', { signal });
  return items;
}
export function createShippingProfile(input: ShippingProfileInput): Promise<ShippingProfile> {
  return apiClient.post<ShippingProfile>('/api/admin/shipping-profiles', input);
}
export function updateShippingProfile(id: string, input: ShippingProfileInput): Promise<ShippingProfile> {
  return apiClient.put<ShippingProfile>(`/api/admin/shipping-profiles/${encodeURIComponent(id)}`, input);
}
export function deleteShippingProfile(id: string): Promise<{ ok: boolean }> {
  return apiClient.delete<{ ok: boolean }>(`/api/admin/shipping-profiles/${encodeURIComponent(id)}`);
}
