'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import type { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChipSelect, chip, clearFilters, filterBar, SearchField } from './FilterBar';

const STATUSES = [
  'PENDING',
  'PAYMENT_FAILED',
  'PAID',
  'PREPARING',
  'READY',
  'COMPLETED',
  'CANCELLED',
] as const;
const SORTS = ['-createdAt', 'createdAt', '-totalVnd', 'totalVnd'] as const;

/**
 * The orders filter bar (`105:5029`) as a plain GET form: order # (exact) on Enter, status and sort
 * the moment they change, the dates from the *Date* chip's panel. Everything lands in the address,
 * so a reload or a shared link keeps it. *Clear filters* shows once something is narrowed.
 *
 * It draws with `FilterBar`'s pieces but is not a `FilterBar`: an exact number on Enter (not a
 * debounced `q`), a date-range panel, and a `userId` that *Clear filters* keeps.
 */
export function OrdersFilters({
  values,
  userId,
  dateLabel,
  filtered,
}: Readonly<{
  values: { orderNo: string; status: string; from: string; to: string; sort: string };
  userId?: string;
  /** *Date: Today* or *1 Oct – 31 Oct*. */
  dateLabel: string;
  filtered: boolean;
}>) {
  const { t } = useTranslation('admin');
  const { t: o } = useTranslation('orders');
  const submit = (e: ChangeEvent<HTMLSelectElement>) => e.currentTarget.form?.requestSubmit();
  return (
    <form method="get" action="/admin/orders" className={filterBar}>
      {userId && <input type="hidden" name="userId" value={userId} />}
      <SearchField
        label={t('orders.orderNo')}
        name="orderNo"
        inputMode="numeric"
        defaultValue={values.orderNo}
      />
      <ChipSelect
        label={t('orders.cols.status')}
        chosen={values.status !== ''}
        name="status"
        defaultValue={values.status}
        onChange={submit}
      >
        <option value="">{t('orders.statusAny')}</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {t('orders.statusIs', { label: o(`status.${s}`) })}
          </option>
        ))}
      </ChipSelect>
      <details className="dropdown">
        <summary className={`${chip()} cursor-pointer list-none`}>
          {dateLabel}
          <ChevronDown aria-hidden size={16} />
        </summary>
        <div className="dropdown-content bg-base-100 border-base-300 rounded-box z-20 mt-2 flex items-end gap-2.5 border p-4 shadow-lg">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t('orders.from')}</span>
            <input type="date" name="from" defaultValue={values.from} className="input" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t('orders.to')}</span>
            <input type="date" name="to" defaultValue={values.to} className="input" />
          </label>
          <button type="submit" className="btn btn-primary">
            {t('sales.apply')}
          </button>
        </div>
      </details>
      <span aria-hidden className="flex-1" />
      {filtered && (
        <Link
          href={userId ? `/admin/orders?userId=${userId}` : '/admin/orders'}
          className={clearFilters}
        >
          {t('list.clear')}
        </Link>
      )}
      <ChipSelect
        sort
        label={t('list.sortLabel', { label: '' })}
        name="sort"
        defaultValue={values.sort}
        onChange={submit}
      >
        {SORTS.map((s) => (
          <option key={s} value={s}>
            {t('list.sortLabel', { label: t(`orders.sort.${s}`) })}
          </option>
        ))}
      </ChipSelect>
    </form>
  );
}
