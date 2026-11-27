import { adminReportsControllerSales } from '@brewlite/api-client';
import { businessDay } from '@brewlite/contracts';
import { RangePicker } from '@/components/admin/RangePicker';
import { SalesChart } from '@/components/admin/SalesChart';
import { formatDay, formatVnd, localized } from '@/i18n/format';
import { getT } from '@/i18n/server';
import { firstParam, readOptionalChoice, type RawParams } from '@/lib/admin/list-params';
import { checkRange, resolveRange, type RangePreset } from '@/lib/admin/range';
import { givenName } from '@/lib/admin/greeting';
import { averageOrder, bestDay, totals } from '@/lib/admin/sales';
import { getMe } from '@/lib/me';
import { withRequestId } from '@/lib/with-request-id';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT('admin');
  return { title: t('bar.overview') };
}

const PRESETS = ['today', '7d', '30d', 'month', 'custom'] as const;
const PRESET_KEY = { today: 'today', '7d': 'days7', '30d': 'days30' } as const;
const noon = (day: string) => `${day}T12:00:00+07:00`;
const dayLabel = (day: string, locale: 'en' | 'vi') => formatDay(noon(day), locale);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** *Sat 25 Oct* — the best day and the per-day rows name the weekday. */
const weekdayLabel = (day: string, locale: 'en' | 'vi') =>
  `${new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'short',
  }).format(new Date(noon(day)))} ${dayLabel(day, locale)}`;
