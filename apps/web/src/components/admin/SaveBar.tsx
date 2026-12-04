'use client';

import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Section } from '@/lib/admin/product-save';

export type SaveBarState =
  | { kind: 'new' }
  | { kind: 'unsaved'; sections: readonly Section[] }
  | { kind: 'saving' }
  | { kind: 'partial'; saved: readonly Section[]; failed: readonly Section[] }
  | { kind: 'saved' };

/**
 * The sticky bar (`95:1054`): appears once anything changed and names the sections; *Discard*
 * resets everything; after a partial failure it names what saved, what did not, and offers
 * *Retry <section>* for the first failure.
 */
export function SaveBar({
  state,
  onSave,
  onDiscard,
  onRetry,
  create = false,
}: Readonly<{
  state: SaveBarState;
  onSave: () => void;
  onDiscard: () => void;
  onRetry: (section: Section) => void;
  /** A new product: the main button is *Create product* (`100:1968`). */
  create?: boolean;
}>) {
  const { t } = useTranslation('admin');
  const name = (s: Section) => t(`editor.${s}`);
  const list = (sections: readonly Section[]) => sections.map(name).join(t('saveBar.and'));

  let message: string;
  if (state.kind === 'saving') message = t('saveBar.saving');
  else if (state.kind === 'saved') message = t('saveBar.saved');
  else if (state.kind === 'new') message = t('saveBar.notCreated');
  else if (state.kind === 'partial') {
    message = [
      state.saved.length > 0 ? t('saveBar.savedSome', { sections: list(state.saved) }) : '',
      t('saveBar.partial', { section: list(state.failed) }),
    ]
      .filter(Boolean)
      .join(' · ');
  } else message = t('saveBar.unsaved', { sections: list(state.sections) });

  const busy = state.kind === 'saving';
  const retry = state.kind === 'partial' ? state.failed[0] : undefined;
  // Frame 100:1600's Save Bar: the page's full width, flush with its bottom; after a partial
  // failure the words turn red and *Retry <section>* takes the main button's place (100:3410).
  return (
    <div className="border-base-300 bg-base-100 sticky bottom-0 -mx-8 -mb-8 mt-7 flex flex-wrap items-center gap-3 border-t py-3.5 pr-6 pl-8">
      <p
        role="status"
        className={`flex-1 text-[15px] leading-[22px] font-semibold ${state.kind === 'partial' ? 'text-error' : ''}`}
      >
        {message}
      </p>
      {state.kind !== 'saved' && (
        <>
          <button
            type="button"
            className="btn btn-ghost min-h-11"
            disabled={busy}
            onClick={onDiscard}
          >
            {t('saveBar.discard')}
          </button>
          {retry ? (
            <button
              type="button"
              className="btn btn-primary min-h-11"
              onClick={() => onRetry(retry)}
            >
              {t('saveBar.retry', { section: name(retry) })}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary min-h-11"
              disabled={busy}
              onClick={onSave}
            >
              {busy && (
                <LoaderCircle
                  aria-hidden
                  size={20}
                  className="animate-spin motion-reduce:animate-none"
                />
              )}
              {busy ? t('action.saving') : create ? t('saveBar.create') : t('saveBar.save')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
