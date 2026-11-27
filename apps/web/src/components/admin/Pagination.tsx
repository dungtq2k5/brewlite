import Link from 'next/link';
import { getT } from '@/i18n/server';
import { hrefWith, pageCount, pageRange, pageWindow } from '@/lib/admin/list-params';

/**
 * *21–40 of 132* with *‹ Previous*, the page numbers and *Next ›* — links, so the page is a shareable
 * address (`96:921`). 44 px bordered buttons with 10 px corners, the current page filled
 * (`104:3764`). One page needs no pager (`105:5395`); a page past the end still gets one, to go back.
 */
export async function Pagination({
  path,
  current,
  page,
  pageSize,
  total,
  defaults,
}: Readonly<{
  path: string;
  current: Record<string, string>;
  page: number;
  pageSize: number;
  total: number;
  defaults?: Record<string, string>;
}>) {
  const { t } = await getT('admin');
  const range = pageRange(page, pageSize, total);
  const last = pageCount(pageSize, total);
  if (!range || (last === 1 && page === 1)) return null;
  const go = (to: number) =>
    hrefWith(path, current, { page: String(to) }, { page: '1', ...defaults });
  const button =
    'grid h-11 min-w-11 place-items-center rounded-[10px] border px-3 text-sm leading-5 font-medium';
  const link = `${button} border-base-300 hover:bg-base-200`;
  // Not reachable, so not a contrast target (axe skips `aria-disabled`).
  const off = `${button} border-base-300 text-base-content/40`;
  return (
    <nav aria-label={t('list.pages')} className="flex items-center justify-between gap-2 pt-2">
      <p className="text-base-content/72 text-sm leading-5 font-medium tabular-nums">
        {t('list.range', range)}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={go(page - 1)} className={link} replace>
            {t('list.prev')}
          </Link>
        ) : (
          <span aria-disabled="true" className={off}>
            {t('list.prev')}
          </span>
        )}
        {pageWindow(page, last).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} aria-hidden className={`${button} border-transparent`}>
              …
            </span>
          ) : n === page ? (
            <span
              key={n}
              aria-current="page"
              className={`${button} bg-primary text-primary-content border-primary font-bold`}
            >
              {n}
            </span>
          ) : (
            <Link
              key={n}
              href={go(n)}
              className={link}
              replace
              aria-label={`${t('list.pages')} ${n}`}
            >
              {n}
            </Link>
          ),
        )}
        {page < last ? (
          <Link href={go(page + 1)} className={link} replace>
            {t('list.next')}
          </Link>
        ) : (
          <span aria-disabled="true" className={off}>
            {t('list.next')}
          </span>
        )}
      </div>
    </nav>
  );
}