/** *1 – 31 Oct* (one month, English), else both ends: *25 Sept – 3 Oct*, *01/10 – 31/10*. */
function rangeLabel({ from, to }: { from: string; to: string }, locale: 'en' | 'vi') {
  if (from === to) return dayLabel(from, locale);
  const sameMonth = locale === 'en' && from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? Number(from.slice(8)) : dayLabel(from, locale)} – ${dayLabel(to, locale)}`;
}

/**
 * `/admin` (`106:6072`): today's tiles, then a range with its best day, chart, per-day table and top products.
 * Today's figures are the whole stack's sales, and the greeting follows the clock: each is a
 * `data-variable` mask hook, on a box as wide as its tile (a tile's spans stretch across it).
 */
export default async function OverviewPage({
  searchParams,
}: Readonly<{ searchParams: Promise<RawParams> }>) {
  const raw = await searchParams;
  const { t, locale } = await getT('admin');
  const me = await getMe();
  const now = new Date();
  const today = businessDay(now);
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now),
  );
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';

  const preset = readOptionalChoice<RangePreset>(raw, 'range', PRESETS) ?? '7d';
  const typed = { from: firstParam(raw, 'from') || today, to: firstParam(raw, 'to') || today };
  const range = resolveRange(preset, today, typed);
  const check = checkRange(range.from, range.to);

  const [todayRes, rangeRes] = await Promise.all([
    adminReportsControllerSales({ from: today, to: today }),
    check.ok ? adminReportsControllerSales(range) : Promise.resolve(null),
  ]).catch((error: unknown) => {
    throw withRequestId(error);
  });
  const todayTotals = totals(todayRes.status === 200 ? (todayRes.data.data?.days ?? []) : []);
  const days = rangeRes?.status === 200 ? (rangeRes.data.data?.days ?? []) : [];
  const top = rangeRes?.status === 200 ? (rangeRes.data.data?.topProducts ?? []) : [];
  const sum = totals(days);
  const best = bestDay(days);
  const avg = averageOrder(todayTotals.revenueVnd, todayTotals.orders);
  const tile = 'rounded-box flex flex-col gap-0.5 px-5 py-4';
  const filled = `${tile} bg-secondary text-secondary-content`;
  const outline = `${tile} bg-base-100 border-base-300 border`;
  const label = 'text-sm font-semibold opacity-80';
  const figure = 'text-[32px] leading-10 font-extrabold tabular-nums';
  const caption = 'text-[13px] leading-[18px] opacity-75';
  const rangeName =
    preset === 'month'
      ? capitalize(
          new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
            timeZone: 'Asia/Ho_Chi_Minh',
            month: 'long',
          }).format(new Date(`${range.from}T12:00:00+07:00`)),
        )
      : preset === 'custom'
        ? rangeLabel(range, locale)
        : t(`sales.${PRESET_KEY[preset as keyof typeof PRESET_KEY]}`);
  const card = 'border-base-300 bg-base-100 rounded-box overflow-hidden border';
  const th = 'text-base-content/70 px-4 py-2 text-[13px] leading-[18px] font-semibold';
  const td = 'px-4 py-2.5 text-sm';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-0.5">
        <h1 data-variable className="text-[28px] leading-9 font-bold">
          {t(`sales.greeting.${part}`, { name: givenName(me?.fullName ?? '') })}
        </h1>
        <p className="text-base-content/80 text-sm">{t('sales.sub')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={filled}>
          <span className={label}>{t('sales.todayOrders')}</span>
          <span data-variable className={figure}>
            {todayTotals.orders}
          </span>
          <span data-variable className={caption}>
            {t('sales.soFar', { time })}
          </span>
        </div>
        <div className={filled}>
          <span className={label}>{t('sales.todayRevenue')}</span>
          <span data-variable className={figure}>
            {formatVnd(todayTotals.revenueVnd, locale)}
          </span>
          <span className={caption}>{t('sales.paidCaption')}</span>
        </div>
        <div className={outline}>
          <span className={label}>{t('sales.average')}</span>
          <span data-variable className={figure}>
            {avg === null ? '—' : formatVnd(avg, locale)}
          </span>
          <span className={caption}>{t('sales.todayCaption')}</span>
        </div>
      </div>

      <section aria-labelledby="sales-title" className="flex flex-col gap-5">
        <RangePicker
          heading={
            <h2 id="sales-title" className="text-[22px] leading-[30px] font-bold">
              {t('sales.title')}
            </h2>
          }
          path="/admin"
          params={{}}
          presets={PRESETS}
          defaultPreset="7d"
          labels={{
            today: t('sales.today'),
            '7d': t('sales.days7'),
            '30d': t('sales.days30'),
            month: t('sales.month'),
            custom: t('sales.custom'),
          }}
          active={preset}
          custom={range}
          error={
            check.ok
              ? undefined
              : t('sales.tooLong', { count: check.reason === 'tooLong' ? check.days : 0 })
          }
          fromLabel={t('sales.from')}
          toLabel={t('sales.to')}
          applyLabel={t('sales.apply')}
          navLabel={t('sales.rangeNav')}
        />

        {check.ok && (
          <>
            <div className="grid items-start gap-4 sm:grid-cols-3">
              <div className={outline}>
                <span className={label}>{t('sales.rangeOrders', { range: rangeName })}</span>
                <span className={figure}>{sum.orders}</span>
              </div>
              <div className={outline}>
                <span className={label}>{t('sales.rangeRevenue', { range: rangeName })}</span>
                <span className={figure}>{formatVnd(sum.revenueVnd, locale)}</span>
              </div>
              <div className={outline}>
                <span className={label}>{t('sales.bestDay')}</span>
                <span className={figure}>{best ? weekdayLabel(best.day, locale) : '—'}</span>
                {best && (
                  <span className={`${caption} tabular-nums`}>
                    {formatVnd(best.revenueVnd, locale)}
                  </span>
                )}
              </div>
            </div>

            <div className="border-base-300 bg-base-100 rounded-box flex flex-col gap-2.5 border p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[17px] leading-6 font-semibold">{t('sales.chart')}</h3>
                <span className="text-base-content/80 text-sm font-medium">
                  {rangeLabel(range, locale)}
                </span>
              </div>
              <SalesChart days={days} dayLabel={(day) => dayLabel(day, locale)} />
            </div>

            <div className="grid items-start gap-4 lg:grid-cols-2">
              <div className={card}>
                <table className="w-full text-left">
                  <caption className="px-4 pt-3.5 pb-2.5 text-left font-semibold">
                    {t('sales.perDay')}
                  </caption>
                  <thead>
                    <tr className="bg-base-200">
                      <th scope="col" className={th}>
                        {t('sales.day')}
                      </th>
                      <th scope="col" className={`${th} text-right`}>
                        {t('sales.orders')}
                      </th>
                      <th scope="col" className={`${th} text-right`}>
                        {t('sales.revenue')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Newest first; a day with no sales is dimmed (at /70, still 4.5:1). */}
                    {[...days].reverse().map((d) => (
                      <tr key={d.day} className="border-base-300 border-t">
                        <td className={`${td} font-medium`}>{weekdayLabel(d.day, locale)}</td>
                        <td
                          className={`${td} text-right tabular-nums ${d.orders === 0 ? 'text-base-content/70' : ''}`}
                        >
                          {d.orders}
                        </td>
                        <td
                          className={`${td} text-right tabular-nums ${d.orders === 0 ? 'text-base-content/70' : ''}`}
                        >
                          {formatVnd(d.revenueVnd, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={card}>
                <table className="w-full text-left">
                  <caption className="px-4 pt-3.5 pb-2.5 text-left font-semibold">
                    {t('sales.top')}
                  </caption>
                  <thead>
                    <tr className="bg-base-200">
                      <th scope="col" className={th}>
                        {t('sales.product')}
                      </th>
                      <th scope="col" className={`${th} text-right`}>
                        {t('sales.qty')}
                      </th>
                      <th scope="col" className={`${th} text-right`}>
                        {t('sales.revenue')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {top.slice(0, 10).map((p) => (
                      <tr key={p.productId} className="border-base-300 border-t">
                        <td className={td}>{localized(p.productName, locale)}</td>
                        <td className={`${td} text-right tabular-nums`}>{p.qty}</td>
                        <td className={`${td} text-right tabular-nums`}>
                          {formatVnd(p.revenueVnd, locale)}
                        </td>
                      </tr>
                    ))}
                    {top.length === 0 && (
                      <tr className="border-base-300 border-t">
                        <td colSpan={3} className={td}>
                          {t('sales.noSales')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
