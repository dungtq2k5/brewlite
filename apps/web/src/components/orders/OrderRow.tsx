import Link from 'next/link';
import type { OrderResponseDto } from '@brewlite/api-client';
import { formatVnd, localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { formatOrderDate } from '@/lib/order-date';
import { OrderTicket } from '../order/OrderTicket';
import { StatusBadge } from '../order/StatusBadge';

/** *Cà phê sữa đá ×2, Croissant* — names in the viewer's language, `×N` only when more than one. */
const summary = (order: OrderResponseDto, locale: Locale) =>
  order.lines
    .map((l) => `${localized(l.productName, locale)}${l.qty > 1 ? ` ×${l.qty}` : ''}`)
    .join(', ');

/**
 * One past order. A link (never prefetched — a list of twenty must not read twenty orders), with
 * the ticket, when and how much on top; what and where it stands below (frame Order Row). Named by what it shows — the ticket's
 * *Order 1042*, then the facts — so its name contains its visible text (WCAG 2.5.3).
 */
export function OrderRow({ order, locale }: Readonly<{ order: OrderResponseDto; locale: Locale }>) {
  return (
    <li>
      <Link
        href={`/orders/${order.id}`}
        prefetch={false}
        className="border-base-300 rounded-box flex flex-col gap-2.5 border p-3"
      >
        <div className="flex items-center gap-3">
          <OrderTicket orderNo={order.orderNo} size="small" align="start" />
          <span
            data-variable
            className="text-base-content/72 min-w-0 flex-1 text-[13px] leading-[18px]"
          >
            {formatOrderDate(order.createdAt, locale)}
          </span>
          <span className="text-[15px] leading-[22px] font-bold tabular-nums">
            {formatVnd(order.totalVnd, locale)}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-sm leading-5 font-medium">
            {summary(order, locale)}
          </p>
          <StatusBadge status={order.status} />
        </div>
      </Link>
    </li>
  );
}
