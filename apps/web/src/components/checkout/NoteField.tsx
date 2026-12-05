'use client';

import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ORDER_NOTE_MAX_LENGTH } from '@brewlite/contracts';

/** Optional, up to 200 characters; the counter shows from 160. */
export function NoteField({
  value,
  onChange,
}: Readonly<{ value: string; onChange: (next: string) => void }>) {
  const { t } = useTranslation('checkout');
  const id = useId();
  const nearLimit = value.length >= 160;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {t('note.label')}{' '}
        <span className="text-base-content/72 ms-0.5 font-normal">{t('note.optional')}</span>
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={ORDER_NOTE_MAX_LENGTH}
        rows={3}
        placeholder={t('note.placeholder')}
        className="textarea border-base-content/50 focus:outline-primary h-22 min-h-22 w-full px-3.5 py-2.5 text-base leading-6 focus:border-transparent focus:outline-2 focus:outline-offset-[-2px]"
      />
      {nearLimit && (
        <p className="mt-1 text-right text-xs tabular-nums" aria-live="polite">
          {t('note.counter', { count: value.length, max: ORDER_NOTE_MAX_LENGTH })}
        </p>
      )}
    </div>
  );
}
