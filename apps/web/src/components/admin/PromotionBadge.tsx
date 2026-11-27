'use client';

import { useTranslation } from 'react-i18next';
import type { PromotionState } from '@/lib/admin/promotion-state';

/** The Status Badge's shape (`order/StatusBadge.tsx`): an 8-px tag, 4/12/4/10 padding, 13-px words. */
const TAG =
  'rounded-selector inline-flex items-center gap-1.5 py-1 pr-3 pl-2.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap';

/**
 * `102:3328`: running and scheduled are a 12 % tint, used up and switched off are filled, ended has
 * a hairline. Running keeps ink words — the frame's green on its tint is 4.2:1, under AA.
 */
const STYLE: Record<PromotionState, { tag: string; dot: string }> = {
  running: { tag: 'bg-success/12', dot: 'bg-success' },
  scheduled: { tag: 'bg-info/12 text-info', dot: 'bg-info' },
  usedUp: { tag: 'bg-warning text-warning-content', dot: 'bg-current opacity-85' },
  ended: {
    tag: 'bg-base-200 border-base-content/35 border py-[3px] pr-[11px] pl-[9px]',
    dot: 'bg-current opacity-85',
  },
  switchedOff: { tag: 'bg-neutral text-neutral-content', dot: 'bg-current opacity-85' },
};

/** The state as a tag with a dot *and* the word (`96:843`) — never colour alone. */
export function PromotionBadge({ state }: Readonly<{ state: PromotionState }>) {
  const { t } = useTranslation('admin');
  return (
    <span className={`${TAG} ${STYLE[state].tag}`}>
      <span aria-hidden className={`size-2 rounded-full ${STYLE[state].dot}`} />
      {t(`promo.state.${state}`)}
    </span>
  );
}
