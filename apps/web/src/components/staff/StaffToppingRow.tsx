'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StaffToppingResponseDto } from '@brewlite/api-client';
import { setToppingAvailability } from '@/actions/staff';
import { formatVnd, localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { customerSees } from '@/lib/staff/stock';
import { Notice } from '../Notice';
import { AvailableSwitch, ROW, Saving, SeesBadge } from './StockParts';

/**
 * A topping (86:7813): its names and price, what the customer sees, and one *Available* switch —
 * optimistic, held still with *Saving…* while the change is on its way, flipped back if it fails.
 */
export function StaffToppingRow({ topping }: Readonly<{ topping: StaffToppingResponseDto }>) {
  const { t, i18n } = useTranslation('staff');
  const locale = i18n.language as Locale;
  const other: Locale = locale === 'vi' ? 'en' : 'vi';
  const name = localized(topping.name, locale);
  const [available, setAvailable] = useState(topping.isAvailable);
  const [failed, setFailed] = useState<'on' | 'off' | null>(null);
  const [saving, setSaving] = useState(false);

  const toggle = async () => {
    const next = !available;
    setAvailable(next);
    setFailed(null);
    setSaving(true);
    const ok = await setToppingAvailability(topping.id, next).then(
      (result) => result.ok,
      () => false,
    );
    setSaving(false);
    if (!ok) {
      setAvailable(!next);
      setFailed(next ? 'on' : 'off');
    }
  };

  return (
    <li className={`${ROW} py-2.5`}>
      <div className="flex min-h-13 flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-40 flex-1">
          <p className="text-[17px] leading-6 font-semibold">{name}</p>
          <p className="text-base-content/72 text-sm leading-5">
            {`${localized(topping.name, other)} · +${formatVnd(topping.priceVnd, locale)}`}
          </p>
        </div>
        <SeesBadge sees={customerSees(available, null)} />
        {saving && <Saving />}
        <AvailableSwitch
          name={name}
          checked={available}
          busy={saving}
          onChange={() => void toggle()}
        />
      </div>
      {failed && (
        <div role="alert">
          <Notice type="error">{t(`stock.toggleFailed.${failed}`)}</Notice>
        </div>
      )}
    </li>
  );
}
