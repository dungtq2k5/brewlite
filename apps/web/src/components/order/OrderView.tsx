'use client';

import { ChevronLeft, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderResponseDto, PaymentResponseDto } from '@brewlite/api-client';
import { cancelOrder } from '@/actions/orders';
import { formatVnd, localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { useCart } from '@/lib/cart/CartProvider';
import { orderDateParts } from '@/lib/order-date';
import { clockTime } from '@/lib/order/deadline';
import { Alert } from '../Alert';
import { QuoteSummary } from '../checkout/QuoteSummary';
import { InstallInvitation } from '../InstallInvitation';
import { useErrorMessage } from '../useErrorMessage';
import { CancelSheet } from './CancelSheet';
import { Deadline } from './Deadline';
import { OrderTicket } from './OrderTicket';
import { PaymentFrame } from './PaymentFrame';
import { RefundNotice } from './RefundNotice';
import { StatusBadge } from './StatusBadge';
import { Timeline } from './Timeline';
import { Notice } from '../Notice';
import { useOrderStream } from './useOrderStream';

/** Statuses after which the cart that made the order is spent (handoff decision 6). */
const PAID_ON = new Set(['PAID', 'PREPARING', 'READY', 'COMPLETED']);

function messageKey(order: OrderResponseDto): string {
  if (order.status !== 'CANCELLED') return `order.message.${order.status}`;
  if (order.cancelReason === 'CUSTOMER') return 'order.message.CANCELLED_CUSTOMER';
  if (order.cancelReason === 'STAFF') {
    return order.cancelNote
      ? 'order.message.CANCELLED_STAFF'
      : 'order.message.CANCELLED_STAFF_NO_NOTE';
  }
  return 'order.message.CANCELLED_EXPIRED';
}

/**
 * `/orders/[id]`: pay while unpaid, then follow the order to the counter. The server renders the
 * order; this component keeps it fresh (`useOrderStream` re-reads it on every event) and owns what a
 * status *does* on the device — the cart, the tab title, one buzz when it is ready.
 */
export function OrderView({
  order,
  payment,
  hasPayment,
  returned,
}: Readonly<{
  order: OrderResponseDto;
  payment: PaymentResponseDto | null;
  /** From `loadPayment`: false when the order's current payment answers 404. */
  hasPayment: boolean;
  returned: boolean;
}>) {
  const { t, i18n } = useTranslation(['orders', 'menu']);
  const locale = i18n.language as Locale;
  // *Placed today at 14:20* · *Placed yesterday at 08:12* · *Placed 21 Oct at 17:45*.
  const placedLine = (iso: string) => {
    const { day, time } = orderDateParts(iso, locale);
    if (day === 'today') return t('order.placedToday', { time });
    if (day === 'yesterday') return t('order.placedYesterday', { time });
    return t('order.placedOn', { date: day, time });
  };
  const router = useRouter();
  const message = useErrorMessage();
  const { clearIfPlaced } = useCart();
  const { live, reconnecting } = useOrderStream(order.id, order.status);

  const [justConfirmed, setJustConfirmed] = useState(false);
  const [deadlinePassed, setDeadlinePassed] = useState(false);
  const [deadlineNote, setDeadlineNote] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelling, startCancel] = useTransition();
  const onPassed = useCallback(() => setDeadlinePassed(true), []);

  const { status } = order;
  const payable = status === 'PENDING' || status === 'PAYMENT_FAILED';
  const ready = status === 'READY';

  // The cart that made this order is spent once the order is paid (and, for a refunded
  // cancellation, still paid: the money moved).
  useEffect(() => {
    if (PAID_ON.has(status) || (status === 'CANCELLED' && order.paidAt)) clearIfPlaced(order.id);
  }, [status, order.id, order.paidAt, clearIfPlaced]);

  // READY: the tab says so, and the phone buzzes once — at once if the page is in view,
  // otherwise when it next is.
  const buzzed = useRef<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    const previous = document.title;
    document.title = t('order.readyTitle', { no: order.orderNo });
    const buzz = () => {
      if (buzzed.current === order.id) return;
      buzzed.current = order.id;
      navigator.vibrate?.(200);
    };
    if (document.visibilityState === 'visible') buzz();
    const onVisible = () => document.visibilityState === 'visible' && buzz();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.title = previous;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ready, order.id, order.orderNo, t]);

  const confirmCancel = () =>
    startCancel(async () => {
      const result = await cancelOrder(order.id);
      setCancelOpen(false);
      if (!result.ok) {
        setCancelError(
          result.code === 'INVALID_STATE'
            ? t('order.cancel.invalidState')
            : message(result.code, result.details),
        );
      }
      router.refresh();
    });

  const lines = order.lines.map((line) => {
    const toppings = line.toppings.map((tp) => localized(tp.name, locale)).join(', ');
    return {
      key: `${line.productId}|${line.size}|${line.toppings.map((tp) => tp.toppingId).join(',')}`,
      name: localized(line.productName, locale),
      details: [t(`menu:product.size.name.${line.size}`), toppings].filter(Boolean).join(' · '),
      qty: line.qty,
      total: line.lineTotalVnd,
    };
  });

  const title = t(`${messageKey(order)}.title`, { defaultValue: '' });
  const body = t(`${messageKey(order)}.body`, {
    defaultValue: '',
    no: order.orderNo,
    time: order.expiresAt ? clockTime(order.expiresAt) : '',
  });
  // Cancelled messages are one sentence, not a title and a body.
  const sentence = status === 'CANCELLED' ? t(messageKey(order), { note: order.cancelNote }) : '';

  const itemCount = order.lines.reduce((sum, line) => sum + line.qty, 0);
  const cancelledTone = order.cancelReason === 'STAFF' ? 'warning' : 'info';
  const liveRow = (live || reconnecting) && (
    <>
      {live && (
        <span className="text-base-content/72 flex items-center gap-1.5 text-[13px] leading-[18px] font-medium">
          <span aria-hidden className="bg-success size-2 rounded-full" />
          {t('order.live')}
        </span>
      )}
      {reconnecting && (
        <span
          role="status"
          className="text-base-content/72 flex items-center gap-1.5 text-[13px] leading-[18px] font-medium"
        >
          <span aria-hidden className="bg-base-content/40 size-2 rounded-full" />
          {t('order.reconnecting')}
        </span>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/orders"
        className="inline-flex min-h-11 items-center gap-1 self-start text-[15px] leading-[22px] font-medium"
      >
        <ChevronLeft aria-hidden size={20} />
        {t('title')}
      </Link>
      <div className="grid gap-4 lg:grid-cols-[560fr_480fr] lg:items-start lg:gap-20">
        <div className="flex flex-col gap-4 lg:gap-5">
          {/* READY is loud: the whole card is the alert, so assistive tech reads it the moment it
              lands. It replaces the ticket header — only the stream's state stays above it. */}
          {ready ? (
            <>
              {liveRow && <div className="flex justify-center gap-2.5">{liveRow}</div>}
              <section
                role="alert"
                className="bg-success text-success-content flex flex-col items-center gap-3 rounded-[20px] px-4 pt-6 pb-7 text-center"
              >
                <h1 className="text-[26px] leading-[34px] font-extrabold">
                  {t('order.message.READY.title')}
                </h1>
                <OrderTicket orderNo={order.orderNo} size="large" tone="ready" />
                <p data-variable className="self-stretch text-[17px] leading-[26px] font-semibold">
                  {t('order.message.READY.body', { no: order.orderNo })}
                </p>
              </section>
            </>
          ) : (
            <header className="flex flex-col items-center gap-3 py-2 text-center">
              <OrderTicket orderNo={order.orderNo} size="large" />
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <StatusBadge status={status} />
                {liveRow}
              </div>
              <p
                data-variable
                className="text-base-content/72 self-stretch text-[13px] leading-[18px]"
              >
                {placedLine(order.createdAt)}
              </p>
            </header>
          )}

          {/* Unpaid, the deadline and the payment frame say it all (frames 63:1664…2536): the
              heading stays for assistive tech. Cancelled, the one sentence is a filled notice. */}
          {!ready && payable && <h1 className="sr-only">{title}</h1>}
          {status === 'CANCELLED' && (
            <Notice type={cancelledTone}>
              <h1>{sentence}</h1>
            </Notice>
          )}
          {!ready && !payable && status !== 'CANCELLED' && (
            <section className="bg-base-200 rounded-box flex flex-col gap-1 px-4 py-3.5 lg:px-5 lg:py-4">
              <h1 className="text-lg leading-[26px] font-bold lg:text-xl lg:leading-7">{title}</h1>
              {body && (
                <p className="text-base-content/80 text-[15px] leading-[22px] lg:text-base lg:leading-6">
                  {body}
                </p>
              )}
              {status === 'PAID' && order.pointsEarned > 0 && (
                <p className="text-primary flex items-center gap-1.5 pt-1 text-sm leading-5 font-semibold">
                  <Sparkles aria-hidden size={16} />
                  {t('order.points', { count: order.pointsEarned })}
                </p>
              )}
            </section>
          )}

          {/* One polite voice for status changes; READY speaks through its alert instead. */}
          <div role="status" className="sr-only">
            {!ready && title}
            {deadlineNote}
          </div>

          <RefundNotice order={order} />
          {status === 'CANCELLED' && !order.paidAt && order.pointsRedeemed > 0 && (
            <Notice type="success">
              <p role="status">{t('order.pointsReturned', { count: order.pointsRedeemed })}</p>
            </Notice>
          )}
          {cancelError && <Alert type="error">{cancelError}</Alert>}

          {payable && order.expiresAt && (
            <Deadline
              expiresAt={order.expiresAt}
              onPassed={onPassed}
              onAnnounce={setDeadlineNote}
            />
          )}
          {payable && (
            <PaymentFrame
              orderId={order.id}
              orderStatus={status}
              hasPayment={hasPayment}
              payment={payment}
              amountVnd={order.totalVnd}
              returned={returned}
              deadlinePassed={deadlinePassed}
              justConfirmed={justConfirmed}
              onSimulatedSuccess={() => setJustConfirmed(true)}
            />
          )}

          {status === 'COMPLETED' && <InstallInvitation variant="inline" />}
          {!payable && <Timeline history={order.history} />}
        </div>

        <section
          aria-labelledby="order-title"
          className="lg:bg-base-200 flex flex-col gap-2 pt-1 lg:gap-2.5 lg:rounded-[20px] lg:p-6"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="order-title"
              className="text-lg leading-[26px] font-semibold lg:text-xl lg:leading-7"
            >
              {t('order.yourOrder')}
            </h2>
            <span className="text-base-content/72 text-[15px] leading-[22px] font-medium">
              {t('order.items', { count: itemCount })}
              <span className="lg:hidden"> · {formatVnd(order.totalVnd, locale)}</span>
            </span>
          </div>
          <ul className="flex flex-col gap-2">
            {lines.map((line) => (
              <li key={line.key} className="flex gap-2.5 py-1.5 text-[15px] leading-[22px]">
                <span className="text-base-content/72 shrink-0 font-semibold tabular-nums">
                  {line.qty}×
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{line.name}</p>
                  {line.details && (
                    <p className="text-base-content/72 text-[13px] leading-[18px]">
                      {line.details}
                    </p>
                  )}
                </div>
                <span className="font-medium tabular-nums">{formatVnd(line.total, locale)}</span>
              </li>
            ))}
          </ul>
          {order.note && (
            <p className="text-base-content/72 flex gap-1.5 text-sm leading-5">
              <span className="shrink-0 font-semibold">{t('order.note')}:</span>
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
          />
        </section>
      </div>

      {/* Once the deadline has passed there is nothing left to cancel (frame 63:2536). */}
      {payable && !deadlinePassed && (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            setCancelError(null);
            setCancelOpen(true);
          }}
        >
          {t('order.cancel.button')}
        </button>
      )}
      {cancelOpen && (
        <CancelSheet
          orderNo={order.orderNo}
          pending={cancelling}
          onConfirm={confirmCancel}
          onClose={() => setCancelOpen(false)}
        />
      )}
    </div>
  );
}
