'use client';

import { useEffect, useId, useRef } from 'react';

/**
 * A confirmation — a bottom sheet on phones, a dialog on wider screens. A native `<dialog>` opened
 * with `showModal()`: the browser traps focus, makes the page behind inert and closes it on `Esc`.
 * A click on the backdrop closes it too. Focus starts on the safe choice (*keep*), moved there by
 * code once the dialog opens.
 */
export function ConfirmSheet({
  title,
  body,
  confirmLabel,
  keepLabel,
  pending = false,
  onConfirm,
  onClose,
}: Readonly<{
  title: string;
  body: string;
  confirmLabel: string;
  keepLabel: string;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    keep.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      // A confirmation that interrupts: alertdialog, as the hand-built sheets were.
      role="alertdialog"
      aria-labelledby={titleId}
      onClose={onClose}
      // On a phone it sits at the foot of the screen (both `auto` margins centred it). `visible`: an
      // opener may hide itself while the sheet is up (the account sheet does).
      onClick={(event) => {
        if (event.target === dialog.current) onClose(); // the backdrop, not the content
      }}
      className="bg-base-100 visible m-auto w-full p-0 backdrop:bg-black/40 max-sm:mt-auto max-sm:mb-0 max-sm:max-w-none max-sm:rounded-t-3xl sm:rounded-box sm:max-w-sm"
    >
      {/* Frame Modal: a grabber on phones, then title, body and actions 16 px apart. */}
      <div className="flex flex-col gap-4 px-6 pt-3 pb-[max(2.125rem,env(safe-area-inset-bottom))] sm:pt-6 sm:pb-6">
        <span
          aria-hidden
          className="bg-base-content/25 mx-auto h-[5px] w-10 rounded-full sm:hidden"
        />
        <h2 id={titleId} className="text-xl font-semibold">
          {title}
        </h2>
        <p className="text-base-content/80">{body}</p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="btn btn-error w-full"
            onClick={onConfirm}
            disabled={pending}
          >
            {confirmLabel}
          </button>
          <button ref={keep} type="button" className="btn btn-ghost w-full" onClick={onClose}>
            {keepLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
