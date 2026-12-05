'use client';

import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { getLive, getLiveOnServer, subscribeLive } from '@/lib/staff/live-status';

// 15 px on the tablet, 14 on a phone; the dot carries the colour, the words stay ink.
const TEXT =
  'flex items-center gap-1.5 text-[15px] leading-[22px] font-semibold max-sm:text-sm max-sm:leading-5';

/** *● Live* / *Reconnecting…* in the top bar — only while a board is following the stream. */
export function LiveBadge() {
  const { t } = useTranslation('staff');
  const { active, live, reconnecting } = useSyncExternalStore(
    subscribeLive,
    getLive,
    getLiveOnServer,
  );
  if (!active) return null;
  if (reconnecting) {
    return (
      <span role="status" className={`${TEXT} text-base-content/75`}>
        <span aria-hidden className="bg-base-content/40 size-2.5 rounded-full" />
        {t('reconnecting')}
      </span>
    );
  }
  return live ? (
    <span className={TEXT}>
      <span aria-hidden className="bg-success size-2.5 rounded-full" />
      {t('live')}
    </span>
  ) : null;
}
