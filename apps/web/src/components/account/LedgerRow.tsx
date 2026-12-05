import Link from 'next/link';
import type { LoyaltyResponseDto } from '@brewlite/api-client';
import { getLocale, getT } from '@/i18n/server';
import { formatOrderDate } from '@/lib/order-date';

const KEY = {
  EARN: 'points.earned',
  EARN_REVERSED: 'points.reversed',
  REDEEM: 'points.redeemed',
  REDEEM_RETURNED: 'points.returned',
} as const;

/** One movement of the ledger: what happened on which order, when, and how many points. */
export async function LedgerRow({
  entry,
}: Readonly<{ entry: LoyaltyResponseDto['recent'][number] }>) {
  const [{ t }, locale] = await Promise.all([getT('account'), getLocale()]);
  return (
    <li>
      <Link
        href={`/orders/${entry.orderId}`}
        prefetch={false}
        className="flex items-center justify-between gap-3 py-2.5"
      >
        {/* The mask hook is the whole text column — as wide as the row, whatever the number and date. */}
        <span data-variable className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] leading-[22px] font-medium underline">
            {t(KEY[entry.kind], { no: entry.orderNo })}
          </span>
          <span className="text-base-content/72 text-[13px] leading-[18px]">
            {formatOrderDate(entry.at, locale)}
          </span>
        </span>
        <span
          className={`font-bold tabular-nums ${
            // A minus — spent or reversed — is muted, not red (D06 decision 7; the frames mute both).
            // /60 fell below 4.5:1.
            entry.points < 0 ? 'text-base-content/72' : 'text-success'
          }`}
        >
          {entry.points < 0 ? `\u2212${-entry.points}` : `+${entry.points}`}
        </span>
      </Link>
    </li>
  );
}
