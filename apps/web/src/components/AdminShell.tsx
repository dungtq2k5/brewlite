import {
  ChartColumn,
  Coffee,
  LayoutDashboard,
  LayoutGrid,
  Package,
  Receipt,
  Store,
  Tag,
  Users,
} from 'lucide-react';
import Image from 'next/image';
import type { ReactNode } from 'react';
import type { MeResponseDto } from '@brewlite/api-client';
import { getT } from '@/i18n/server';
import { AccountMenu } from './AccountMenu';
import { LanguageSwitch } from './LanguageSwitch';
import { NavLink } from './NavLink';
import { AdminBarTitle } from './admin/AdminBarTitle';
import { UnsavedGuard } from './admin/UnsavedGuard';

// Frame 97:21's Sidebar: 44 px rows, 12 px in, a 20 px icon, 15 px words (the open one bolder).
const link =
  'flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] leading-[23px] font-medium';
const active = 'bg-primary text-primary-content font-semibold';

/** The desktop frame (15:658, 97:21): a sidebar — *Overview* first, then by area — a title bar, the page. */
export async function AdminShell({
  me,
  children,
}: Readonly<{ me: MeResponseDto; children: ReactNode }>) {
  const { t } = await getT('common');
  const groups = [
    {
      key: 'menu',
      items: [
        { href: '/admin/categories', icon: LayoutGrid, label: 'categories' },
        { href: '/admin/products', icon: Coffee, label: 'products' },
        { href: '/admin/toppings', icon: Tag, label: 'toppings' },
      ],
    },
    {
      key: 'sales',
      items: [
        { href: '/admin/promotions', icon: Tag, label: 'promotions' },
        { href: '/admin/orders', icon: Receipt, label: 'orders' },
      ],
    },
    { key: 'people', items: [{ href: '/admin/users', icon: Users, label: 'users' }] },
    {
      key: 'counter',
      items: [
        { href: '/staff', icon: LayoutDashboard, label: 'staffBoard' },
        { href: '/staff/products', icon: Package, label: 'stock' },
      ],
    },
  ] as const;

  return (
    <div className="flex min-h-dvh">
      <nav
        aria-label={t('admin.nav.label')}
        className="bg-base-200 border-base-300 flex w-64 shrink-0 flex-col gap-0.5 border-r px-4 py-5"
      >
        <div className="flex items-center gap-2 pb-4 pl-2">
          <Image src="/logo.svg" alt={t('brand')} width={123} height={28} unoptimized />
          <span className="bg-neutral text-neutral-content rounded-md px-2 py-0.5 text-[11px] leading-4 font-bold">
            {t('admin.badge')}
          </span>
        </div>
        <NavLink href="/admin" exact className={link} activeClass={active}>
          <ChartColumn aria-hidden size={20} />
          {t('admin.nav.overview')}
        </NavLink>
        {groups.map((group) => (
          <div key={group.key} className="flex flex-col gap-0.5">
            {/* The frame's label ink is 60 %; 72 % keeps it at 4.5:1 on the rail. */}
            <p className="text-base-content/72 px-3 pt-3.5 pb-1 text-[11px] leading-4 font-semibold tracking-[0.06em] uppercase">
              {t(`admin.nav.${group.key}`)}
            </p>
            {group.items.map(({ href, icon: Icon, label }) => (
              <NavLink key={href} href={href} className={link} activeClass={active}>
                <Icon aria-hidden size={20} />
                {t(`admin.nav.${label}`)}
              </NavLink>
            ))}
          </div>
        ))}
        <NavLink href="/" exact className={`${link} mt-auto`} activeClass="">
          <Store aria-hidden size={20} />
          {t('admin.nav.backToShop')}
        </NavLink>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-base-300 flex h-18 items-center gap-3 border-b pr-6 pl-8">
          <AdminBarTitle />
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitch />
            <AccountMenu
              compact
              user={{ fullName: me.fullName, email: me.email, permissions: me.permissions }}
            />
          </div>
        </header>
        <main className="p-8">{children}</main>
      </div>
      <UnsavedGuard />
    </div>
  );
}
