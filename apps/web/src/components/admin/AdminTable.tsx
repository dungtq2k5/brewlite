import type { ReactNode } from 'react';

/**
 * A real `<table>` (handoff §6): a caption, `th scope="col"`, the row's link on its first cell.
 * The caption is for assistive tech; the page's own heading is what people see.
 *
 * The frames' table (`105:5029`): a 44 px header, 16 px at the row's ends and 12 px between cells,
 * rows 64 px tall. The menu tables (categories, products, toppings) take `rows="fit"`: their rows
 * are as tall as a 44 px thumb or control plus 8 px above and below (60 px, `98:911`).
 */
export function AdminTable({
  caption,
  rows = 'tall',
  children,
}: Readonly<{ caption: string; rows?: 'tall' | 'fit'; children: ReactNode }>) {
  return (
    <div className="border-base-300 bg-base-100 rounded-box overflow-hidden border">
      <table className={`w-full table-auto text-left ${rows === 'tall' ? '[&_td]:h-16' : ''}`}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

// 6 px a side makes the 12 px between cells; the row's ends get 16 px.
const cell = 'px-1.5 first:pl-4 last:pr-4';

/** The column's name: 13/18 at 72 % (the frames' 70 % is under 4.5:1 on the header's fill). */
export const Th = ({
  children,
  className = '',
}: Readonly<{ children?: ReactNode; className?: string }>) => (
  <th
    scope="col"
    className={`bg-base-200 text-base-content/72 h-11 text-[13px] leading-[18px] font-semibold ${cell} ${className}`}
  >
    {children}
  </th>
);

export const Td = ({
  children,
  className = '',
}: Readonly<{ children?: ReactNode; className?: string }>) => (
  <td className={`border-base-300 border-t py-2 align-middle ${cell} ${className}`}>{children}</td>
);
