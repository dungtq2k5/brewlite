'use client';

import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CustomerSees } from '@/lib/staff/stock';

/** The frames' Stock Row and Staff Topping Row: a 14 px-radius card with a hairline. */
export const ROW = 'bg-base-100 border-base-300 flex flex-col gap-2 rounded-[14px] border px-4';

/** A 44 px text button: *Count stock*, *Edit* (primary ink) and *Stop counting*. */
export const LINK = 'min-h-11 px-2 text-sm leading-5 font-semibold underline';

/**
 * What the customer sees, as a tag: *On sale* on a green tint, a sold-out reason filled dark. The
 * words stay ink on the tint — green 13 px words on it would fall under 4.5 : 1.
 */
export function SeesBadge({ sees }: Readonly<{ sees: CustomerSees }>) {
  const { t } = useTranslation('staff');
  const onSale = sees === 'onSale';
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg py-1 pr-3 pl-2.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap ${
        onSale ? 'bg-success/12' : 'bg-neutral text-neutral-content'
      }`}
    >
      <span aria-hidden className={`size-2 rounded-full ${onSale ? 'bg-success' : 'bg-current'}`} />
      <span className="sr-only">{t('stock.sees.label')}: </span>
      <span>{t(`stock.sees.${sees}`)}</span>
    </span>
  );
}

/**
 * The 44 × 26 *Available* switch (the frames' Toggle), its word beside it from 640 px. While its
 * change is on its way it is `busy`: dimmed and still, but focusable (a disabled one drops focus).
 */
export function AvailableSwitch({
  name,
  checked,
  busy = false,
  onChange,
}: Readonly<{ name: string; checked: boolean; busy?: boolean; onChange: () => void }>) {
  const { t } = useTranslation('staff');
  return (
    <label className="flex min-h-11 shrink-0 items-center gap-3">
      <input
        type="checkbox"
        role="switch"
        className="toggle bg-base-content/45 text-base-100 checked:bg-primary checked:text-base-100 focus-visible:outline-primary border-0 [--size:1.625rem] aria-disabled:opacity-40"
        aria-label={t('stock.availableFor', { name })}
        aria-disabled={busy || undefined}
        checked={checked}
        onChange={() => {
          if (!busy) onChange();
        }}
      />
      <span className="text-base max-sm:sr-only">{t('stock.available')}</span>
    </label>
  );
}

/** *Saving…* beside a control whose save is on its way. */
export function Saving() {
  const { t } = useTranslation('staff');
  return (
    <span className="text-base-content/72 flex items-center gap-1.5 text-sm leading-5 font-medium">
      <LoaderCircle aria-hidden size={18} className="animate-spin motion-reduce:animate-none" />
      {t('stock.count.saving')}
    </span>
  );
}
