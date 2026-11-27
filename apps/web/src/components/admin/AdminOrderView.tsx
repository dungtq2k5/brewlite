'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { AdminOrderDetailResponseDto } from '@brewlite/api-client';
import { formatVnd, localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { orderDateParts } from '@/lib/order-date';
import { clockTime } from '@/lib/order/deadline';
import { QuoteSummary } from '../checkout/QuoteSummary';
import { Notice } from '../Notice';
import { OrderTicket } from '../order/OrderTicket';
import { StatusBadge } from '../order/StatusBadge';

type Order = AdminOrderDetailResponseDto;
const card = 'border-base-300 bg-base-100 rounded-box flex flex-col gap-3 border p-5';
const heading = 'text-lg leading-[26px] font-bold';
const dim = 'text-base-content/72 text-[13px] leading-[18px]';
/**
 * The frame's payment tag on a light tint of its status colour. The words stay ink: the status
 * colour on its own tint falls under 4.5 : 1 (as the stock and promotion badges).
 */
const PAYMENT_TAG: Record<string, string> = {
  SUCCEEDED: 'bg-success/12',
  FAILED: 'bg-error/10',
};
const REFUND_TONE = { PENDING: 'info', REFUNDED: 'success', FAILED: 'error' } as const;

/** Who did it: *Trần Minh Khoa (staff)* linking to the user, or the role alone (and always for payment / system). */
function Actor({ item }: Readonly<{ item: Order['history'][number] }>) {
  const { t } = useTranslation('admin');
  const type = item.actorType;
  if (type === 'PAYMENT' || type === 'SYSTEM') return <>{t(`orders.actor.${type}`)}</>;
  const role = t(`orders.actor.${type}`, { defaultValue: type.toLowerCase() });
  if (!item.actorName) return <>{t(`orders.actorRole.${type}`, { defaultValue: role })}</>;
  const name = item.actorUserId ? (
    <Link href={`/admin/users/${item.actorUserId}`} className="underline">
      {item.actorName}
    </Link>
  ) : (
    item.actorName
  );
  return (
    <>
      {name} ({role})
    </>
  );
}

/**
 * `/admin/orders/[id]` (`105:5835`): two columns, no actions. Left: the ticket and status, timeline,
 * payments, refund. Right: customer, then the items with the note and the totals. Missing peer data
 * (`degraded`) shows as quiet notices where it would be.
 */
export function AdminOrderView({
  order,
  degraded,
}: Readonly<{ order: Order; degraded: { payment: boolean; identity: boolean } }>) {
  const { t, i18n } = useTranslation('admin');
  const { t: o } = useTranslation(['orders', 'menu']);
  const locale = i18n.language as Locale;
  const refund = order.refundStatus as keyof typeof REFUND_TONE;
  const reversed =
    order.status === 'CANCELLED' && order.refundStatus !== 'NONE' && order.pointsEarned > 0;
  const payments = order.payments
    ? [...order.payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : null;
  const { day, time } = orderDateParts(order.createdAt, locale);
  const placed =
    day === 'today'
      ? o('order.placedToday', { time })
      : day === 'yesterday'
        ? o('order.placedYesterday', { time })
        : o('order.placedOn', { date: day, time });
  const itemCount = order.lines.reduce((sum, line) => sum + line.qty, 0);
  const points = [
    order.pointsEarned > 0 &&
      t(reversed ? 'orders.pointsReversed' : 'orders.pointsEarned', { count: order.pointsEarned }),
    order.pointsRedeemed > 0 && t('orders.pointsSpent', { count: order.pointsRedeemed }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/admin/orders"
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm leading-5 font-medium"
      >
        <ChevronLeft aria-hidden size={18} />
        {t('orders.back')}
      </Link>
      <div className="grid gap-6 lg:grid-cols-[556fr_380fr] lg:items-start">
        <div className="flex flex-col gap-4">
          <section className={card}>
            <header className="flex flex-col items-center gap-3 py-2 text-center">
              <OrderTicket orderNo={order.orderNo} size="large" />
              <StatusBadge status={order.status} />
              <p className={dim}>{t('orders.placedPickup', { placed })}</p>
            </header>
          </section>

          <section className={card} aria-labelledby="tl">
            <div className="flex flex-col gap-0.5">
              <h2 id="tl" className={heading}>
                {t('orders.timeline')}
              </h2>
              <p className={dim}>{t('orders.timelineHint')}</p>
            </div>
            {degraded.identity && (
              <p className="bg-base-200 rounded-box px-3 py-2 text-sm" role="status">
                {t('orders.degradedNames')}
              </p>
            )}
            <ol>
              {order.history.map((item, index) => {
                const current = index === order.history.length - 1;
                const status = o(`order.timeline.status.${item.toStatus}`);
                return (
                  <li key={`${item.toStatus}-${item.createdAt}`} className="flex gap-3">
                    <span aria-hidden className="flex w-4 shrink-0 flex-col items-center">
                      <span
                        className={`shrink-0 rounded-full ${current ? 'bg-primary border-secondary size-3.5 border-[3px]' : 'bg-base-300 mt-1 size-2.5'}`}
                      />
                      {!current && <span className="bg-base-300 w-0.5 flex-1" />}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5 pb-4">
                      <p
                        className={`text-[15px] leading-[22px] ${current ? 'font-bold' : 'font-semibold'}`}
                      >
                        {item.toStatus === 'CANCELLED' && item.note
                          ? t('orders.withNote', { status, note: item.note })
                          : status}
                      </p>
                      <p className={`${dim} tabular-nums`}>
                        {clockTime(item.createdAt)} · <Actor item={item} />
                      </p>
                      {item.toStatus === 'PAYMENT_FAILED' && item.note && (
                        <p className={dim}>{item.note}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className={card} aria-labelledby="pay">
            <div className="flex flex-col gap-0.5">
              <h2 id="pay" className={heading}>
                {t('orders.payments')}
              </h2>
              <p className={dim}>{t('orders.paymentsHint')}</p>
            </div>
            {payments === null ? (
              <p className="bg-base-200 rounded-box px-3 py-2 text-sm" role="status">
                {t('orders.degradedPayments')}
              </p>
            ) : payments.length === 0 ? (
              <p>{t('orders.noPayments')}</p>
            ) : (
              <ul>
                {payments.map((p) => (
                  <li
                    key={p.id}
                    className="border-base-300 flex items-center gap-4 border-t py-3 first:border-t-0"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] leading-[22px] font-semibold">
                        {t(`orders.provider.${p.provider}`)}
                      </span>
                      <span className={dim}>{p.method ?? t('orders.methodUnknown')}</span>
                    </span>
                    <span
                      className={`rounded-selector inline-flex items-center gap-1.5 py-1 pr-3 pl-2.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap ${PAYMENT_TAG[p.status] ?? 'bg-base-200'}`}
                    >
                      <span aria-hidden className="size-2 rounded-full bg-current" />
                      {t(`orders.payment.${p.status}`)}
                    </span>
                    <span className="flex flex-col items-end gap-0.5">
                      <span className="text-[15px] leading-[22px] font-semibold tabular-nums">
                        {formatVnd(p.amountVnd, locale)}
                      </span>
                      <span className={`${dim} tabular-nums`}>{clockTime(p.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {order.status === 'CANCELLED' && order.paidAt && refund in REFUND_TONE && (
            <section className={card} aria-labelledby="rf">
              <h2 id="rf" className={heading}>
                {t('orders.refundTitle')}
              </h2>
              <Notice type={REFUND_TONE[refund]}>
                {t(`orders.refundNote.${refund}`, {
                  amount: formatVnd(order.totalVnd, locale),
                  no: order.orderNo,
                })}
              </Notice>
            </section>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <section className={card} aria-labelledby="cu">
            <h2 id="cu" className={heading}>
              {t('orders.customer')}
            </h2>
            <Link
              href={`/admin/users/${order.userId}`}
              className="text-primary self-start leading-6 font-semibold underline"
            >
              {order.customerName ?? t('orders.customerFallback')}
            </Link>
          </section>

          <section className={card} aria-labelledby="it">
            <div className="flex flex-col gap-0.5">
              <h2 id="it" className={heading}>
                {t('orders.items')}
              </h2>
              <p className={dim}>{o('order.items', { count: itemCount })}</p>
            </div>
            <ul className="flex flex-col gap-3">
              {order.lines.map((l, i) => {
                const details = [
                  o(`menu:product.size.name.${l.size}`),
                  l.toppings.map((x) => localized(x.name, locale)).join(', '),
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <li key={`${l.productId}-${i}`} className="flex gap-2 text-sm leading-5">
                    <span className="text-base-content/72 shrink-0 font-semibold tabular-nums">
                      {l.qty}×
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">
                        {localized(l.productName, locale)}
                      </span>
                      <span className="text-base-content/72 block text-xs leading-4">
                        {details}
                      </span>
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatVnd(l.lineTotalVnd, locale)}
                    </span>
                  </li>
                );
              })}
            </ul>
            {order.note && (
              <p className={`${dim} flex gap-1.5`}>
                <span className="shrink-0 font-semibold">{o('order.note')}:</span>
                {order.note}
              </p>
            )}
            <QuoteSummary
              subtotalVnd={order.subtotalVnd}
              promoCode={order.promoCode}
              promoDiscountVnd={order.promoDiscountVnd}
              pointsRedeemed={order.pointsRedeemed}
              pointsDiscountVnd={order.pointsDiscountVnd}
              totalVnd={order.totalVnd}
              note={points || undefined}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
