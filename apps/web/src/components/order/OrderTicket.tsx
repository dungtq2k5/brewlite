import { useTranslation } from 'react-i18next';

const SIZE = {
  // 320 × 104: `#` in a 64-px stub, the number 56 px (frame Order Number, large).
  large: {
    box: 'h-[104px] w-80 rounded-xl',
    notch: 'size-6',
    ends: ['-left-3', '-right-3'],
    hash: 'w-16 text-[37px] leading-[66px] font-light',
    cut: 'h-[72px] border-l-[1.5px]',
    no: 'pr-5 text-[56px] leading-[62px] tracking-[-0.02em]',
  },
  medium: {
    box: 'h-16 w-[220px] rounded-2xl',
    notch: 'size-4',
    ends: ['-left-2', '-right-2'],
    hash: 'w-1/4 text-2xl font-medium',
    cut: 'h-3/5 border-l',
    no: 'text-4xl',
  },
  // 136 × 40: the history row's (frame Order Row).
  small: {
    box: 'h-10 w-[136px] rounded-xl',
    notch: 'size-3',
    ends: ['-left-1.5', '-right-1.5'],
    hash: 'w-[27px] text-sm leading-6 font-light',
    cut: 'h-5 border-l',
    no: 'text-[22px] leading-6 tracking-[-0.02em]',
  },
} as const;

/**
 * The pickup ticket — BrewLite's signature: a flat golden stub, `#` and the number either side of
 * a perforation, a notch cut into each end. Its accessible name is the whole phrase ("Order 1042");
 * the drawing is decoration. On the READY card the notches show the card's green.
 */
export function OrderTicket({
  orderNo,
  size,
  tone = 'plain',
  align = 'center',
}: Readonly<{
  orderNo: string;
  size: keyof typeof SIZE;
  tone?: 'plain' | 'ready';
  /** `start` for a ticket inside a card (the board); `center` on a page. */
  align?: 'center' | 'start';
}>) {
  const { t } = useTranslation('orders');
  const s = SIZE[size];
  const notch = `absolute top-1/2 -translate-y-1/2 rounded-full ${s.notch} ${tone === 'ready' ? 'bg-success' : 'bg-base-100'}`;
  return (
    <div
      role="img"
      aria-label={t('order.ticket', { no: orderNo })}
      className={`bg-secondary text-secondary-content relative flex shrink-0 items-center ${align === 'center' ? 'mx-auto' : ''} ${s.box}`}
    >
      {s.ends.map((end) => (
        <span key={end} aria-hidden className={`${notch} ${end}`} />
      ))}
      <span aria-hidden className={`shrink-0 text-center ${s.hash}`}>
        #
      </span>
      <span aria-hidden className={`border-secondary-content/35 border-dashed ${s.cut}`} />
      <span
        aria-hidden
        data-variable
        className={`flex-1 text-center font-extrabold tabular-nums ${s.no}`}
      >
        {orderNo}
      </span>
    </div>
  );
}
