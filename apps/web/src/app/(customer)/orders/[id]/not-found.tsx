import { ChevronLeft, Receipt } from 'lucide-react';
import Link from 'next/link';
import { getT } from '@/i18n/server';

/** A missing, malformed or someone else's order — all the same page (frame 64:3770). */
export default async function OrderNotFound() {
  const { t } = await getT('orders');
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/orders"
        className="inline-flex min-h-11 items-center gap-1 self-start text-[15px] leading-[22px] font-medium"
      >
        <ChevronLeft aria-hidden size={20} />
        {t('title')}
      </Link>
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3.5 pt-20 text-center">
        <span className="bg-secondary grid size-24 place-items-center rounded-full">
          <Receipt aria-hidden size={40} strokeWidth={2} nonScalingStroke />
        </span>
        <h1 className="text-2xl font-bold">{t('order.notFound.title')}</h1>
        <p className="text-base-content/75">{t('order.notFound.body')}</p>
        <Link href="/orders" className="btn btn-primary w-full">
          {t('order.notFound.orders')}
        </Link>
        <Link href="/" className="btn btn-ghost w-full">
          {t('order.notFound.menu')}
        </Link>
      </div>
    </div>
  );
}
