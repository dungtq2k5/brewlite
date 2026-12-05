'use client';

import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { CANCEL_NOTE_MAX_LENGTH } from '@brewlite/contracts';
import { cancelPaidOrder } from '@/actions/staff';
import { Notice } from '../Notice';
import { useErrorMessage } from '../useErrorMessage';

const COUNTER_FROM = 160;
const PICKS = ['ingredient', 'machine', 'closing', 'customer'] as const;

/**
 * Cancel a paid order and refund the customer (D04 decision 6): a dialog on the tablet, a bottom
 * sheet on a phone. The reason is required — *Cancel and refund* stays disabled until there is one —
 * and the customer reads it word for word. A native `<dialog>`: focus is trapped, `Esc` keeps the
 * order, and focus starts on *Keep order* (85:2526 draws it beside *Cancel and refund*).
 */
export function StaffCancelDialog({
  order,
  onClose,
  onCancelled,
  onRefused,
}: Readonly<{
  order: { id: string; orderNo: string };
  onClose: () => void;
  onCancelled: () => void;
  /** Someone started it first: close, and re-read the board to show where it is. */
  onRefused: () => void;
}>) {
  const { t } = useTranslation('staff');
  const message = useErrorMessage();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [reason, setReason] = useState('');
  const [refused, setRefused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // The refusal replaces the button that had focus: hand it to *Close*, or it falls to the page.
  const close = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (refused) close.current?.focus();
  }, [refused]);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    // `showModal` focuses the first control (a quick reason): start on *Keep order*, as drawn.
    keep.current?.focus();
  }, []);

  /** A quick pick goes in at the cursor, or replaces an empty field — and stays editable. */
  const pick = (key: (typeof PICKS)[number]) => {
    const text = t(`cancel.picks.${key}`);
    const input = field.current;
    const start = input?.selectionStart ?? reason.length;
    const end = input?.selectionEnd ?? reason.length;
    const next =
      reason.trim() === '' ? text : `${reason.slice(0, start)}${text}${reason.slice(end)}`;
    setReason(next.slice(0, CANCEL_NOTE_MAX_LENGTH));
    input?.focus();
  };

  const confirm = () =>
    startTransition(async () => {
      setError(null);
      const result = await cancelPaidOrder(order.id, reason);
      if (result.ok) return onCancelled();
      if (result.code === 'INVALID_STATE') return setRefused(true);
      setError(message(result.code, result.details));
    });

  const trimmed = reason.trim();
  const near = reason.length >= COUNTER_FROM;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="staff-cancel-title"
      onClose={onClose}
      className="bg-base-100 m-auto w-full max-w-[520px] rounded-[20px] p-0 backdrop:bg-neutral/45 max-sm:mt-auto max-sm:max-w-none max-sm:rounded-b-none"
    >
      <div className="flex flex-col gap-3.5 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h2 id="staff-cancel-title" className="text-[22px] leading-[30px] font-bold">
          {t('cancel.title', { no: order.orderNo })}
        </h2>
        {refused ? (
          <>
            <div role="alert">
              <Notice type="warning">{t('cancel.refused')}</Notice>
            </div>
            <button
              ref={close}
              type="button"
              className="btn btn-secondary h-11"
              onClick={onRefused}
            >
              {t('cancel.close')}
            </button>
          </>
        ) : (
          <>
            <p className="text-base-content/75 text-[15px] leading-[22px]">{t('cancel.body')}</p>
            <div role="group" aria-label={t('cancel.picks.label')} className="flex flex-wrap gap-2">
              {PICKS.map((key) => {
                const picked = reason.includes(t(`cancel.picks.${key}`));
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pick(key)}
                    className={`h-11 rounded-full border-2 px-3.5 text-sm leading-5 ${
                      picked
                        ? 'bg-secondary text-secondary-content border-primary font-semibold'
                        : 'bg-base-100 border-base-300 font-medium'
                    }`}
                  >
                    {t(`cancel.picks.${key}`)}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col gap-3.5">
              <label htmlFor="staff-cancel-reason" className="text-sm leading-5 font-semibold">
                {t('cancel.reason')}{' '}
                <span className="text-base-content/70 ml-0.5 font-normal">
                  {t('cancel.required')}
                </span>
              </label>
              <textarea
                id="staff-cancel-reason"
                ref={field}
                value={reason}
                maxLength={CANCEL_NOTE_MAX_LENGTH}
                rows={3}
                placeholder={t('cancel.placeholder')}
                onChange={(e) => setReason(e.target.value)}
                className={`textarea h-24 min-h-24 w-full border-2 px-3.5 py-2.5 text-base leading-6 focus:border-transparent focus:outline-2 focus:outline-offset-[-2px] ${
                  near
                    ? 'border-warning focus:outline-warning'
                    : 'border-base-content/50 focus:outline-primary'
                }`}
              />
              {near && (
                <p className="self-end">
                  <span className="bg-warning text-warning-content rounded-md px-2 text-[13px] leading-[18px] font-semibold tabular-nums">
                    {t('cancel.counter', { count: reason.length, max: CANCEL_NOTE_MAX_LENGTH })}
                  </span>
                </p>
              )}
            </div>
            {error && (
              <p role="alert" className="text-error text-sm font-medium">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                ref={keep}
                className="btn btn-ghost h-11"
                onClick={() => dialog.current?.close()}
              >
                {t('cancel.keep')}
              </button>
              <button
                type="button"
                className={`btn btn-error h-11 ${
                  pending
                    ? 'disabled:bg-error disabled:text-error-content'
                    : 'disabled:bg-base-300 disabled:text-base-content/50'
                }`}
                disabled={trimmed === '' || pending}
                onClick={confirm}
              >
                {pending && (
                  <LoaderCircle
                    aria-hidden
                    size={20}
                    className="animate-spin motion-reduce:animate-none"
                  />
                )}
                {pending ? t('cancel.sending') : t('cancel.confirm')}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
