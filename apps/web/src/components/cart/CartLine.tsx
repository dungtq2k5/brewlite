'use client';

import { CircleAlert, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MAX_QTY_PER_LINE } from '@brewlite/contracts';
import { formatVnd, localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { lineTotalVnd, unitPriceVnd, type CartLine as Line } from '@/lib/cart/cart';
import { unavailableText, type UnavailableReason } from '@/lib/cart/unavailable';
import { ProductImage } from '../menu/ProductImage';
import { QuantityStepper } from '../product/QuantityStepper';

/**
 * Where a line's prices come from: the cart's own preview (`/cart`), the server's quote
 * (`checkout` — never the preview, architecture §4.3), or nowhere while a refusal stands.
 */
export type LinePricing = 'cart' | 'hidden' | { unitPriceVnd: number; lineTotalVnd: number };

export function CartLine({
  line,
  onQuantity,
  onRemove,
  unavailable,
  pricing = 'cart',
  stockLeft,
}: Readonly<{
  line: Line;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
  unavailable?: UnavailableReason;
  pricing?: LinePricing;
  /** `OUT_OF_STOCK`: the line keeps its stepper and gets an error line under it. */
  stockLeft?: number;
}>) {
  const { t, i18n } = useTranslation(['cart', 'menu', 'checkout']);
  const locale = i18n.language as Locale;
  const name = localized(line.name, locale);
  const toppings = line.toppings.map((tp) => localized(tp.name, locale)).join(', ');
  const sizeName = line.oneSize
    ? t('menu:product.size.oneSize')
    : t(`menu:product.size.name.${line.size}`);
  const details = [sizeName, toppings].filter(Boolean).join(' · ');
  const prices =
    pricing === 'cart'
      ? { unit: unitPriceVnd(line), total: lineTotalVnd(line) }
      : pricing === 'hidden'
        ? null
        : { unit: pricing.unitPriceVnd, total: pricing.lineTotalVnd };

  return (
    <li>
      <div className="border-base-300 flex items-start gap-3 border-b py-4">
        <div
          className={`size-16 shrink-0 overflow-hidden rounded-xl ${unavailable ? 'opacity-50' : ''}`}
        >
          <ProductImage imageUrl={line.imageUrl} name={name} variant={line.noPhoto} iconSize={28} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p
                className={`text-base leading-6 font-semibold ${unavailable ? 'text-base-content/72' : ''}`}
              >
                {name}
              </p>
              <p className="text-base-content/72 text-sm leading-5">{details}</p>
              {!unavailable && prices && (
                <p className="text-base-content/72 text-[13px] leading-[18px]">
                  {t('cart:line.each', { price: formatVnd(prices.unit, locale) })}
                </p>
              )}
            </div>
            {!unavailable && (
              <button
                type="button"
                onClick={onRemove}
                aria-label={t('cart:line.removeLabel', { name })}
                className="grid size-11 shrink-0 place-items-center rounded-full"
              >
                <Trash2 aria-hidden size={20} />
              </button>
            )}
          </div>
          {unavailable ? (
            <div>
              <div className="bg-error/8 text-error flex items-center gap-2 rounded-[10px] pr-1 pl-2.5">
                <CircleAlert aria-hidden size={18} className="shrink-0" />
                <span className="min-w-0 flex-1 py-2 text-sm font-medium">
                  {unavailableText(t, unavailable, line, locale)}
                </span>
                <button
                  type="button"
                  onClick={onRemove}
                  aria-label={t('cart:line.removeLabel', { name })}
                  className="min-h-11 px-3 text-[15px] leading-[22px] font-semibold whitespace-nowrap underline"
                >
                  {t('cart:line.remove')}
                </button>
              </div>
              <p className="text-base-content/72 mt-1 text-[13px] leading-[18px] font-medium">
                {t('cart:unavailable.notCounted')}
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <QuantityStepper value={line.quantity} onChange={onQuantity} name={name} />
                {prices && (
                  <span className="text-base leading-6 font-bold tabular-nums">
                    {formatVnd(prices.total, locale)}
                  </span>
                )}
              </div>
              {line.quantity >= MAX_QTY_PER_LINE && (
                <p className="text-base-content/72 text-[13px] leading-[18px] font-medium">
                  {t('menu:product.quantity.max', { max: MAX_QTY_PER_LINE })}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {stockLeft !== undefined && (
        <p role="alert" className="text-error flex items-center gap-1.5 py-1.5 text-sm font-medium">
          <CircleAlert aria-hidden size={16} className="shrink-0" />
          {stockLeft > 0
            ? t('checkout:refusal.stockLeft', { available: stockLeft })
            : t('checkout:refusal.stockNone')}
        </p>
      )}
    </li>
  );
}
