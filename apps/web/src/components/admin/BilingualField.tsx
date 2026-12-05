'use client';

import { CircleAlert } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { PairIssue } from '@/lib/admin/bilingual';

/** A field's error line (`95:859`): a 16 px alert icon, then 13 px words in the error colour. */
export function FieldError({ id, children }: Readonly<{ id?: string; children: ReactNode }>) {
  return (
    <p id={id} className="text-error flex gap-1.5 text-[13px] leading-[18px] font-medium">
      <CircleAlert aria-hidden size={16} className="mt-px shrink-0" />
      {children}
    </p>
  );
}

/**
 * An English / Vietnamese pair side by side (`95:859`), one `maxLength` for both, an error under
 * each language. The issues come from `checkPair` (before anything is sent); `serverErrors` are
 * what the API said (*another product already uses this English name*).
 */
export function BilingualField({
  label,
  required = false,
  max,
  kind = 'input',
  value,
  onChange,
  issues = [],
  serverErrors = {},
  noun = 'name',
  placeholder,
}: Readonly<{
  label: string;
  required?: boolean;
  max: number;
  kind?: 'input' | 'textarea';
  value: { en: string; vi: string };
  onChange: (next: { en: string; vi: string }) => void;
  issues?: readonly PairIssue[];
  serverErrors?: { en?: string; vi?: string };
  /** Which sentence a missing language reads as: *the Vietnamese name* or *…description*. */
  noun?: 'name' | 'description';
  /** The new product's hints in the empty boxes (`100:1968`). */
  placeholder?: { en: string; vi: string };
}>) {
  const { t } = useTranslation('admin');
  const id = useId();

  const errorOf = (language: 'en' | 'vi'): string | undefined => {
    const issue = issues.find((i) => i.language === language);
    if (issue?.kind === 'tooLong') return t('bilingual.tooLong', { max: issue.max });
    if (issue?.kind === 'missing') {
      const key = `${language === 'vi' ? 'addVi' : 'addEn'}${noun === 'description' ? 'Description' : ''}`;
      return t(`bilingual.${key}`);
    }
    return serverErrors[language];
  };

  const Control = kind === 'textarea' ? 'textarea' : 'input';
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1.5 text-sm font-semibold">
        {label} {/* The frame's hint ink is 60 %; 72 % keeps it at 4.5:1. */}
        <span className="text-base-content/72 ml-0.5 text-[13px] leading-[18px] font-normal">
          {required ? t('bilingual.required') : t('bilingual.optional')} ·{' '}
          {t('bilingual.upTo', { max })}
        </span>
      </legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['en', 'vi'] as const).map((language) => {
          const error = errorOf(language);
          const fieldId = `${id}-${language}`;
          return (
            <div key={language} className="flex flex-col gap-1.5">
              <label
                htmlFor={fieldId}
                className="bg-base-200 text-base-content/80 w-fit rounded-md px-1.5 text-xs leading-[18px] font-semibold"
              >
                {t(`bilingual.${language}`)}
              </label>
              <Control
                id={fieldId}
                lang={language}
                value={value[language]}
                placeholder={placeholder?.[language]}
                maxLength={max}
                rows={kind === 'textarea' ? 3 : undefined}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${fieldId}-error` : undefined}
                onChange={(e) => onChange({ ...value, [language]: e.target.value })}
                className={`${kind === 'textarea' ? 'textarea' : 'input'} w-full text-[15px] ${error ? `${kind === 'textarea' ? 'textarea' : 'input'}-error` : ''}`}
              />
              {error && <FieldError id={`${fieldId}-error`}>{error}</FieldError>}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
