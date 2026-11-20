import type { LoyaltyResponseDto } from '@brewlite/api-client';
import { LOYALTY_EARN_STEP_VND, LOYALTY_POINT_VALUE_VND } from '@brewlite/contracts';
import { formatVnd } from '@/i18n/format';
import { getLocale, getT } from '@/i18n/server';
import { LedgerRow } from './LedgerRow';

/** The balance, lifetime total, the rule and the latest movements — each one links to its order. */
export async function PointsSummary({ loyalty }: Readonly<{ loyalty: LoyaltyResponseDto }>) {
  const [{ t }, locale] = await Promise.all([getT('account'), getLocale()]);
  return (
    <section aria-labelledby="points-title" className="flex flex-col gap-2.5 pt-2">
      <h2 id="points-title" className="text-lg font-semibold">
        {t('points.title')}
      </h2>
      {/* Frame Points Summary: the balance big on the secondary tint, the lifetime and the rule under. */}
      <div className="bg-secondary text-secondary-content flex flex-col gap-1.5 rounded-2xl p-5">
        <p className="flex items-baseline gap-2">
          <span className="text-[40px] leading-[48px] font-extrabold tabular-nums">
            {loyalty.balance}
          </span>
          <span className="text-lg font-semibold">
            {t('points.unit', { count: loyalty.balance })}
          </span>
        </p>
        <p className="text-secondary-content/80 text-sm font-medium">
          {t('points.lifetime')} · {loyalty.lifetimeEarned}
        </p>
        <p className="text-secondary-content/80 text-sm">
          {t('points.rule', { step: formatVnd(LOYALTY_EARN_STEP_VND, locale) })}{' '}
          {t('points.value', { value: formatVnd(LOYALTY_POINT_VALUE_VND, locale) })}
        </p>
      </div>
      {loyalty.recent.length === 0 ? (
        <p className="text-base-content/80 text-sm">{t('points.none')}</p>
      ) : (
        <>
          <h3 id="points-recent" className="text-base-content/72 text-sm font-semibold">
            {t('points.recent')}
          </h3>
          <ul aria-labelledby="points-recent" className="flex flex-col gap-2.5">
            {loyalty.recent.map((entry) => (
              <LedgerRow key={`${entry.orderId}-${entry.kind}-${entry.at}`} entry={entry} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
