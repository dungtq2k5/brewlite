import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  adminOrdersControllerList,
  adminUserActivityControllerLoyalty,
  adminUserActivityControllerStaffStats,
  adminUsersControllerGet,
  ApiClientError,
} from '@brewlite/api-client';
import { businessDay } from '@brewlite/contracts';
import { RangePicker } from '@/components/admin/RangePicker';
import { RoleBadge, UserStatusBadge } from '@/components/admin/UserBadges';
import { UserAccess } from '@/components/admin/UserAccess';
import { CounterTiles, UserOrders, UserPoints } from '@/components/admin/UserActivity';
import { formatDay } from '@/i18n/format';
import { getT } from '@/i18n/server';
import { firstParam, readOptionalChoice, type RawParams } from '@/lib/admin/list-params';
import { checkRange, resolveRange, type RangePreset } from '@/lib/admin/range';
import { userStatus } from '@/lib/admin/user-status';
import { getMe } from '@/lib/me';
import { formatOrderDate } from '@/lib/order-date';
import { withRequestId } from '@/lib/with-request-id';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT('admin');
  return { title: t('users.title') };
}

const PRESETS = ['thisWeek', 'lastWeek', 'thisMonth', 'custom'] as const;

/** *Nguyễn Lan Anh* → *LA*: the last two words, as the account menu draws them. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** `/admin/users/[id]` (`104:4300` …): who they are, *Access*, then points + orders or counter activity. */
export default async function UserPage({
  params,
  searchParams,
}: Readonly<{ params: Promise<{ id: string }>; searchParams: Promise<RawParams> }>) {
  const { id } = await params;
  const raw = await searchParams;
  const { t, locale } = await getT('admin');
  const [me, userRes] = await Promise.all([
    getMe(),
    adminUsersControllerGet(id).catch((error: unknown) => {
      if (error instanceof ApiClientError && (error.status === 404 || error.status === 400))
        notFound();
      throw withRequestId(error);
    }),
  ]);
  const user = userRes.status === 200 ? userRes.data.data : undefined;
  if (!user) notFound();
  const now = new Date();
  const status = userStatus(user, now);
  const isCustomer = user.role === 'CUSTOMER';

  let body: React.ReactNode;
  if (isCustomer) {
    const [loyalty, orders] = await Promise.all([
      adminUserActivityControllerLoyalty(id),
      adminOrdersControllerList({ userId: id, pageSize: 3 }),
    ]).catch((error: unknown) => {
      throw withRequestId(error);
    });
    body = (
      <>
        {loyalty.status === 200 && loyalty.data.data && <UserPoints loyalty={loyalty.data.data} />}
        <UserOrders orders={orders.status === 200 ? (orders.data.data ?? []) : []} userId={id} />
      </>
    );
  } else {
    const today = businessDay(now);
    const preset = readOptionalChoice<RangePreset>(raw, 'range', PRESETS) ?? 'thisWeek';
    const typed = { from: firstParam(raw, 'from') || today, to: firstParam(raw, 'to') || today };
    const range = resolveRange(preset, today, typed);
    const check = checkRange(range.from, range.to);
    const stats = check.ok
      ? await adminUserActivityControllerStaffStats(id, range).catch((error: unknown) => {
          throw withRequestId(error);
        })
      : null;
    body = (
      <section
        aria-labelledby="counter-title"
        className="border-base-300 bg-base-100 rounded-box flex flex-col gap-3.5 border p-6"
      >
        <div className="flex flex-col gap-0.5">
          <h2 id="counter-title" className="text-xl font-bold">
            {t('users.detail.counter')}
          </h2>
          <p className="text-base-content/72 text-sm">{t('users.detail.counterHint')}</p>
        </div>
        <RangePicker
          path={`/admin/users/${id}`}
          params={{}}
          presets={PRESETS}
          defaultPreset="thisWeek"
          labels={{
            thisWeek: t('users.detail.thisWeek'),
            lastWeek: t('users.detail.lastWeek'),
            thisMonth: t('users.detail.thisMonth'),
            custom: t('users.detail.custom'),
          }}
          active={preset}
          custom={range}
          error={
            check.ok
              ? undefined
              : t('sales.tooLong', { count: check.reason === 'tooLong' ? check.days : 0 })
          }
          fromLabel={t('users.detail.from')}
          toLabel={t('users.detail.to')}
          applyLabel={t('sales.apply')}
          navLabel={t('sales.rangeNav')}
        />
        {stats?.status === 200 && stats.data.data && (
          <>
            <CounterTiles stats={stats.data.data} />
            {/* The range follows the clock: a mask hook (the line is as wide as the card). */}
            <p data-variable className="text-base-content/70 text-[13px] leading-[18px]">
              {formatDay(`${range.from}T12:00:00+07:00`, locale)} –{' '}
              {formatDay(`${range.to}T12:00:00+07:00`, locale, true)} · {t('orders.vnTime')}
            </p>
          </>
        )}
      </section>
    );
  }

  const isSelf = me?.id === user.id;
  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/admin/users"
        className="flex min-h-11 items-center gap-1 self-start text-sm font-medium"
      >
        <ChevronLeft aria-hidden size={18} />
        {t('users.back')}
      </Link>
      <div className="flex items-center gap-4">
        <span
          aria-hidden
          className="bg-secondary text-secondary-content grid size-16 shrink-0 place-items-center rounded-full text-[22px] leading-7 font-bold"
        >
          {initials(user.fullName)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] leading-[34px] font-bold">{user.fullName}</h1>
            <RoleBadge role={user.role} />
            <UserStatusBadge status={status} />
            {isSelf && <span className="text-base-content/70">{t('users.you')}</span>}
          </div>
          {/* The last sign-in follows the clock: a mask hook (the line is as wide as the column). */}
          <p data-variable className="text-base-content/72 w-full text-sm">
            {[
              user.email,
              user.hasPassword ? t('users.method.password') : t('users.method.social'),
              t('users.since', { day: formatDay(user.createdAt, locale, true) }),
              user.lastLoginAt &&
                `${t('users.cols.last')} ${formatOrderDate(user.lastLoginAt, locale)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      <UserAccess user={user} status={status} isSelf={isSelf} />
      {body}
    </div>
  );
}
