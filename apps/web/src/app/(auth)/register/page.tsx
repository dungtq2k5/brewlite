import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/AuthForm';
import { getT } from '@/i18n/server';
import { getMe } from '@/lib/me';
import { safeNextPath } from '@/lib/safe-next-path';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT('auth');
  return { title: t('register.title') };
}

export default async function RegisterPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ next?: string | string[] }> }>) {
  const { next: rawNext } = await searchParams;
  const next = safeNextPath(Array.isArray(rawNext) ? rawNext[0] : rawNext);
  // Someone already signed in has no use for this page.
  if (await getMe()) redirect(next);
  const { t } = await getT('auth');

  return (
    // The frame's 24-px sides and 12-px top: the main's 16 and 4, plus 8.
    <div className="mx-auto flex max-w-md flex-col gap-5 px-2 pt-2">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1 self-start text-[15px] leading-[23px] font-medium"
      >
        <ChevronLeft aria-hidden size={20} />
        {t('back')}
      </Link>
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl leading-[38px] font-bold">{t('register.title')}</h1>
        <p className="text-base-content/75">{t('register.subtitle')}</p>
      </div>
      <AuthForm mode="register" next={next} />
    </div>
  );
}
