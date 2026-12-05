import { CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** The frames' Status Badge: an 8-px-radius tag, 4/12/4/10 padding, a dot (or a check) and 13 px words. */
const TAG =
  'rounded-selector inline-flex items-center gap-1.5 py-1 pr-3 pl-2.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap';
/** The quiet ones carry a hairline instead of a fill; one pixel less padding keeps them 26 px tall. */
const OUTLINED = 'border-base-content/35 border py-[3px] pr-[11px] pl-[9px]';

const STYLE: Record<string, string> = {
  PENDING: 'bg-warning text-warning-content',
  PAYMENT_FAILED: 'bg-error text-error-content',
  PAID: 'bg-info text-info-content',
  PREPARING: 'bg-secondary text-secondary-content',
  COMPLETED: `bg-base-200 ${OUTLINED}`,
  CANCELLED: `bg-base-100 line-through ${OUTLINED}`,
};

/**
 * The status as a label — never colour alone: a dot or a check precedes the words. READY is the
 * loud one (filled success, a check); CANCELLED is struck through.
 */
export function StatusBadge({ status }: Readonly<{ status: string }>) {
  const { t } = useTranslation('orders');
  const label = t(`status.${status}`);
  if (status === 'READY') {
    return (
      <span className={`${TAG} bg-success text-success-content font-bold`}>
        <CircleCheck aria-hidden size={16} />
        {label}
      </span>
    );
  }
  return (
    <span className={`${TAG} ${STYLE[status] ?? STYLE.PREPARING}`}>
      <span aria-hidden className="size-2 rounded-full bg-current opacity-85" />
      {label}
    </span>
  );
}
