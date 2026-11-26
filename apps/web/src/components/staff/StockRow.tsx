'use client';

import { LoaderCircle, Minus, Plus } from 'lucide-react';
import { useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StaffProductResponseDto } from '@brewlite/api-client';
import { setProductAvailability, setProductStock } from '@/actions/staff';
import { Notice } from '../Notice';
import { localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import {
  customerSees,
  initialStock,
  nextSave,
  shownStock,
  stockReducer,
  type StockAction,
} from '@/lib/staff/stock';
import { AvailableSwitch, LINK, ROW, Saving, SeesBadge } from './StockParts';

const DEBOUNCE_MS = 600;

/**
 * One product's stock (D04 decision 8): why it is on or off sale (text, not colour), the
 * *Available* switch, and counting — *Not counted* → *Count stock*; counted → a stepper saved
 * 600 ms after the last tap, *Edit* for direct entry, *Stop counting*. Each save carries **the
 * version the previous one returned**, one save flies at a time, and a conflict resets the row to
 * the server's count (nothing retries by itself). Saving and failures show on this row only.
 */
export function StockRow({ product }: Readonly<{ product: StaffProductResponseDto }>) {
  const { t, i18n } = useTranslation('staff');
  const locale = i18n.language as Locale;
  const other: Locale = locale === 'vi' ? 'en' : 'vi';
  const name = localized(product.name, locale);

  const [available, setAvailable] = useState(product.isAvailable);
  const [toggleFailed, setToggleFailed] = useState<'on' | 'off' | null>(null);
  const [state, dispatch] = useReducer(
    stockReducer,
    initialStock({ stockQty: product.stockQty, version: product.version }),
  );
  const [editing, setEditing] = useState(false);
  // Focus goes into the count field only because the staff member just tapped *Edit* / *Count*.
  const draftField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) draftField.current?.focus();
  }, [editing, state.conflict]);
  const [draft, setDraft] = useState('');
  // *Save* keeps the field open, its button saying *Saving…*, until the save is back (86:6931).
  const [draftSent, setDraftSent] = useState(false);

  // The logic reads this mirror (kept in step by `apply`); React state only paints it.
  const latest = useRef(state);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draining = useRef(false);

  const apply = (action: StockAction) => {
    latest.current = stockReducer(latest.current, action);
    dispatch(action);
  };

  async function drain() {
    if (draining.current) return;
    draining.current = true;
    try {
      for (;;) {
        const save = nextSave(latest.current);
        if (!save) return;
        apply({ type: 'sent' });
        const result = await setProductStock(product.id, save.stockQty, save.expectedVersion);
        if (result.ok) {
          apply({ type: 'saved', stockQty: result.data.stockQty, version: result.data.version });
          continue;
        }
        const details = result.details as
          { currentStockQty?: number | null; currentVersion?: number } | undefined;
        if (result.code === 'STOCK_VERSION_CONFLICT' && details?.currentVersion !== undefined) {
          const current = details.currentStockQty ?? null;
          apply({
            type: 'conflict',
            currentStockQty: current,
            currentVersion: details.currentVersion,
          });
          setDraft(current === null ? '' : String(current));
        } else {
          apply({ type: 'failed' });
        }
        return;
      }
    } finally {
      draining.current = false;
    }
  }

  const want = (value: number | null, { now }: { now: boolean }) => {
    apply({ type: 'want', value });
    if (timer.current) clearTimeout(timer.current);
    if (now) void drain();
    else timer.current = setTimeout(() => void drain(), DEBOUNCE_MS);
  };

  // A save that came back closes the field — unless it was a conflict: then the field stays open
  // with the server's count in it, to be corrected and saved again at once (86:7218).
  if (draftSent && !state.inFlight) {
    setDraftSent(false);
    if (!state.conflict) setEditing(false);
  }

  const shown = shownStock(state);
  const counted = shown !== null;
  const sees = customerSees(available, state.saved.stockQty);

  const toggle = async () => {
    const next = !available;
    setAvailable(next);
    setToggleFailed(null);
    const result = await setProductAvailability(product.id, next);
    if (!result.ok) {
      setAvailable(!next);
      setToggleFailed(next ? 'on' : 'off');
    }
  };

  const saveDraft = () => {
    const n = Number(draft);
    if (draft.trim() === '' || !Number.isInteger(n) || n < 0) return;
    setDraftSent(true);
    want(n, { now: true });
  };

  return (
    <li className={`${ROW} py-3`}>
      <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-40 flex-1">
          <p className="text-[17px] leading-6 font-semibold">{name}</p>
          <p className="text-base-content/72 text-sm leading-5">{localized(product.name, other)}</p>
        </div>
        <SeesBadge sees={sees} />

        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label={t('stock.count.value', { name })}
                value={draft}
                onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
                className={`input h-13 w-24 rounded-xl border-2 pl-3.5 text-xl leading-7 font-bold ${
                  state.conflict ? 'border-error' : 'border-primary'
                }`}
                ref={draftField}
              />
              <button
                type="button"
                className={`btn btn-primary h-13 ${draftSent ? 'disabled:bg-primary disabled:text-primary-content' : ''}`}
                disabled={draftSent}
                onClick={saveDraft}
              >
                {draftSent && (
                  <LoaderCircle
                    aria-hidden
                    size={20}
                    className="animate-spin motion-reduce:animate-none"
                  />
                )}
                {draftSent ? t('stock.count.saving') : t('stock.count.save')}
              </button>
              <button
                type="button"
                className="btn btn-ghost h-11"
                onClick={() => setEditing(false)}
              >
                {t('stock.count.cancel')}
              </button>
            </>
          ) : counted ? (
            <>
              <div className="bg-base-200 border-base-300 flex items-center rounded-full border px-0.5">
                <button
                  type="button"
                  aria-label={t('stock.count.dec', { name })}
                  disabled={shown === 0}
                  onClick={() => want(Math.max(0, shown - 1), { now: false })}
                  className="bg-base-100 grid size-11 place-items-center rounded-full disabled:bg-transparent disabled:opacity-30"
                >
                  <Minus aria-hidden size={20} />
                </button>
                <span
                  role="status"
                  data-variable
                  className="w-9 text-center text-[17px] leading-6 font-semibold tabular-nums"
                >
                  {shown}
                </span>
                <button
                  type="button"
                  aria-label={t('stock.count.inc', { name })}
                  onClick={() => want(shown + 1, { now: false })}
                  className="bg-base-100 grid size-11 place-items-center rounded-full"
                >
                  <Plus aria-hidden size={20} />
                </button>
              </div>
              <button
                type="button"
                className={`${LINK} text-primary`}
                onClick={() => {
                  setDraft(String(shown));
                  setEditing(true);
                }}
              >
                {t('stock.count.edit')}
              </button>
              <button type="button" className={LINK} onClick={() => want(null, { now: true })}>
                {t('stock.count.stop')}
              </button>
            </>
          ) : (
            <>
              <span className="text-base-content/70 text-[15px] leading-[22px] font-medium">
                {t('stock.count.none')}
              </span>
              <button
                type="button"
                className={`${LINK} text-primary`}
                onClick={() => {
                  setDraft('');
                  setEditing(true);
                }}
              >
                {t('stock.count.start')}
              </button>
            </>
          )}
          {state.inFlight && !editing && <Saving />}
        </div>

        <AvailableSwitch name={name} checked={available} onChange={() => void toggle()} />
      </div>

      {state.conflict && (
        <div role="alert">
          <Notice type="warning">
            {state.conflict.currentStockQty === null
              ? t('stock.conflictNone')
              : t('stock.conflict', { count: state.conflict.currentStockQty })}
          </Notice>
        </div>
      )}
      {state.failed && (
        <div role="alert">
          <Notice type="error">{t('stock.saveFailed')}</Notice>
        </div>
      )}
      {toggleFailed && (
        <div role="alert">
          <Notice type="error">{t(`stock.toggleFailed.${toggleFailed}`)}</Notice>
        </div>
      )}
    </li>
  );
}
