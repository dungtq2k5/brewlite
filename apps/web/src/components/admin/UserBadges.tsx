'use client';

import { useTranslation } from 'react-i18next';
import { formatDay } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import type { UserStatus } from '@/lib/admin/user-status';

/** The frames' badge (`96:861`): an 8-px-radius tag, 4/12/4/10 padding, an 8-px dot and 13 px words. */
const PILL =
  'rounded-selector inline-flex items-center gap-1.5 py-1 pr-3 pl-2.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap';
const dot = (color = 'bg-current') => (
  <span aria-hidden className={`size-2 shrink-0 rounded-full ${color}`} />
);

/** Customer is outlined; Staff beige; Admin the brand brown. */
export function RoleBadge({ role }: Readonly<{ role: string }>) {
  const { t } = useTranslation('admin');
  const style =
    role === 'ADMIN'
      ? 'bg-primary text-primary-content'
      : role === 'STAFF'
        ? 'bg-secondary text-secondary-content'
        : 'bg-base-200 border-base-content/35 border py-[3px] pr-[11px] pl-[9px]';
  return (
    <span className={`${PILL} ${style}`}>
      {dot()}
      {t(`users.role.${role}`)}
    </span>
  );
}

/** The last locked day is the one *before* `until` (a lock ends as the next Vietnam day starts). */
export const lastLockedDay = (until: string) => new Date(Date.parse(until) - 60_000).toISOString();

/** *Active* / *Locked until 15 Nov* / *Locked until unlocked* / *Deactivated* (`96:861`) — dot and words. */
export function UserStatusBadge({ status }: Readonly<{ status: UserStatus }>) {
  const { t, i18n } = useTranslation('admin');
  const locale = i18n.language as Locale;
  // Active is a green tint (its words stay ink: the frame's green words are 4.2:1 on the tint);
  // locked is filled amber, deactivated filled ink.
  const active = status.kind === 'active';
  const [pill, label] = active
    ? ['bg-success/12', t('users.status.active')]
    : status.kind === 'deactivated'
      ? ['bg-neutral text-neutral-content', t('users.status.deactivated')]
      : [
          'bg-warning text-warning-content',
          status.until
            ? t('users.status.lockedUntil', {
                day: formatDay(lastLockedDay(status.until), locale),
              })
            : t('users.status.locked'),
        ];
  return (
    <span className={`${PILL} ${pill}`}>
      {dot(active ? 'bg-success' : undefined)}
      {label}
    </span>
  );
}
