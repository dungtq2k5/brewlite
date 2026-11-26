import { CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ORDER_NO_MARK, OrderNoText } from '../order/OrderNoText';

/**
 * *#1038 marked Ready · Undo · 5*, counting down. The request leaves the tablet when the 5 s end;
 * *Undo* puts the card back and nothing has reached the customer.
 */
export function UndoToast({
  orderNo,
  to,
  secondsLeft,
  onUndo,
}: Readonly<{
  orderNo: string;
  to: 'READY' | 'COMPLETED';
  secondsLeft: number;
  onUndo: () => void;
}>) {
  const { t } = useTranslation('staff');
  return (
    <div
      role="status"
      className="bg-neutral text-neutral-content fixed inset-x-4 bottom-20 z-40 mx-auto flex min-h-13 w-fit items-center gap-2.5 rounded-full py-1 pr-1.5 pl-4 shadow-[0_6px_10px_rgba(43,33,28,0.18)] sm:right-4 sm:bottom-6 sm:left-30"
    >
      <CircleCheck aria-hidden size={20} className="shrink-0" />
      <span className="text-[15px] leading-[22px] font-semibold tabular-nums">
        <OrderNoText text={t(`undo.${to}`, { no: ORDER_NO_MARK })} no={orderNo} />
      </span>
      <button
        type="button"
        onClick={onUndo}
        className="bg-neutral-content/14 h-11 rounded-full px-3.5 text-[15px] leading-[22px] font-bold whitespace-nowrap"
      >
        {/* The name keeps the visible text first (WCAG 2.5.3): *Undo · 5, sent in 5 seconds*. */}
        {t('undo.action')} · <span className="tabular-nums">{secondsLeft}</span>
        <span className="sr-only">{t('undo.label', { count: secondsLeft })}</span>
      </button>
    </div>
  );
}
