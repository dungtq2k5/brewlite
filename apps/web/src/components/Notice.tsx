import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

const TYPE = {
  info: { className: 'bg-info text-info-content', Icon: Info },
  success: { className: 'bg-success text-success-content', Icon: CircleCheck },
  warning: { className: 'bg-warning text-warning-content', Icon: TriangleAlert },
  error: { className: 'bg-error text-error-content', Icon: CircleAlert },
} as const;

/**
 * The frames' filled Alert: an icon, then 15 px words, on the status colour. Presentational — the
 * caller gives the words their role (a heading, an alert, a live region).
 */
export function Notice({
  type,
  children,
}: Readonly<{ type: keyof typeof TYPE; children: ReactNode }>) {
  const { className, Icon } = TYPE[type];
  return (
    <div
      className={`rounded-box flex items-start gap-3 px-4 py-3.5 text-[15px] leading-[22px] font-medium ${className}`}
    >
      <Icon aria-hidden size={22} className="shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
