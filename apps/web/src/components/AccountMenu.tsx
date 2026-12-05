'use client';

import { ChevronDown, ChevronRight, LayoutGrid, LogOut, Receipt, Shield, User } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from './LanguageSwitch';
import { SignOutButton } from './SignOutButton';

export interface AccountMenuUser {
  fullName: string;
  email: string;
  permissions: readonly string[];
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** A bottom sheet under 640 px, a dropdown above; role links come from `Me.permissions`. */
export function AccountMenu({
  user,
  withLanguage = false,
  compact = false,
}: Readonly<{
  user: AccountMenuUser;
  /** The admin top bar draws the avatar alone at every width (frame 97:21's Account Button). */
  compact?: boolean;
  /** The staff shell hides its header language switch on a phone; the sheet carries it instead. */
  withLanguage?: boolean;
}>) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const can = (p: string) => user.permissions.includes(p);
  const board = can('order.board.read') || can('stock.update');
  const admin = can('menu.manage');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    panel.current?.querySelector<HTMLElement>('a,button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // Frame Account Sheet rows: 52 px, 12 px in, 22 px icons, 16 px words; the dropdown's: 44 px, 20 px
  // icons, 15 px words, a tint on the focused row.
  const item =
    'flex h-13 items-center gap-3.5 rounded-xl px-3 text-left font-medium hover:bg-base-200 focus-visible:bg-base-200 sm:h-11 sm:gap-3 sm:rounded-[10px] sm:text-[15px] sm:leading-[23px] sm:focus:bg-base-200';
  const icon = 'size-[22px] shrink-0 sm:size-5';
  const close = () => setOpen(false);
  const shortName = user.fullName.split(/\s+/).slice(-2).join(' ');

  return (
    // While the sign-out confirmation is up, the sheet and its scrim step aside (frame `14:2130`).
    <div className="relative [&:has(dialog[open])>div]:invisible">
      {/* The name contains what is seen (WCAG 2.5.3): "Lan Anh account menu". The initials repeat
          the name, so they are hidden from it. The name is visible from `sm`; below, the same name
          is screen-reader text in a span of its own (no `data-variable`: a mask over a 1-px
          `sr-only` box would draw a dot in every baseline). */}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={
          compact
            ? 'grid size-11 place-items-center rounded-full'
            : 'flex min-h-11 items-center gap-2 sm:bg-base-200 sm:rounded-full sm:pr-3 sm:pl-1.5'
        }
      >
        <span
          aria-hidden
          data-variable
          className={`bg-secondary text-secondary-content grid size-[34px] place-items-center rounded-full text-[13px] leading-[18px] font-bold ${compact ? '' : 'sm:size-8 sm:text-xs sm:leading-4'}`}
        >
          {initials(user.fullName)}
        </span>
        {!compact && (
          <span
            data-variable
            className="hidden items-center gap-2 text-[15px] leading-[23px] font-semibold sm:flex"
          >
            {shortName}
            <ChevronDown aria-hidden size={18} />
          </span>
        )}
        <span className={compact ? 'sr-only' : 'sr-only sm:hidden'}>{shortName}</span>
        <span className="sr-only"> {t('header.account')}</span>
      </button>
      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40 sm:bg-transparent"
            aria-hidden
            onClick={close}
          />
          <div
            ref={panel}
            id={panelId}
            role="dialog"
            aria-label={t('account.title')}
            className="bg-base-100 fixed inset-x-0 bottom-0 z-50 flex flex-col gap-1 rounded-t-3xl px-6 pt-3 pb-[max(2.125rem,env(safe-area-inset-bottom))] shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:bottom-auto sm:mt-2.5 sm:w-[258px] sm:gap-0.5 sm:rounded-box sm:border sm:border-base-300 sm:p-2"
          >
            <div
              className="bg-base-content/25 mx-auto h-[5px] w-10 shrink-0 rounded-full sm:hidden"
              aria-hidden
            />
            <div className="flex items-center gap-3 py-3 sm:hidden">
              <span
                data-variable
                className="bg-secondary text-secondary-content grid size-11 place-items-center rounded-full leading-[22px] font-bold"
              >
                {initials(user.fullName)}
              </span>
              <div data-variable className="min-w-0 flex-1">
                <p className="truncate text-[17px] leading-6 font-semibold">{user.fullName}</p>
                <p className="text-base-content/72 truncate text-sm">{user.email}</p>
              </div>
            </div>
            {withLanguage && (
              <div className="flex items-center justify-between px-3 py-2 sm:hidden">
                <span className="font-medium">{t('language.label')}</span>
                <LanguageSwitch />
              </div>
            )}
            <nav className="flex flex-col gap-1 sm:gap-0.5">
              <Link href="/orders" className={item} onClick={close}>
                <Receipt aria-hidden className={icon} />
                <span className="flex-1">{t('account.orders')}</span>
                <ChevronRight aria-hidden size={18} className="sm:hidden" />
              </Link>
              <Link href="/account" className={item} onClick={close}>
                <User aria-hidden className={icon} />
                <span className="flex-1">{t('account.settings')}</span>
                <ChevronRight aria-hidden size={18} className="sm:hidden" />
              </Link>
              {board && (
                <Link href="/staff" className={item} onClick={close}>
                  <LayoutGrid aria-hidden className={icon} />
                  <span className="flex-1">{t('account.staffBoard')}</span>
                  <ChevronRight aria-hidden size={18} className="sm:hidden" />
                </Link>
              )}
              {admin && (
                <Link href="/admin" className={item} onClick={close}>
                  <Shield aria-hidden className={icon} />
                  <span className="flex-1">{t('account.admin')}</span>
                  <ChevronRight aria-hidden size={18} className="sm:hidden" />
                </Link>
              )}
              <div className="border-base-300 border-t sm:hidden" role="separator" />
              <SignOutButton
                className={`${item} text-error w-full`}
                icon={<LogOut aria-hidden className={icon} />}
                onCancel={close}
              />
            </nav>
          </div>
        </>
      )}
    </div>
  );
}
