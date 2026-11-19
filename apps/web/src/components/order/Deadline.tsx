'use client';

import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ANNOUNCE_AT_MINUTES, deadlineView, msToNextMinute } from '@/lib/order/deadline';

const TONE = {
  counting: 'bg-base-300',
  warning: 'bg-warning text-warning-content',
  passed: 'bg-error/8 text-error',
} as const;

/**
 * *Pay by 14:35* over *12 min left*, recomputed on the minute. Not a live region (it would chatter);
 * the page's polite region hears one announcement, at two minutes, through `onAnnounce`.
 */
export function Deadline({
  expiresAt,
  onPassed,
  onAnnounce,
}: Readonly<{
  expiresAt: string;
  onPassed: () => void;
  onAnnounce: (text: string) => void;
}>) {
  const { t } = useTranslation('orders');
  const [now, setNow] = useState(() => Date.now());

  // A new deadline (payment starting moves it) is read at once, in a timer — not in the effect body.
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), 0);
    return () => clearTimeout(timer);
  }, [expiresAt]);

  useEffect(() => {
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(msToNextMinute(expiresAt, now), 250),
    );
    return () => clearTimeout(timer);
  }, [expiresAt, now]);

  const view = deadlineView(expiresAt, now);
  const passed = view.state === 'passed';
  const minutes = view.state === 'passed' ? 0 : view.minutes;

  useEffect(() => {
    if (passed) onPassed();
  }, [passed, onPassed]);
  useEffect(() => {
    if (minutes === ANNOUNCE_AT_MINUTES)
      onAnnounce(t('order.deadline.announce', { count: minutes }));
  }, [minutes, onAnnounce, t]);

  const warning = view.state === 'warning';
  // Frame Deadline: a 12-px-radius box, the clock, then the time over what it means — sand while
  // counting, the warning fill under three minutes, a soft error tint once it has passed.
  const tone = TONE[view.state];
  return (
    <div className={`rounded-field flex items-center gap-2.5 px-3.5 py-2.5 ${tone}`}>
      <Clock aria-hidden size={20} className="shrink-0" />
      <p data-variable={!passed || undefined} className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] leading-[22px] font-semibold">
          {view.state === 'passed'
            ? t('order.deadline.passed')
            : t('order.deadline.time', { time: view.time })}
        </span>
        <span
          className={`text-[13px] leading-[18px] ${passed || warning ? '' : 'text-base-content/75'}`}
        >
          {view.state === 'passed'
            ? // Shown only while the order is still payable: the expiry job has not cancelled it yet.
              t('order.deadline.releasing')
            : t(warning ? 'order.deadline.warning' : 'order.deadline.left', {
                count: view.minutes,
              })}
        </span>
      </p>
    </div>
  );
}
