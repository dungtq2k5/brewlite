import { Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isLongWait, waitLabel } from '@/lib/staff/wait';

/**
 * How long the order has been paid, as minutes. The warning is colour **and** the minutes text,
 * so it still reads without the colour.
 */
export function WaitChip({ minutes }: Readonly<{ minutes: number }>) {
  const { t } = useTranslation('staff');
  const label = waitLabel(minutes);
  const long = isLongWait(minutes);
  return (
    <span
      data-variable
      className={`inline-flex h-6 items-center gap-1 rounded-lg px-2 text-sm leading-[18px] font-bold tabular-nums ${
        long ? 'bg-warning text-warning-content' : 'bg-base-200'
      }`}
    >
      <Clock aria-hidden size={14} className="opacity-70" />
      {label.key === 'now' ? t('wait.now') : t('wait.min', { count: label.count })}
    </span>
  );
}
