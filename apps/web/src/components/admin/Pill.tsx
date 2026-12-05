import type { ReactNode } from 'react';

/** The menu tables' status pill (`97:21`, `98:911`): 24 px, an 8 px dot, 13 px words. */
export function Pill({
  fill,
  dot,
  children,
}: Readonly<{ fill: string; dot: string; children: ReactNode }>) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg py-[3px] pr-3 pl-2.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap ${fill}`}
    >
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />
      {children}
    </span>
  );
}

/** The page's *Deleted* chip (frame: the light gold when on). */
export const deletedChip = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-full border border-base-300 px-3.5 text-sm ${
    on ? 'bg-secondary font-semibold' : 'bg-base-100 font-medium'
  }`;

/** A row's 44 px text action (*Edit*, *Delete*, *Restore*). */
export const rowAction = 'min-h-11 px-2 text-sm font-semibold underline';
