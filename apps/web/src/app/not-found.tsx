import { Coffee } from 'lucide-react';
import Link from 'next/link';
import { CustomerShell } from '@/components/CustomerShell';
import { getT } from '@/i18n/server';

/** An unknown route (frame 16:250): 113 px under the header, 32-px sides. */
export default async function NotFound() {
  const { t } = await getT('common');
  return (
    <CustomerShell>
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 pt-[109px] text-center">
        <span className="bg-secondary text-secondary-content grid size-24 place-items-center rounded-full">
          <Coffee aria-hidden size={44} nonScalingStroke />
        </span>
        <h1 className="text-[26px] leading-[34px] font-bold">{t('notFound.title')}</h1>
        <p className="text-base-content/75">{t('notFound.body')}</p>
        <Link href="/" className="btn btn-primary w-full">
          {t('notFound.action')}
        </Link>
      </div>
    </CustomerShell>
  );
}
