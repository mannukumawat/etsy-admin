import { apiClient } from './client';

export interface AdminWalletTransaction {
  id: string;
  customerId: string;
  type: string;
  amountMinor: number;
  balanceAfter: number;
  reference: string;
  orderId: string | null;
  topupId: string | null;
  note: string | null;
  createdAt: string;
}

export interface AdminWalletTransactionList {
  items: AdminWalletTransaction[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface AdminWalletCustomer {
  customerId: string;
  balanceMinor: number;
  transactions: AdminWalletTransactionList;
}

export interface AdminWalletTopup {
  id: string;
  amountMinor: number;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWalletTopupList {
  items: AdminWalletTopup[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export function fetchCustomerWallet(customerId: string, page = 1, signal?: AbortSignal): Promise<AdminWalletCustomer> {
  return apiClient.get<AdminWalletCustomer>(`/api/admin/wallet/customers/${encodeURIComponent(customerId)}`, { query: { page }, signal });
}

export function fetchCustomerTopups(customerId: string, page = 1, signal?: AbortSignal): Promise<AdminWalletTopupList> {
  return apiClient.get<AdminWalletTopupList>(`/api/admin/wallet/topups/${encodeURIComponent(customerId)}`, { query: { page }, signal });
}

/** M-O7: owner wallet adjustment (credit/debit with a reason). Recorded as an
 *  `admin-adjust:` ledger row + audit-log entry; NOT a Razorpay top-up. */
export function adjustCustomerWallet(
  customerId: string,
  input: { direction: 'credit' | 'debit'; amountMinor: number; note: string },
): Promise<{ customerId: string; balanceMinor: number; txId: string; reference: string }> {
  return apiClient.post<{ customerId: string; balanceMinor: number; txId: string; reference: string }>(
    `/api/admin/wallet/customers/${encodeURIComponent(customerId)}/adjust`,
    input,
  );
}
