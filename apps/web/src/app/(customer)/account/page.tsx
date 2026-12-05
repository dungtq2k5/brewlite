import { redirect } from 'next/navigation';
import { loyaltyControllerGetMyLoyalty } from '@brewlite/api-client';
import { PointsSummary } from '@/components/account/PointsSummary';
import { ProfileForm } from '@/components/account/ProfileForm';
import { SignInMethod } from '@/components/account/SignInMethod';
import { BackToMenu } from '@/components/product/BackToMenu';
import { SignOutButton } from '@/components/SignOutButton';
import { getT } from '@/i18n/server';
import { getMe } from '@/lib/me';
import { withRequestId } from '@/lib/with-request-id';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT('account');
  return { title: t('title') };
}

/** `/account` — name, points, how you sign in. Staff and admins see the same page. */
export default async function AccountPage() {
  const [{ t }, { t: tm }, me, loyalty] = await Promise.all([
    getT('account'),
    getT('menu'),
    getMe(),
    loyaltyControllerGetMyLoyalty().catch((error: unknown) => {
      throw withRequestId(error);
    }),
  ]);
  if (!me) redirect('/login?next=/account');
  const points = loyalty.status === 200 ? loyalty.data.data : undefined;
  if (!points) throw new Error('GET /loyalty/me answered without a ledger');

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 pb-6">
      <BackToMenu label={tm('product.back')} />
      <h1 className="text-[28px] leading-9 font-bold">{t('title')}</h1>
      <ProfileForm fullName={me.fullName} email={me.email} />
      <PointsSummary loyalty={points} />
      <SignInMethod hasPassword={me.hasPassword} signsInWithGoogle={me.signsInWithGoogle} />
      <SignOutButton className="btn btn-ghost text-error w-full" />
    </div>
  );
}
