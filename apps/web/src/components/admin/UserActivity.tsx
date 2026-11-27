'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type {
  AdminOrderListItemResponseDto,
  LoyaltyResponseDto,
  StaffStatsResponseDto,
} from '@brewlite/api-client';
import { LOYALTY_EARN_STEP_VND, LOYALTY_POINT_VALUE_VND } from '@brewlite/contracts';
import { formatVnd } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { formatOrderDate } from '@/lib/order-date';
import { OrderTicket } from '../order/OrderTicket';
import { StatusBadge } from '../order/StatusBadge';

const LEDGER = {
  EARN: 'points.earned',
  EARN_REVERSED: 'points.reversed',
  REDEEM: 'points.redeemed',
  REDEEM_RETURNED: 'points.returned',
} as const;
const card = 'border-base-300 bg-base-100 rounded-box flex flex-col gap-3.5 border p-6';

/**
 * A customer's balance, lifetime total and latest movements (`104:4245`): the account page's
 * beige summary and ledger words, each row opening the order in admin.
 */
export function UserPoints({ loyalty }: Readonly<{ loyalty: LoyaltyResponseDto }>) {
  const { t, i18n } = useTranslation('admin');
  const { t: a } = useTranslation('account');
  const locale = i18n.language as Locale;
  return (
    <section aria-labelledby="points-title" className={card}>
      <h2 id="points-title" className="text-xl font-bold">
        {t('users.detail.points')}
      </h2>
      <div className="bg-secondary text-secondary-content rounded-box flex max-w-[358px] flex-col gap-1.5 p-5">
        <p className="flex items-baseline gap-2">
          <span className="text-[40px] leading-[48px] font-extrabold tabular-nums">
            {loyalty.balance}
          </span>{' '}
          {/* The space keeps the text "120 points" whole for find-in-page and tests. */}
          <span className="text-lg font-semibold">
            {a('points.unit', { count: loyalty.balance })}
          </span>
        </p>
        <p className="text-secondary-content/80 text-sm font-medium">
          {a('points.lifetime')} · {loyalty.lifetimeEarned}
        </p>
        <p className="text-secondary-content/80 text-sm">
          {a('points.rule', { step: formatVnd(LOYALTY_EARN_STEP_VND, locale) })}
          <br />
          {a('points.value', { value: formatVnd(LOYALTY_POINT_VALUE_VND, locale) })}
        </p>
      </div>
      {loyalty.recent.length === 0 ? (
        <p>{t('users.detail.noPoints')}</p>
      ) : (
        <ul>
          {loyalty.recent.map((entry) => (
            <li key={`${entry.orderId}-${entry.kind}-${entry.at}`}>
              <Link
                href={`/admin/orders/${entry.orderId}`}
                className="flex min-h-11 items-center justify-between gap-3 py-2.5"
              >
                {/* The order number and the time vary run to run: a mask hook as wide as the row. */}
                <span data-variable className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] leading-[22px] font-medium underline">
                    {a(LEDGER[entry.kind], { no: entry.orderNo })}
                  </span>
                  <span className="text-base-content/72 text-[13px] leading-[18px]">
                    {formatOrderDate(entry.at, locale)}
                  </span>
                </span>
                {/* A minus is muted, not red — as on the account page. */}
                <span
                  className={`font-bold tabular-nums ${entry.points < 0 ? 'text-base-content/72' : 'text-success'}`}
                >
                  {entry.points < 0 ? `\u2212${-entry.points}` : `+${entry.points}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The latest three orders — ticket, time, status, total — and a link to all of them. */
export function UserOrders({
  orders,
  userId,
}: Readonly<{ orders: AdminOrderListItemResponseDto[]; userId: string }>) {
  const { t, i18n } = useTranslation('admin');
  const locale = i18n.language as Locale;
  return (
    <section aria-labelledby="orders-title" className={card}>
      <h2 id="orders-title" className="text-xl font-bold">
        {t('users.detail.orders')}
      </h2>
      {orders.length === 0 ? (
        <p>{t('users.detail.noOrders')}</p>
      ) : (
        <ul>
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/admin/orders/${o.id}`}
                className="flex min-h-11 flex-wrap items-center gap-4 py-1.5"
              >
                <OrderTicket orderNo={o.orderNo} size="small" align="start" />
                {/* The time varies run to run: a mask hook as wide as the space left. */}
                <span data-variable className="text-base-content/72 min-w-0 flex-1 text-sm">
                  {formatOrderDate(o.createdAt, locale)}
                </span>
                <StatusBadge status={o.status} />
                <span className="text-[15px] leading-[22px] font-semibold tabular-nums">
                  {formatVnd(o.totalVnd, locale)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`/admin/orders?userId=${userId}`}
        className="text-primary self-start text-sm font-semibold underline"
      >
        {t('users.detail.seeAll')}
      </Link>
    </section>
  );
}

/** What a staff member or admin did at the counter in the chosen range. */
export function CounterTiles({ stats }: Readonly<{ stats: StaffStatsResponseDto }>) {
  const { t } = useTranslation('admin');
  const tiles = [
    ['handled', stats.ordersHandled],
    ['started', stats.transitions.PREPARING],
    ['ready', stats.transitions.READY],
    ['collected', stats.transitions.COMPLETED],
    ['cancelled', stats.transitions.CANCELLED],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {/* The number on top (`104:4502`); the term stays first in the markup. The first tile is beige. */}
      {tiles.map(([key, value], i) => (
        <div
          key={key}
          className={`flex flex-col-reverse gap-0.5 rounded-[14px] px-4 py-3.5 ${i === 0 ? 'bg-secondary text-secondary-content' : 'bg-base-200'}`}
        >
          <dt className="text-[13px] leading-[18px] font-medium opacity-80">
            {t(`users.detail.${key}`)}
          </dt>
          <dd data-variable className="text-[28px] leading-[34px] font-extrabold tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
