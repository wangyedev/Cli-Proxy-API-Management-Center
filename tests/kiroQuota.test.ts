import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '@/i18n';
import { KiroQuotaBody } from '@/features/quota/providers/kiro/KiroQuotaBody';
import { parseKiroQuotaData } from '@/features/quota/providers/kiro/data';
import { hydrateCachedQuota } from '@/features/quota/providers';
import { QUOTA_CLASS_KEYS, bindQuotaClasses } from '@/features/quota/types';
import { normalizeAuthFilesResponse } from '@/services/api/authFiles';
import { useQuotaStore } from '@/stores';
import type { KiroQuotaState } from '@/types';

const classes = bindQuotaClasses(
  Object.fromEntries(QUOTA_CLASS_KEYS.map((key) => [key, key])),
  'test-host'
);

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  useQuotaStore.getState().clearQuotaCache();
});

describe('parseKiroQuotaData', () => {
  test('preserves only reliable upstream usage and quota fields, including zero', () => {
    const parsed = parseKiroQuotaData({
      status: 'available',
      source: 'getUsageLimits',
      resource_type: 'AGENTIC_REQUEST',
      current_usage: 0,
      usage_limit: 100,
      unit: 'requests',
      refreshed_at: '2026-08-17T02:00:00Z',
      next_reset_at: '2026-09-01T00:00:00Z',
      account_available: true,
      unexpected_secret: 'must-not-be-read',
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.currentUsage).toBe(0);
    expect(parsed?.usageLimit).toBe(100);
    expect(parsed?.accountAvailable).toBe(true);
    expect(parsed?.refreshedAtMs).toBe(Date.parse('2026-08-17T02:00:00Z'));
    expect(parsed).not.toHaveProperty('unexpected_secret');
  });

  test('keeps absent or invalid numeric fields unknown instead of estimating them', () => {
    const parsed = parseKiroQuotaData({
      status: 'unknown',
      current_usage: '42',
      account_available: true,
    });

    expect(parsed?.currentUsage).toBeNull();
    expect(parsed?.usageLimit).toBeNull();
    expect(parsed?.quotaStatus).toBe('unknown');
  });
});

describe('hydrateCachedQuota', () => {
  test('restores persisted Kiro quota after the in-memory store is recreated', () => {
    const files = normalizeAuthFilesResponse({
      files: [
        {
          name: 'kiro.json',
          type: 'kiro',
          kiro_quota: {
            status: 'available',
            source: 'getUsageLimits',
            current_usage: 42,
            usage_limit: 100,
            refreshed_at: '2026-08-17T02:00:00Z',
            account_available: true,
          },
        },
      ],
    }).files;
    hydrateCachedQuota(files);

    const restored = useQuotaStore.getState().kiroQuota['kiro.json'];
    expect(restored?.status).toBe('success');
    expect(restored?.currentUsage).toBe(42);
    expect(restored?.usageLimit).toBe(100);
    expect(restored?.refreshedAtMs).toBe(Date.parse('2026-08-17T02:00:00Z'));
  });

  test('does not replace a quota state already loaded in the current session', () => {
    const liveState: KiroQuotaState = {
      status: 'success',
      quotaStatus: 'available',
      source: 'getUsageLimits',
      resourceType: 'AGENTIC_REQUEST',
      currentUsage: 75,
      usageLimit: 100,
      unit: 'requests',
      currency: null,
      resetAtMs: null,
      refreshedAtMs: Date.parse('2026-08-17T03:00:00Z'),
      lastAttemptAtMs: null,
      nextRetryAtMs: null,
      subscriptionTitle: null,
      subscriptionType: null,
      subscriptionStatus: null,
      overageStatus: null,
      accountAvailable: true,
      availabilityReason: null,
      refreshError: null,
    };
    useQuotaStore.getState().setKiroQuota({ 'kiro.json': liveState });

    hydrateCachedQuota([
      {
        name: 'kiro.json',
        type: 'kiro',
        kiro_quota: {
          status: 'available',
          current_usage: 42,
          usage_limit: 100,
          refreshed_at: '2026-08-17T02:00:00Z',
        },
      },
    ]);

    expect(useQuotaStore.getState().kiroQuota['kiro.json']).toBe(liveState);
  });
});

describe('KiroQuotaBody', () => {
  const base: KiroQuotaState = {
    status: 'success',
    quotaStatus: 'available',
    source: 'getUsageLimits',
    resourceType: 'AGENTIC_REQUEST',
    currentUsage: 42,
    usageLimit: 100,
    unit: 'requests',
    currency: null,
    resetAtMs: null,
    refreshedAtMs: Date.parse('2026-08-17T02:00:00Z'),
    lastAttemptAtMs: null,
    nextRetryAtMs: null,
    subscriptionTitle: 'Kiro Pro',
    subscriptionType: null,
    subscriptionStatus: null,
    overageStatus: null,
    accountAvailable: true,
    availabilityReason: null,
    refreshError: null,
  };

  test('shows real used and total quota with account and refresh state', () => {
    const markup = renderToStaticMarkup(createElement(KiroQuotaBody, { quota: base, classes }));

    expect(markup).toContain('Used 42 requests / 100 requests');
    expect(markup).toContain('Available');
    expect(markup).toContain('Kiro Pro');
    expect(markup).toContain('AGENTIC_REQUEST');
  });

  test('shows an explicit unknown state without inventing usage values', () => {
    const quota: KiroQuotaState = {
      ...base,
      quotaStatus: 'unknown',
      currentUsage: null,
      usageLimit: null,
      refreshedAtMs: null,
    };
    const markup = renderToStaticMarkup(createElement(KiroQuotaBody, { quota, classes }));

    expect(markup).toContain('Quota unknown');
    expect(markup).toContain('did not return both current usage and quota limit');
    expect(markup).not.toContain('Used 0');
  });

  test('surfaces refresh failures and the last attempt time', () => {
    const quota: KiroQuotaState = {
      ...base,
      quotaStatus: 'error',
      currentUsage: null,
      usageLimit: null,
      refreshedAtMs: null,
      lastAttemptAtMs: Date.parse('2026-08-17T03:00:00Z'),
      refreshError: 'upstream unavailable',
      accountAvailable: null,
    };
    const markup = renderToStaticMarkup(createElement(KiroQuotaBody, { quota, classes }));

    expect(markup).toContain('Refresh failed');
    expect(markup).toContain('upstream unavailable');
    expect(markup).toContain('Last refresh attempt');
  });
});
