'use client';

import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PRODUCT_IMAGE_MAX_BYTES } from '@brewlite/contracts';
import { FieldError } from './BilingualField';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export type PhotoChoice = { kind: 'unchanged' } | { kind: 'set'; file: File } | { kind: 'clear' };

/**
 * The photo section's picker (`100:…`): checks the type and the 2 MB limit **before** anything is
 * sent, previews the chosen file in both crops (1:1 menu card, 16:10 product page) from an object
 * URL (the CSP allows `blob:`), and only records the choice — the upload happens on *Save*.
 */
export function ImageUploader({
  currentUrl,
  choice,
  onChange,
  disabled = false,
  uploading = false,
}: Readonly<{
  currentUrl: string | null;
  choice: PhotoChoice;
  onChange: (next: PhotoChoice) => void;
  disabled?: boolean;
  /** The save is sending the chosen file (frame 100:2304). */
  uploading?: boolean;
}>) {
  const { t } = useTranslation('admin');
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const last = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (last.current) URL.revokeObjectURL(last.current);
    },
    [],
  );

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError(t('photo.wrongType'));
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) return setError(t('photo.tooBig'));
    setError(null);
    if (last.current) URL.revokeObjectURL(last.current);
    last.current = URL.createObjectURL(file);
    setPreview(last.current);
    onChange({ kind: 'set', file });
  };

  const shown = choice.kind === 'set' ? preview : choice.kind === 'clear' ? null : currentUrl;
  const open = () => input.current?.click();
  return (
    <div className="flex flex-col gap-2.5">
      {shown ? (
        // Frame 100:1600: both crops, the actions in a column beside them.
        <div className="flex flex-wrap items-start gap-4">
          {(
            [
              ['photo.menuCard', 'aspect-square w-40'],
              ['photo.productPage', 'aspect-[16/10] w-64'],
            ] as const
          ).map(([label, size]) => (
            <figure key={label} className="flex flex-col gap-1.5">
              <div className={`bg-base-200 relative overflow-hidden rounded-[14px] ${size}`}>
                {/* A background, not an <img>: a blob: preview is not something next/image can optimise. */}
                <div
                  role="img"
                  aria-label={choice.kind === 'set' ? t('photo.alt') : t('photo.current')}
                  className="size-full bg-cover bg-center"
                  style={{ backgroundImage: `url("${shown}")` }}
                />
                {uploading && <div aria-hidden className="bg-base-100/55 absolute inset-0" />}
              </div>
              <figcaption className="text-base-content/72 text-xs font-medium">
                {t(label)}
              </figcaption>
            </figure>
          ))}
          {uploading ? (
            // The upload runs inside the save; its progress is not reported, so the bar runs.
            <div className="flex w-[150px] flex-col gap-2">
              <p className="text-sm font-semibold">{t('photo.uploading')}</p>
              <progress
                className="progress progress-primary h-2"
                aria-label={t('photo.uploading')}
              />
            </div>
          ) : (
            <div className="flex flex-col items-start gap-2">
              <button
                type="button"
                className="btn btn-secondary min-h-11"
                disabled={disabled}
                onClick={open}
              >
                {t('photo.replace')}
              </button>
              <button
                type="button"
                className="btn btn-ghost min-h-11"
                disabled={disabled}
                onClick={() => {
                  setError(null);
                  onChange(choice.kind === 'set' ? { kind: 'unchanged' } : { kind: 'clear' });
                }}
              >
                {choice.kind === 'set' ? t('action.cancel') : t('photo.remove')}
              </button>
            </div>
          )}
        </div>
      ) : (
        // Frame 100:1968: one dashed drop zone; a click opens the file picker.
        <button
          type="button"
          disabled={disabled}
          onClick={open}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
          className={`rounded-box flex h-40 flex-col items-center justify-center gap-2 border-2 border-dashed ${
            error ? 'border-error' : 'border-base-300'
          }`}
        >
          <Sparkles aria-hidden size={28} />
          <span className="font-semibold">{t('photo.drop')}</span>
          <span className="text-base-content/72 text-[13px] leading-[18px]">
            {t('photo.formats')}
          </span>
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept={TYPES.join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-label={t('photo.choose')}
        disabled={disabled}
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {choice.kind === 'set' && !uploading && <p className="text-sm">{t('photo.pending')}</p>}
      {choice.kind === 'clear' && <p className="text-sm">{t('photo.removing')}</p>}
      {error && (
        <div role="alert">
          <FieldError>{error}</FieldError>
        </div>
      )}
    </div>
  );
}
