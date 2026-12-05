import { axisTicks, barShares, type Day } from '@/lib/admin/sales';

/**
 * Plain CSS bars (`106:6072`): one per day on four gridlines, its height a share of the busiest day
 * (the top line left as headroom), a thin base line for a zero day, and the axis naming a day a
 * week. Decoration only (`aria-hidden`) — the per-day table under it is the accessible equivalent
 * (decision 12). No chart library.
 */
export function SalesChart({
  days,
  dayLabel,
}: Readonly<{ days: readonly Day[]; dayLabel: (day: string) => string }>) {
  const shares = barShares(days);
  const ticks = axisTicks(days.length);
  const last = days.length - 1;
  return (
    <div aria-hidden className="flex flex-col gap-2.5">
      <div className="relative h-45">
        {['top-0', 'top-[58px]', 'top-[116px]', 'top-[174px]'].map((top) => (
          <span key={top} className={`bg-base-300 absolute inset-x-0 h-px ${top}`} />
        ))}
        <div className="absolute inset-x-0 top-0 bottom-px flex items-end">
          {days.map((d, i) => (
            <div key={d.day} className="flex h-full min-w-0 flex-1 items-end justify-center">
              <div
                className={`w-2/3 max-w-15 ${shares[i]! > 0 ? 'bg-primary' : 'bg-base-300'}`}
                style={{ height: shares[i]! > 0 ? `${Math.max(shares[i]! * 83, 1)}%` : '2px' }}
              />
            </div>
          ))}
        </div>
      </div>
      <div
        className="text-base-content/70 grid text-xs font-medium whitespace-nowrap"
        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
      >
        {ticks.map((i) => (
          <span
            key={i}
            style={{ gridColumnStart: i + 1, gridRowStart: 1 }}
            className={
              i === 0
                ? 'justify-self-start'
                : i === last
                  ? 'justify-self-end'
                  : 'justify-self-center'
            }
          >
            {dayLabel(days[i]!.day)}
          </span>
        ))}
      </div>
    </div>
  );
}
