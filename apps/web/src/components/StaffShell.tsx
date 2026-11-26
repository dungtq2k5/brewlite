import { LayoutGrid, Package, Store } from 'lucide-react';
import Image from 'next/image';
import type { ReactNode } from 'react';
import type { MeResponseDto } from '@brewlite/api-client';
import { getT } from '@/i18n/server';
import { AccountMenu } from './AccountMenu';
import { LanguageSwitch } from './LanguageSwitch';
import { NavLink } from './NavLink';
import { LiveBadge } from './staff/LiveBadge';
import { SoundToggle } from './staff/SoundToggle';
import { StaffTitle } from './staff/StaffTitle';
import { ToastProvider } from './Toast';

// The tablet's rail: 84 × 76 links, a 28 px icon over 13 px words (frame 84:21's Rail).
const railLink =
  'rounded-box flex h-19 w-21 flex-col items-center justify-center gap-1.5 text-[13px] leading-[18px] font-semibold';
// The phone's bottom bar (85:6950): three 56 px thirds, the open one in the light gold, no pill.
const barLink =
  'flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs leading-4 font-semibold';

/**
 * The tablet frame (15:572, 84:21): a dark rail, a title bar with the live state and the sound pill,
 * the page. Fixed to the viewport: the board's columns scroll on their own under sticky headers.
 * On a phone (≤ 639 px) the links are a bottom bar instead — drawn after the page **and** after it
 * in the DOM, so focus meets it where it is seen (WCAG 2.4.3); exactly one of the two shows.
 */
export async function StaffShell({
  me,
  children,
}: Readonly<{ me: MeResponseDto; children: ReactNode }>) {
  const { t } = await getT('common');
  const board = me.permissions.includes('order.board.read');
  const links = (bar: boolean) => {
    const className = bar ? barLink : railLink;
    const activeClass = bar ? 'text-secondary' : 'bg-secondary text-secondary-content';
    const size = bar ? 24 : 28;
    return (
      <>
        {board && (
          <NavLink href="/staff" exact className={className} activeClass={activeClass}>
            <LayoutGrid aria-hidden size={size} />
            {t('staff.nav.board')}
          </NavLink>
        )}
        <NavLink href="/staff/products" className={className} activeClass={activeClass}>
          <Package aria-hidden size={size} />
          {t('staff.nav.stock')}
        </NavLink>
        <NavLink href="/" exact className={bar ? className : `${className} mt-auto`} activeClass="">
          <Store aria-hidden size={size} />
          {t('staff.nav.shop')}
        </NavLink>
      </>
    );
  };
  return (
    // Over the content beside the rail, and above the phone's bottom bar (as the undo toast).
    <ToastProvider placement="inset-x-4 bottom-20 sm:right-4 sm:bottom-6 sm:left-30">
      <div className="flex h-dvh flex-col sm:flex-row">
        <nav
          aria-label={t('staff.nav.label')}
          className="bg-neutral text-neutral-content hidden w-26 shrink-0 flex-col items-center gap-2 py-5 sm:flex"
        >
          <Image src="/symbol.svg" alt="" width={40} height={40} unoptimized className="mb-6" />
          {links(false)}
        </nav>
        <div className="bg-base-200 flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="bg-base-100 flex min-h-15 items-center gap-2 pt-[env(safe-area-inset-top)] pr-2 pl-4 sm:min-h-18 sm:gap-3 sm:pr-5 sm:pl-7">
            <StaffTitle />
            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <LiveBadge />
              {board && <SoundToggle />}
              <span className="max-sm:hidden">
                <LanguageSwitch />
              </span>
              <AccountMenu
                withLanguage
                user={{ fullName: me.fullName, email: me.email, permissions: me.permissions }}
              />
            </div>
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-2 sm:px-6 sm:pt-4">
            {children}
          </main>
        </div>
        <nav
          aria-label={t('staff.nav.label')}
          className="bg-neutral text-neutral-content flex pb-[env(safe-area-inset-bottom)] sm:hidden"
        >
          {links(true)}
        </nav>
      </div>
    </ToastProvider>
  );
}
