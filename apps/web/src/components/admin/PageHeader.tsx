import type { ReactNode } from 'react';

/** The menu pages' header (`97:21`): a 28 px title over a 14 px line, the main action beside. */
export function PageHeader({
  title,
  intro,
  children,
}: Readonly<{ title: string; intro: string; children?: ReactNode }>) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-[28px] leading-9 font-bold">{title}</h1>
        <p className="text-base-content/72 text-sm">{intro}</p>
      </div>
      {children}
    </div>
  );
}
