'use client';

import { Check, CircleAlert } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PROMO_CODE_MAX_LENGTH } from '@brewlite/contracts';

/**
 * The code is typed into component state and sent on *Apply* (the gateway trims and upper-cases
 * it). Applied, the field becomes the code with the amount it takes off and *Remove*.
 */
export function PromoField({
  value,
  onChange,
  onApply,
  onRemove,
  applying,
  appliedLabel,
  error,
}: Readonly<{
  value: string;
  onChange: (next: string) => void;
  onApply: () => void;
  onRemove: () => void;
  applying: boolean;
  /** `WELCOME10 · −₫21,000` when a code is applied and the quote took it. */
  appliedLabel: string | null;
  error: string | null;
}>) {
  const { t } = useTranslation('checkout');
  const id = useId();

  if (appliedLabel) {
    return (
      <div>
        <p className="mb-1.5 text-sm font-semibold">{t('promo.label')}</p>
        {/* The frame's 10 % tint leaves the green text under 4.5:1 — 5 % keeps it readable. */}
        <div className="bg-success/5 border-success/50 rounded-field flex min-h-11 items-center gap-2 border pr-1 pl-3.5">
          <Check aria-hidden size={18} className="text-success shrink-0" />
          <span className="text-success min-w-0 flex-1 text-[15px] leading-[22px] font-semibold">
            {appliedLabel}
          </span>
          <button
            type="button"
            onClick={onRemove}
            className="min-h-11 px-3 text-sm font-semibold underline"
          >
            {t('promo.remove')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {t('promo.label')}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={PROMO_CODE_MAX_LENGTH}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('promo.placeholder')}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`input border-base-content/50 flex-1 text-base ${error ? 'input-error border-2' : ''}`}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (value.trim() !== '') onApply();
            }
          }}
        />
        <button
          type="button"
          onClick={onApply}
          disabled={applying}
          className="btn btn-secondary text-base"
        >
          {applying ? t('promo.applying') : t('promo.apply')}
        </button>
      </div>
      <p
        id={`${id}-error`}
        aria-live="polite"
        className={`text-error text-sm font-medium ${error ? 'mt-1.5 flex items-center gap-1.5' : ''}`}
      >
        {error && <CircleAlert aria-hidden size={16} className="shrink-0" />}
        {error}
      </p>
    </div>
  );
}
