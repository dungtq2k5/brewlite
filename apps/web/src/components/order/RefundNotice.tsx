import type { OrderResponseDto } from '@brewlite/api-client';
import { useTranslation } from 'react-i18next';
import { formatVnd } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { Notice } from '../Notice';

const TYPE = { PENDING: 'info', REFUNDED: 'success', FAILED: 'error' } as const;

/** Shown for a cancelled order that was paid: the refund is always the whole total (rdm-spec P-2). */
export function RefundNotice({ order }: Readonly<{ order: OrderResponseDto }>) {
  const { t, i18n } = useTranslation('orders');
  const status = order.refundStatus as keyof typeof TYPE;
  if (order.status !== 'CANCELLED' || !order.paidAt || !(status in TYPE)) return null;
  return (
    <Notice type={TYPE[status]}>
      {/* The roles `Alert` gave it: errors interrupt, the rest is polite. */}
      <p role={status === 'FAILED' ? 'alert' : 'status'}>
        {t(`order.refund.${status}`, {
          amount: formatVnd(order.totalVnd, i18n.language as Locale),
          no: `#${order.orderNo}`,
        })}
        {/* The points spent come back whole with any paid cancel (ADR 0035). */}
        {order.pointsRedeemed > 0 && ` ${t('order.pointsBack', { count: order.pointsRedeemed })}`}
      </p>
    </Notice>
  );
}
