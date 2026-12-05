'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * A confirmation (`95:1111`): the **safe choice first**, focus trapped (a native modal `<dialog>`),
 * `Esc` cancels. `children` is for extra fields (a lock's reason and date). The confirm button is
 * disabled while `pending`, and a refusal is shown as `error` inside the dialog. A confirmation is
 * 480 px wide with a 20/28 title (`97:1066`); a `form` dialog (a category or topping) 640 px with
 * a 22/30 one (`97:691`).
 */
export function AdminConfirmDialog({
  title,
  body,
  confirmLabel,
  keepLabel,
  tone = 'error',
  size = 'confirm',
  pending = false,
  disabled = false,
  error,
  onConfirm,
  onClose,
  children,
}: Readonly<{
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  keepLabel?: string;
  tone?: 'error' | 'primary';
  size?: 'confirm' | 'form';
  pending?: boolean;
  disabled?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}>) {
  const { t } = useTranslation('admin');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  const form = size === 'form';
  return (
    <dialog
      ref={dialog}
      aria-labelledby="admin-confirm-title"
      onClose={onClose}
      className={`bg-base-100 m-auto w-full rounded-[20px] p-0 shadow-[0_12px_32px_rgb(43_33_28/0.2)] backdrop:bg-black/40 ${form ? 'max-w-[640px]' : 'max-w-[480px]'}`}
    >
      <div className={`flex flex-col p-6 ${form ? 'gap-4' : 'gap-3.5'}`}>
        <h2
          id="admin-confirm-title"
          className={form ? 'text-[22px] leading-[30px] font-bold' : 'text-xl leading-7 font-bold'}
        >
          {title}
        </h2>
        {body && <div className="text-base-content/80 text-[15px] leading-[22px]">{body}</div>}
        {children}
        {error && (
          <p role="alert" className="text-error text-sm font-medium">
            {error}
          </p>
        )}
        {/* The safe choice first, in the reading order too; both sit at the end (`97:1066`). */}
        <div className="flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            className="btn btn-ghost min-h-11"
            autoFocus
            onClick={() => dialog.current?.close()}
          >
            {keepLabel ?? t('confirm.cancel')}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'error' ? 'btn-error' : 'btn-primary'} min-h-11`}
            disabled={pending || disabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
