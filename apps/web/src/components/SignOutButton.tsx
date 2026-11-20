'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { signOut } from '@/actions/auth';
import { clearCart, itemsInStorage } from '@/lib/cart/storage';
import { ConfirmSheet } from './ConfirmSheet';

/**
 * Confirms only when the cart has something in it (D01 §12.1); then clears the cart and signs out.
 * The look is the caller's: a row of the account menu (with its icon), or the account page's button.
 */
export function SignOutButton({
  className,
  icon,
  onCancel,
}: Readonly<{ className: string; icon?: ReactNode; onCancel?: () => void }>) {
  const { t } = useTranslation('common');
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      clearCart();
      await signOut();
    });

  const cancel = () => {
    setConfirming(false);
    onCancel?.();
  };

  const onClick = () => (itemsInStorage() > 0 ? setConfirming(true) : run());

  return (
    <>
      <button type="button" onClick={onClick} disabled={pending} className={className}>
        {icon}
        {t('account.signOut')}
      </button>
      {confirming && (
        <ConfirmSheet
          title={t('signOut.title')}
          body={t('signOut.body')}
          confirmLabel={t('signOut.confirm')}
          keepLabel={t('signOut.cancel')}
          pending={pending}
          onConfirm={run}
          onClose={cancel}
        />
      )}
    </>
  );
}
