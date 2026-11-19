'use client';

import { Info, Minus, Plus, Sparkles, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QuoteResponseDto } from '@brewlite/api-client';
import { LOYALTY_POINT_VALUE_VND, MIN_PAYABLE_VND } from '@brewlite/contracts';
import { formatVnd } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { capLineFor, type PointsChoice } from '@/lib/checkout/points';

/**
 * Points at checkout (`113:1001`): a switch that uses all you can, *Use fewer* for a stepper.
 * Reads only the quote — hidden at a zero balance; the cap and why come from the server.
 */
export function PointsControl({
  quote,
  choice,
  onChange,
  warning,
}: Readonly<{
  quote: Pick<
    QuoteResponseDto,
    'pointsBalance' | 'pointsRedeemable' | 'pointsRedeemed' | 'pointsCapReason'
  >;
  choice: PointsChoice;
  onChange: (next: PointsChoice) => void;
  /** *Your balance changed — you now have N points.* after `POINTS_INSUFFICIENT`. */
  warning?: string | null;
}>) {
  const { t, i18n } = useTranslation('checkout');
  const locale = i18n.language as Locale;
  const id = useId();
  const [typing, setTyping] = useState<string | null>(null);
  if (quote.pointsBalance <= 0 && !warning) return null;

  const on = choice.mode !== 'off';
  const shown = on ? quote.pointsRedeemed : quote.pointsRedeemable;
  const amount = formatVnd(shown * LOYALTY_POINT_VALUE_VND, locale);
  const cap = capLineFor(quote, choice);
  const max = Math.max(1, quote.pointsRedeemable);
  const current = choice.mode === 'some' ? Math.min(choice.n, max) : quote.pointsRedeemed;
  const setN = (n: number) => onChange({ mode: 'some', n: Math.min(Math.max(1, n), max) });
  const stepper =
    'bg-base-100 grid size-11 place-items-center rounded-full disabled:cursor-not-allowed disabled:bg-transparent disabled:opacity-30';

  return (
    <section
      aria-labelledby={`${id}-label`}
      className={`rounded-box flex flex-col gap-2.5 p-4 ${on ? 'border-primary bg-secondary text-secondary-content border-[1.5px]' : 'border-base-300 bg-base-100 border'}`}
    >
      <div className="flex min-h-11 items-center gap-2.5">
        <Sparkles aria-hidden size={22} className="text-primary shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p id={`${id}-label`} className="text-base leading-[22px] font-bold">
            {on
              ? t('points.using', { count: shown, amount })
              : t('points.use', { count: shown, amount })}
          </p>
          <p className="text-[13px] leading-[18px] opacity-75">
            {t(warning ? 'points.haveNow' : 'points.have', { count: quote.pointsBalance })}
          </p>
        </div>
        <input
          type="checkbox"
          role="switch"
          className="toggle bg-base-content/45 text-base-100 checked:bg-primary checked:text-base-100 focus-visible:outline-primary me-3 border-0 [--size:1.625rem]"
          aria-label={t('points.switch', { count: quote.pointsBalance })}
          checked={on}
          disabled={quote.pointsRedeemable === 0}
          onChange={(e) => onChange(e.target.checked ? { mode: 'all' } : { mode: 'off' })}
        />
      </div>

      {on && choice.mode === 'all' && quote.pointsRedeemable > 1 && (
        <button
          type="button"
          className="text-primary -my-1 min-h-11 self-start text-sm font-semibold underline"
          onClick={() => setN(quote.pointsRedeemed)}
        >
          {t('points.fewer')}
        </button>
      )}

      {on && choice.mode === 'some' && (
        <div className="flex items-center gap-2.5">
          <div className="bg-base-200 border-base-300 inline-flex shrink-0 items-center rounded-full border px-0.5">
            <button
              type="button"
              className={stepper}
              aria-label={t('points.less')}
              disabled={current <= 1}
              onClick={() => setN(current - 1)}
            >
              <Minus aria-hidden size={20} />
            </button>
            <input
              inputMode="numeric"
              aria-label={t('points.number')}
              className="w-9 bg-transparent text-center text-[17px] leading-6 font-semibold tabular-nums"
              value={typing ?? String(current)}
              onFocus={() => setTyping(String(current))}
              onChange={(e) => setTyping(e.target.value.replace(/\D/g, ''))}
              onBlur={() => {
                if (typing && Number(typing) >= 1) onChange({ mode: 'some', n: Number(typing) }); // the server clips
                setTyping(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
            <button
              type="button"
              className={stepper}
              aria-label={t('points.more')}
              disabled={current >= max}
              onClick={() => setN(current + 1)}
            >
              <Plus aria-hidden size={20} />
            </button>
          </div>
          <p className="text-[13px] leading-[18px] opacity-80">
            {t('points.upTo', { max: quote.pointsRedeemable })}
          </p>
        </div>
      )}

      {/* The balance warning takes the cap line's place — the frame shows one note, never both. */}
      {cap && !warning && (
        <p className="flex items-center gap-1.5 text-[13px] leading-[18px] font-medium">
          <Info aria-hidden size={16} className="shrink-0" />
          {t(`points.cap.${cap}`, { min: formatVnd(MIN_PAYABLE_VND, locale) })}
        </p>
      )}
      {warning && (
        <p
          role="alert"
          className="bg-warning text-warning-content flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] leading-[18px] font-medium"
        >
          <TriangleAlert aria-hidden size={16} className="shrink-0" />
          {warning}
        </p>
      )}
    </section>
  );
}
