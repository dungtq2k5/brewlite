'use client';

import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatVnd } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';

/**
 * Subtotal, promo, points, total — the server's numbers (a quote, or a placed order's). With `null`
 * amounts nothing is priced and the summary says so; `pointsEarnable` is shown only at checkout.
 */
export function QuoteSummary({
  subtotalVnd,
  promoCode,
  promoDiscountVnd,
  pointsRedeemed = 0,
  pointsDiscountVnd = 0,
  totalVnd,
  pointsEarnable,
  showPoints = false,
  note,
}: Readonly<{
  subtotalVnd: number | null;
  promoCode: string | null;
  promoDiscountVnd: number;
  pointsRedeemed?: number;
  pointsDiscountVnd?: number;
  totalVnd: number | null;
  pointsEarnable?: number | null;
  showPoints?: boolean;
  /** A placed order's points line (admin: *21 points earned*), in place of the checkout's. */
  note?: string;
}>) {
  const { t, i18n } = useTranslation('checkout');
  const locale = i18n.language as Locale;
  const money = (amount: number | null) =>
    amount === null ? t('summary.unpriced') : formatVnd(amount, locale);

  return (
    <div className="border-base-300 bg-base-100 rounded-box border p-4">
      <dl className="flex flex-col gap-2.5 text-[15px] leading-[22px]">
        <div className="flex justify-between gap-2">
          <dt>{t('summary.subtotal')}</dt>
          <dd className="font-medium tabular-nums">{money(subtotalVnd)}</dd>
        </div>
        {promoDiscountVnd > 0 && promoCode && (
          <div className="text-success flex justify-between gap-2">
            <dt>{t('summary.promo', { code: promoCode })}</dt>
            <dd className="font-semibold tabular-nums">−{formatVnd(promoDiscountVnd, locale)}</dd>
          </div>
        )}
        {pointsRedeemed > 0 && (
          <div className="text-primary flex justify-between gap-2">
            <dt>{t('summary.points', { count: pointsRedeemed })}</dt>
            <dd className="font-semibold tabular-nums">−{formatVnd(pointsDiscountVnd, locale)}</dd>
          </div>
        )}
        <div className="border-base-300 flex items-center justify-between gap-2 border-t pt-2.5">
          <dt className="text-[17px] leading-[25px] font-semibold">{t('summary.total')}</dt>
          <dd className="text-2xl leading-8 font-bold tabular-nums">{money(totalVnd)}</dd>
        </div>
      </dl>
      {(showPoints || note) && (
        <p className="text-primary mt-2.5 flex items-center gap-1.5 text-sm font-medium">
          <Sparkles aria-hidden size={16} />
          {note ??
            (pointsEarnable === null || pointsEarnable === undefined
              ? t('summary.earnLater')
              : t('summary.earn', { count: pointsEarnable }))}
        </p>
      )}
    </div>
  );
}
