/**
 * Kiro quota data layer. Values come from the proxy's cached getUsageLimits snapshot.
 */

import type { TFunction } from 'i18next';
import type { AuthFileItem, KiroQuotaState, KiroQuotaStatus } from '@/types';
import { authFilesApi } from '@/services/api';
import { isDisabledAuthFile, isKiroFile } from '@/utils/quota';
import { parseTimestampMs } from '@/utils/timestamp';
import type { QuotaProviderData } from '../types';

export type KiroQuotaData = Omit<KiroQuotaState, 'status' | 'error' | 'errorStatus'>;

const KIRO_QUOTA_STATUSES = new Set<KiroQuotaStatus>([
  'available',
  'exhausted',
  'unknown',
  'unavailable',
  'error',
]);

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readText = (record: Record<string, unknown>, key: string): string | null => {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
};

const readFiniteNumber = (record: Record<string, unknown>, key: string): number | null => {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

const readBoolean = (record: Record<string, unknown>, key: string): boolean | null =>
  typeof record[key] === 'boolean' ? (record[key] as boolean) : null;

const readTime = (record: Record<string, unknown>, key: string): number | null => {
  const parsed = parseTimestampMs(record[key]);
  return Number.isFinite(parsed) ? parsed : null;
};

export const parseKiroQuotaData = (value: unknown): KiroQuotaData | null => {
  const record = asRecord(value);
  if (!record) return null;

  const rawStatus = readText(record, 'status')?.toLowerCase() ?? 'unknown';
  const quotaStatus = KIRO_QUOTA_STATUSES.has(rawStatus as KiroQuotaStatus)
    ? (rawStatus as KiroQuotaStatus)
    : 'unknown';

  return {
    quotaStatus,
    source: readText(record, 'source') ?? 'getUsageLimits',
    resourceType: readText(record, 'resource_type'),
    currentUsage: readFiniteNumber(record, 'current_usage'),
    usageLimit: readFiniteNumber(record, 'usage_limit'),
    unit: readText(record, 'unit'),
    currency: readText(record, 'currency'),
    resetAtMs: readTime(record, 'next_reset_at'),
    refreshedAtMs: readTime(record, 'refreshed_at'),
    lastAttemptAtMs: readTime(record, 'last_attempt_at'),
    nextRetryAtMs: readTime(record, 'next_retry_at'),
    subscriptionTitle: readText(record, 'subscription_title'),
    subscriptionType: readText(record, 'subscription_type'),
    subscriptionStatus: readText(record, 'subscription_status'),
    overageStatus: readText(record, 'overage_status'),
    accountAvailable: readBoolean(record, 'account_available'),
    availabilityReason: readText(record, 'availability_reason'),
    refreshError: readText(record, 'refresh_error'),
  };
};

const fetchKiroQuota = async (file: AuthFileItem, t: TFunction): Promise<KiroQuotaData> => {
  const refreshed = await authFilesApi.refreshQuota(file);
  const quota = parseKiroQuotaData(refreshed['kiro_quota']);
  if (!quota) {
    throw new Error(t('kiro_quota.empty_data'));
  }
  return quota;
};

const emptyState = (): KiroQuotaData => ({
  quotaStatus: 'unknown',
  source: 'getUsageLimits',
  resourceType: null,
  currentUsage: null,
  usageLimit: null,
  unit: null,
  currency: null,
  resetAtMs: null,
  refreshedAtMs: null,
  lastAttemptAtMs: null,
  nextRetryAtMs: null,
  subscriptionTitle: null,
  subscriptionType: null,
  subscriptionStatus: null,
  overageStatus: null,
  accountAvailable: null,
  availabilityReason: null,
  refreshError: null,
});

export const KIRO_CONFIG: QuotaProviderData<KiroQuotaState, KiroQuotaData> = {
  type: 'kiro',
  i18nPrefix: 'kiro_quota',
  filterFn: (file) => isKiroFile(file) && !isDisabledAuthFile(file),
  readCachedQuota: (file) => parseKiroQuotaData(file['kiro_quota']),
  fetchQuota: fetchKiroQuota,
  storeSelector: (state) => state.kiroQuota,
  storeSetter: 'setKiroQuota',
  buildLoadingState: () => ({ status: 'loading', ...emptyState() }),
  buildSuccessState: (quota) => ({ status: 'success', ...quota }),
  buildErrorState: (message, status) => ({
    status: 'error',
    ...emptyState(),
    quotaStatus: 'error',
    error: message,
    errorStatus: status,
  }),
};
