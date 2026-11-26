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
  // The cart's item count when Sign out is tapped; 0 means no confirm at all.
  const [items, setItems] = useState(0);
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      clearCart();
      await signOut();
    });

  const cancel = () => {
    setItems(0);
    onCancel?.();
  };

  const onClick = () => {
    const count = itemsInStorage();
    if (count > 0) setItems(count);
    else run();
  };

  return (
    <>
      <button type="button" onClick={onClick} disabled={pending} className={className}>
        {icon}
        {t('account.signOut')}
      </button>
      {items > 0 && (
        <ConfirmSheet
          title={t('signOut.title')}
          body={t('signOut.body', { count: items })}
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
