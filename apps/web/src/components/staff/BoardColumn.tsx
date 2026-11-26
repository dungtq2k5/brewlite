import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { BoardStatus } from '@/lib/staff/board';

const DOT = {
  PAID: 'bg-info',
  PREPARING: 'bg-secondary border-secondary-content border-[1.5px]',
  READY: 'bg-success',
} as const;

/**
 * A column: a sticky header (*Paid 3*) over a body that scrolls on its own. On a phone the tabs
 * already name the column and carry its count, so the header is not repeated.
 */
export function BoardColumn({
  status,
  count,
  hidden,
  children,
}: Readonly<{ status: BoardStatus; count: number; hidden: boolean; children: ReactNode }>) {
  const { t } = useTranslation('staff');
  return (
    <section
      aria-labelledby={`col-${status}`}
      className={`min-h-0 flex-col gap-2 max-sm:w-full sm:flex sm:w-70 sm:shrink-0 sm:snap-start lg:w-auto lg:shrink ${
        hidden ? 'max-sm:hidden' : 'flex'
      }`}
    >
      <h2
        id={`col-${status}`}
        className="bg-base-200 sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2.5 pl-1 text-xl leading-7 font-bold max-sm:hidden"
      >
        <span aria-hidden className={`size-3 rounded-full ${DOT[status]}`} />
        {t(`column.${status}`)}
        <span
          data-variable
          className="bg-neutral text-neutral-content rounded-full px-2.5 py-0.5 text-[15px] leading-5 tabular-nums"
        >
          {count}
        </span>
      </h2>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">{children}</div>
    </section>
  );
}
