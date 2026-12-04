'use client';

import { useRouter } from 'next/navigation';
import { createContext, type ReactNode, useContext, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { restoreProduct } from '@/actions/admin/products';
import { Notice } from '../Notice';
import { rowAction } from './Pill';
import { useAdminError } from './useAdminError';

const Refusal = createContext<(message: string | null) => void>(() => {});

/**
 * The deleted products list (`98:1528`): a refused restore is told above the table, so the rows'
 * *Restore* buttons report to this.
 */
export function ProductRestoreArea({ children }: Readonly<{ children: ReactNode }>) {
  const [refusal, setRefusal] = useState<string | null>(null);
  return (
    <Refusal.Provider value={setRefusal}>
      {refusal && (
        <div role="alert">
          <Notice type="error">{refusal}</Notice>
        </div>
      )}
      {children}
    </Refusal.Provider>
  );
}

/** A row's *Restore* — the same restore the product's page uses. */
export function ProductRestoreButton({
  id,
  name,
  category,
}: Readonly<{ id: string; name: string; category: string }>) {
  const { t } = useTranslation('admin');
  const router = useRouter();
  const message = useAdminError();
  const refuse = useContext(Refusal);
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={`${rowAction} text-primary`}
      onClick={() =>
        startTransition(async () => {
          refuse(null);
          const res = await restoreProduct(id);
          if (res.ok) return router.refresh();
          const d = res.details as { status?: string } | undefined;
          refuse(
            res.code === 'INVALID_STATE' && d?.status === 'CATEGORY_DELETED'
              ? t('product.restoreRefusedNamed', { product: name, category })
              : message(res.code, res.details),
          );
        })
      }
    >
      {t('action.restore')}
      <span className="sr-only"> {name}</span>
    </button>
  );
}
