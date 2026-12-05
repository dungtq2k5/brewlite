'use client';

import { CircleCheck, X } from 'lucide-react';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

export interface ToastOptions {
  message: ReactNode;
  action?: { label: string; href: string };
  /** A ✕ that closes it at once (the staff board's *Cancelled*). */
  dismissible?: boolean;
}

const ToastContext = createContext<((toast: ToastOptions) => void) | null>(null);

const SHOW_FOR_MS = 5000;

/**
 * One toast at a time, in the customer shell so it survives the navigation that follows
 * *Add to cart* (the product page hands over to the menu). `role="status"`: announced, not alarming.
 */
/** Centred on the viewport — the customer screens. */
const VIEWPORT = 'inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))]';

export function ToastProvider({
  children,
  placement = VIEWPORT,
}: Readonly<{
  children: ReactNode;
  /** Where the toast sits: the staff shell centres it over the content beside its rail. */
  placement?: string;
}>) {
  const { t } = useTranslation('common');
  const [toast, setToast] = useState<(ToastOptions & { id: number }) | null>(null);
  const show = useCallback((options: ToastOptions) => setToast({ ...options, id: Date.now() }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), SHOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        className={`pointer-events-none fixed z-50 mx-auto flex max-w-md justify-center ${placement}`}
      >
        {toast && (
          <div
            key={toast.id}
            className={`bg-neutral text-neutral-content pointer-events-auto flex min-h-13 items-center gap-2.5 rounded-full py-1 pl-4 shadow-[0_6px_10px_rgba(43,33,28,0.18)] ${toast.action || toast.dismissible ? 'pr-1.5' : 'pr-4'}`}
          >
            <CircleCheck aria-hidden size={20} className="shrink-0" />
            <span className="text-[15px] leading-[22px] font-semibold tabular-nums">
              {toast.message}
            </span>
            {toast.action && (
              <Link
                href={toast.action.href}
                onClick={() => setToast(null)}
                className="bg-neutral-content/14 flex h-11 items-center rounded-full px-3.5 text-[15px] leading-[22px] font-bold whitespace-nowrap"
              >
                {toast.action.label}
              </Link>
            )}
            {toast.dismissible && (
              <button
                type="button"
                aria-label={t('toast.dismiss')}
                onClick={() => setToast(null)}
                className="hover:bg-neutral-content/14 grid size-11 shrink-0 place-items-center rounded-full"
              >
                <X aria-hidden size={20} />
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs <ToastProvider> — it lives in the customer shell');
  return show;
}
