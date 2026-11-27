import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { getT } from '@/i18n/server';

/** A missing or mistyped order (`105:6916`): the back link, then the list's empty state. */
export default async function AdminOrderNotFound() {
  const { t } = await getT('admin');
  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/admin/orders"
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm leading-5 font-medium"
      >
        <ChevronLeft aria-hidden size={18} />
        {t('orders.back')}
      </Link>
      <div className="border-base-300 rounded-box flex flex-col items-center gap-2.5 border border-dashed px-4 py-12 text-center">
        <h1 className="text-[17px] leading-[26px] font-semibold">{t('orders.notFound')}</h1>
        <p className="text-base-content/72 text-sm leading-5">{t('orders.notFoundHint')}</p>
        <Link href="/admin/orders" className="btn btn-primary">
          {t('orders.toList')}
        </Link>
      </div>
    </div>
  );
}
