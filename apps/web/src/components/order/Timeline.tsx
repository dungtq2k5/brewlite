import type { OrderResponseDto } from '@brewlite/api-client';
import { useTranslation } from 'react-i18next';
import { clockTime } from '@/lib/order/deadline';

/** `history` as an ordered list with a rail: what, then when (Vietnam time) · by whom. The last row is "now". */
export function Timeline({ history }: Readonly<{ history: OrderResponseDto['history'] }>) {
  const { t } = useTranslation('orders');
  if (history.length === 0) return null;
  return (
    <section aria-labelledby="timeline-title" className="flex flex-col gap-2 pt-1 lg:pt-0">
      <h2
        id="timeline-title"
        className="text-lg leading-[26px] font-semibold lg:text-xl lg:leading-7"
      >
        {t('order.timeline.heading')}
      </h2>
      <ol className="flex flex-col gap-2">
        {history.map((item, index) => {
          const current = index === history.length - 1;
          const actor = t(`order.timeline.actor.${item.actorType}`, { defaultValue: '' });
          return (
            <li
              key={`${item.toStatus}-${item.createdAt}`}
              aria-current={current ? 'step' : undefined}
              className="flex gap-3"
            >
              <span aria-hidden className="flex w-4 shrink-0 flex-col items-center">
                <span
                  className={`shrink-0 rounded-full ${current ? 'bg-primary border-secondary size-3.5 border-[3px]' : 'bg-base-300 size-2.5'}`}
                />
                {!current && <span className="bg-base-300 w-0.5 flex-1" />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 pb-4">
                <p
                  className={`text-[15px] leading-[22px] ${current ? 'font-bold' : 'font-semibold'}`}
                >
                  {t(`order.timeline.status.${item.toStatus}`)}
                </p>
                {/* The whole line is the mask hook: a box as wide as the column, whatever the time. */}
                <p
                  data-variable
                  className="text-base-content/72 text-[13px] leading-[18px] tabular-nums"
                >
                  {clockTime(item.createdAt)}
                  {actor && ` · ${actor}`}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
