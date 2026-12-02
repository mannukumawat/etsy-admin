import type { CurrencySettings, ShippingSettings, StoreSettings, TaxSettings } from '@/types';
import { apiClient } from './client';
import type { SettingsResponse } from './types';

// Owner-only settings endpoints. One GET combines all five sections; each PUT replaces exactly one,
// matching the five separate admin settings pages.

export function fetchSettings(signal?: AbortSignal): Promise<SettingsResponse> {
  return apiClient.get<SettingsResponse>('/api/admin/settings', { signal });
}

export function updateStoreSettings(input: Omit<StoreSettings, 'updatedAt'>): Promise<SettingsResponse> {
  return apiClient.put<SettingsResponse>('/api/admin/settings/store', input);
}

export function updateShippingSettings(input: Omit<ShippingSettings, 'updatedAt'>): Promise<SettingsResponse> {
  return apiClient.put<SettingsResponse>('/api/admin/settings/shipping', input);
}

export function updateTaxSettings(input: Omit<TaxSettings, 'updatedAt'>): Promise<SettingsResponse> {
  return apiClient.put<SettingsResponse>('/api/admin/settings/tax', input);
}

export function updateCurrencySettings(input: Pick<CurrencySettings, 'currencies'>): Promise<SettingsResponse> {
  return apiClient.put<SettingsResponse>('/api/admin/settings/currencies', input);
}


/** Fetches live exchange rates now for every currency set to "Live". */
export function refreshCurrencyRates(): Promise<SettingsResponse> {
  return apiClient.post<SettingsResponse>('/api/admin/settings/currencies/refresh', {});
}

export interface LangItem { code: string; name: string; enabled: boolean; position: number; }
export interface RegionItem { code: string; name: string; languageCode: string; currency: string; enabled: boolean; position: number; }
export interface LocaleItem { regionCode: string; regionName: string; langCode: string; langName: string; currency: string; enabled: boolean; position: number; }

export function fetchLanguages(): Promise<LangItem[]> {
  return apiClient.get<LangItem[]>('/api/admin/settings/languages');
}

export function saveLanguages(items: LangItem[]): Promise<LangItem[]> {
  return apiClient.put<LangItem[]>('/api/admin/settings/languages', items);
}

export function fetchRegions(): Promise<RegionItem[]> {
  return apiClient.get<RegionItem[]>('/api/admin/settings/regions');
}

export function saveRegions(items: RegionItem[]): Promise<RegionItem[]> {
  return apiClient.put<RegionItem[]>('/api/admin/settings/regions', items);
}

export function fetchLocales(): Promise<LocaleItem[]> {
  return apiClient.get<LocaleItem[]>('/api/admin/settings/locales');
}

export function saveLocales(items: LocaleItem[]): Promise<LocaleItem[]> {
  return apiClient.put<LocaleItem[]>('/api/admin/settings/locales', items);
}
