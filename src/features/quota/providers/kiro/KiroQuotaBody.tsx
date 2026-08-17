/** Kiro quota rendering: real getUsageLimits counts, status, and refresh timestamps. */

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { KiroQuotaState } from '@/types';
import { buildResetDisplay, formatInstantShort } from '@/utils/quota';
import { useNow } from '@/hooks/useNow';
import { QuotaMeter } from '../../components/QuotaMeter';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import { KIRO_AGENTIC_ROW_ID, collectQuotaRowInstants, pickUrgentRowId } from '../../resetSchedule';
import type { QuotaBodyProps } from '../../types';

const formatCount = (value: number, locale?: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);

const formatAmount = (value: number, suffix: string | null, locale?: string): string => {
  const amount = formatCount(value, locale);
  return suffix ? `${amount} ${suffix}` : amount;
};

export function KiroQuotaBody({ quota, classes }: QuotaBodyProps<KiroQuotaState>) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const locale = i18n.resolvedLanguage;
  const soon = useMemo(
    () => pickUrgentRowId(collectQuotaRowInstants('kiro', quota), now) === KIRO_AGENTIC_ROW_ID,
    [quota, now]
  );

  const suffix = quota.unit || quota.currency;
  const used = quota.currentUsage;
  const limit = quota.usageLimit;
  const hasUsed = used !== null;
  const hasLimit = limit !== null;
  const remainingPercent =
    hasUsed && hasLimit && limit > 0
      ? Math.max(0, Math.min(100, ((limit - used) / limit) * 100))
      : null;
  const usageLabel =
    hasUsed && hasLimit
      ? t('kiro_quota.used_of_limit', {
          used: formatAmount(used, suffix, locale),
          limit: formatAmount(limit, suffix, locale),
        })
      : hasUsed
        ? t('kiro_quota.used_only', { used: formatAmount(used, suffix, locale) })
        : hasLimit
          ? t('kiro_quota.limit_only', { limit: formatAmount(limit, suffix, locale) })
          : null;

  const resetDisplay = buildResetDisplay(null, quota.resetAtMs, now, locale);
  const refreshedAt = quota.refreshedAtMs === null ? null : formatInstantShort(quota.refreshedAtMs);
  const lastAttemptAt =
    quota.lastAttemptAtMs === null ? null : formatInstantShort(quota.lastAttemptAtMs);
  const retryDisplay = buildResetDisplay(null, quota.nextRetryAtMs, now, locale);

  const statusKey = `kiro_quota.status_${quota.quotaStatus}`;
  const statusDetail =
    quota.refreshError ||
    quota.availabilityReason ||
    (quota.quotaStatus === 'unknown' ? t('kiro_quota.unknown_detail') : '');

  return (
    <>
      <div className={classes.codexPlan}>
        {quota.subscriptionTitle && (
          <span className={classes.codexPlanItem}>
            <span className={classes.codexPlanLabel}>{t('kiro_quota.plan_label')}</span>
            <span className={classes.codexPlanValue}>{quota.subscriptionTitle}</span>
          </span>
        )}
        <span className={classes.codexPlanItem}>
          <span className={classes.codexPlanLabel}>{t('kiro_quota.status_label')}</span>
          <span className={classes.codexPlanValue}>{t(statusKey)}</span>
        </span>
        <span className={classes.codexPlanItem}>
          <span className={classes.codexPlanLabel}>{t('kiro_quota.updated_label')}</span>
          <span className={classes.codexPlanValue}>
            {refreshedAt ?? t('kiro_quota.updated_unknown')}
          </span>
        </span>
      </div>

      {usageLabel && (
        <div
          className={classes.quotaRow}
          title={soon ? t('quota_management.soonest_row_hint') : undefined}
        >
          <div className={classes.quotaRowHeader}>
            <span className={classes.quotaModel}>
              {quota.resourceType || t('kiro_quota.agentic_usage')}
            </span>
            <div className={classes.quotaMeta}>
              <span className={classes.quotaPercent}>{usageLabel}</span>
              {resetDisplay && (
                <QuotaResetLabel display={resetDisplay} classes={classes} soon={soon} />
              )}
            </div>
          </div>
          <QuotaMeter percent={remainingPercent} classes={classes} index={0} />
        </div>
      )}

      {statusDetail && <div className={classes.quotaMessage}>{statusDetail}</div>}
      {quota.quotaStatus === 'error' && lastAttemptAt && (
        <div className={classes.quotaMessage}>
          {t('kiro_quota.last_attempt', { time: lastAttemptAt })}
        </div>
      )}
      {retryDisplay && quota.accountAvailable === false && (
        <div className={classes.quotaMessage}>
          {t('kiro_quota.retry_at', { time: retryDisplay.absolute })}
        </div>
      )}
      {!usageLabel && !statusDetail && (
        <div className={classes.quotaMessage}>{t('kiro_quota.empty_data')}</div>
      )}
    </>
  );
}
