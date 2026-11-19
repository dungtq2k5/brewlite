'use client';

import { ChevronLeft, LoaderCircle, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QuoteResponseDto } from '@brewlite/api-client';
import { newId, ORDER_UNPAID_TTL_MS } from '@brewlite/contracts';
import { placeOrder, quoteCart } from '@/actions/orders';
import { errorMessage } from '@/i18n/error-message';
import { formatVnd, localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { useCart } from '@/lib/cart/CartProvider';
import {
  choiceAfterBalanceChange,
  pointsToRedeemFor,
  type PointsChoice,
} from '@/lib/checkout/points';
import {
  mapRefusal,
  stockLeftFor,
  toQuoteItems,
  unavailableFor,
  type Refusal,
} from '@/lib/checkout/refusals';
import { Notice } from '../Notice';
import { CartLine, type LinePricing } from '../cart/CartLine';
import { UndoRow } from '../cart/UndoRow';
import { useUndoableRemove } from '../cart/useUndoableRemove';
import { NoteField } from './NoteField';
import { PointsControl } from './PointsControl';
import { PromoField } from './PromoField';
import { QuoteSummary } from './QuoteSummary';

const DEBOUNCE_MS = 400;

type QuoteState =
  | { status: 'idle' }
  | { status: 'ok'; sig: string; data: QuoteResponseDto }
  | { status: 'refused'; sig: string; refusal: Refusal; atPlace?: boolean }
  | { status: 'failed'; sig: string };

/**
 * `/checkout`: the cart's lines priced by the **server** (never the preview), re-quoted after every
 * change, then *Place order*. The quote never edits the cart — every change is the customer's.
 */
export function CheckoutView() {
  const { t, i18n } = useTranslation(['checkout', 'cart', 'errors', 'menu']);
  const locale = i18n.language as Locale;
  const router = useRouter();
  const { cart, ready, setQuantity, markPlaced } = useCart();
  const { removed, onRemove, onUndo, expire } = useUndoableRemove();

  const lines = cart.lines;
  const items = useMemo(() => toQuoteItems(lines), [lines]);

  const [promoInput, setPromoInput] = useState('');
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [promoRefusal, setPromoRefusal] = useState<Extract<Refusal, { kind: 'promo' }> | null>(
    null,
  );
  const [note, setNote] = useState('');
  // Kept across re-quotes and a language switch; *all* is re-clipped by every quote (D06 decision 4).
  const [points, setPoints] = useState<PointsChoice>({ mode: 'off' });
  const [pointsWarning, setPointsWarning] = useState<string | null>(null);
  const [announceVnd, setAnnounceVnd] = useState<number | null>(null);
  const pointsChanged = useRef(false);
  const [quote, setQuote] = useState<QuoteState>({ status: 'idle' });
  const [lastPriced, setLastPriced] = useState<QuoteResponseDto | null>(null);
  const [retry, setRetry] = useState(0);
  const [placing, setPlacing] = useState(false);
  const [contended, setContended] = useState(false);

  const sequence = useRef(0);
  const immediate = useRef(false);
  const idempotency = useRef<{ key: string; intent: string } | null>(null);
  const balance = lastPriced?.pointsBalance ?? 0;
  const pointsToRedeem = pointsToRedeemFor(points, balance);
  const signature = JSON.stringify({ items, promo: appliedCode, points: pointsToRedeem ?? 0 });

  /** The balance moved under us (`POINTS_INSUFFICIENT`): reset to what is left, say so, re-quote. */
  const onBalanceChanged = (left: number) => {
    setPoints(choiceAfterBalanceChange(left));
    setPointsWarning(t('points.changed', { count: left }));
    setLastPriced((prev) => (prev ? { ...prev, pointsBalance: left } : prev));
    immediate.current = true;
  };

  // Quote after every change, 400 ms after the last one; a stale answer is dropped.
  useEffect(() => {
    if (!ready) return;
    if (items.length === 0) {
      router.replace('/cart');
      return;
    }
    const mine = ++sequence.current;
    const delay = immediate.current ? 0 : DEBOUNCE_MS;
    immediate.current = false;
    const timer = setTimeout(async () => {
      const result = await quoteCart({
        items,
        promoCode: appliedCode ?? undefined,
        pointsToRedeem,
      });
      if (mine !== sequence.current) return;
      if (result.ok) {
        setQuote({ status: 'ok', sig: signature, data: result.data });
        setLastPriced(result.data);
        if (pointsChanged.current) {
          pointsChanged.current = false;
          setAnnounceVnd(result.data.totalVnd);
        }
        return;
      }
      const refusal = mapRefusal(result.code, result.details, lines);
      if (refusal.kind === 'points') {
        // Same as `onBalanceChanged` below — written out so the effect needs no function dependency.
        setPoints(choiceAfterBalanceChange(refusal.balance));
        setPointsWarning(t('points.changed', { count: refusal.balance }));
        immediate.current = true;
        return;
      }
      if (refusal.kind === 'promo') {
        // The field says why; the summary is priced again at once, without the code.
        setPromoRefusal(refusal);
        immediate.current = true;
        setAppliedCode(null);
        return;
      }
      setQuote(
        refusal.kind === 'failed'
          ? { status: 'failed', sig: signature }
          : { status: 'refused', sig: signature, refusal },
      );
    }, delay);
    return () => clearTimeout(timer);
  }, [ready, signature, retry, items, appliedCode, pointsToRedeem, lines, router, t]);

  const fresh = quote.status !== 'idle' && quote.sig === signature;
  const refusal = fresh && quote.status === 'refused' ? quote.refusal : null;
  const atPlace = fresh && quote.status === 'refused' && quote.atPlace === true;
  const priced =
    quote.status === 'ok' ? quote.data : refusal || quote.status === 'failed' ? null : lastPriced;
  const canPlace = quote.status === 'ok' && fresh && !placing;
  const busy = !fresh && quote.status !== 'idle';

  const pricingFor = (index: number): LinePricing => {
    const line = priced?.lines[index];
    return line && priced?.lines.length === lines.length ? line : 'hidden';
  };

  const promoError = promoRefusal
    ? errorMessage(t, locale, 'PROMO_CODE_INVALID', {
        reason: promoRefusal.reason,
        minSubtotalVnd: promoRefusal.minSubtotalVnd,
      })
    : null;
  const appliedLabel =
    appliedCode && quote.status === 'ok' && fresh && quote.data.promoCode
      ? t('promo.applied', {
          code: quote.data.promoCode,
          amount: formatVnd(quote.data.promoDiscountVnd, locale),
        })
      : null;

  const applyPromo = () => {
    const code = promoInput.trim();
    if (code === '') return;
    setPromoRefusal(null);
    immediate.current = true;
    setAppliedCode(code);
  };
  const removePromo = () => {
    setPromoRefusal(null);
    setPromoInput('');
    immediate.current = true;
    setAppliedCode(null);
  };

  const onPlace = async () => {
    if (!canPlace) return;
    // One tap, one intent: the key is made at the tap and kept until the intent changes
    // (lines, code or note), so a double tap or a retry is the same order (conventions §11.1).
    const intent = JSON.stringify({
      items,
      promo: appliedCode,
      points: pointsToRedeem ?? 0,
      note: note.trim(),
    });
    if (idempotency.current?.intent !== intent) idempotency.current = { key: newId(), intent };
    setPlacing(true);
    setContended(false);
    const result = await placeOrder(
      { items, promoCode: appliedCode ?? undefined, pointsToRedeem, note },
      idempotency.current.key,
    );
    if (result.ok) {
      markPlaced(result.data.id);
      router.push(`/orders/${result.data.id}`);
      return; // `placing` stays on while the page changes
    }
    setPlacing(false);
    if (result.code === 'STOCK_CONTENDED') {
      setContended(true); // the same key stays: a retry is the same intent
      return;
    }
    const mapped = mapRefusal(result.code, result.details, lines);
    if (mapped.kind === 'points') {
      onBalanceChanged(mapped.balance);
    } else if (mapped.kind === 'promo') {
      setPromoRefusal(mapped);
      immediate.current = true;
      setAppliedCode(null);
    } else if (mapped.kind === 'failed') {
      setQuote({ status: 'failed', sig: signature });
    } else {
      setQuote({
        status: 'refused',
        sig: signature,
        refusal: mapped,
        atPlace: result.code === 'OUT_OF_STOCK',
      });
    }
  };

  const heading = (
    <>
      <Link
        href="/cart"
        className="inline-flex min-h-11 items-center gap-1 text-[15px] leading-[22px] font-medium lg:mt-3"
      >
        <ChevronLeft aria-hidden size={20} />
        {t('back')}
      </Link>
      <div className="mt-5 mb-5 flex flex-col gap-1 lg:mt-2 lg:mb-6">
        <h1 className="text-[28px] leading-9 font-bold lg:text-4xl lg:leading-11">{t('title')}</h1>
        <p className="text-base-content/75 text-[15px] leading-[22px] lg:text-base lg:leading-6">
          {t('subtitle')}
        </p>
      </div>
    </>
  );

  // The first quote: nothing is priced yet, so the page is placeholders (frame `62:21`).
  if (!ready || quote.status === 'idle') {
    return (
      <div className="mx-auto max-w-120 lg:max-w-none">
        {heading}
        <div className="flex flex-col gap-5" role="status" aria-label={t('common:loading')}>
          {['h-24', 'h-24', 'h-24', 'h-14', 'h-35'].map((height, i) => (
            <div key={i} className={`skeleton rounded-field w-full ${height}`} />
          ))}
        </div>
      </div>
    );
  }

  const stockLine =
    refusal?.kind === 'stock' ? lines.find((l) => refusal.available.has(l.key)) : undefined;
  const banner =
    refusal?.kind === 'products'
      ? t('refusal.products', { count: refusal.lineKeys.length })
      : refusal?.kind === 'option'
        ? t('refusal.option')
        : null;
  const blocked =
    refusal?.kind === 'products' || refusal?.kind === 'option' || refusal?.kind === 'stock';

  if (quote.status === 'failed' && fresh) {
    return (
      <div className="mx-auto max-w-120 lg:max-w-none">
        {heading}
        <div className="mx-auto flex max-w-120 flex-col items-center gap-3.5 pt-16 text-center">
          <span className="bg-base-200 grid size-24 place-items-center rounded-full">
            <WifiOff aria-hidden size={40} />
          </span>
          <h2 className="text-2xl leading-8 font-bold">{t('failed.title')}</h2>
          <p className="text-base-content/75">{t('failed.body')}</p>
          <button
            type="button"
            className="btn btn-primary w-full text-base"
            onClick={() => setRetry((n) => n + 1)}
          >
            {t('failed.retry')}
          </button>
          <Link href="/cart" className="btn btn-ghost w-full text-base">
            {t('failed.back')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    // One DOM order for both widths, the order they are seen in (focus follows it — WCAG 2.4.3):
    // lines, promo, note, then points, summary, Place. Phone: one column (the wrappers are
    // `contents`). Desktop (`66:3858`): the first three on the left, the rest sticky on the right.
    <div className="mx-auto flex max-w-120 flex-col lg:max-w-none">
      {heading}

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[1fr_25rem] lg:items-start lg:gap-20">
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          {banner && (
            <div role="status">
              <Notice type={refusal?.kind === 'products' ? 'warning' : 'info'}>{banner}</Notice>
            </div>
          )}
          {atPlace && stockLine && (
            <div role="alert">
              <Notice type="error">
                {t('refusal.stockAtPlace', { name: localized(stockLine.name, locale) })}
              </Notice>
            </div>
          )}
          <section aria-labelledby="your-order">
            <h2
              id="your-order"
              className="text-lg leading-[26px] font-semibold lg:text-xl lg:leading-7"
            >
              {t('yourOrder')}
            </h2>
            <ul>
              {lines.map((line, index) => (
                <Fragment key={line.key}>
                  {removed && removed.index === index && (
                    <UndoRow line={removed.line} onUndo={onUndo} onExpire={expire} />
                  )}
                  <CartLine
                    line={line}
                    onQuantity={(quantity) => setQuantity(line.key, quantity)}
                    onRemove={() => onRemove(line.key)}
                    unavailable={unavailableFor(refusal, line)}
                    pricing={pricingFor(index)}
                    stockLeft={stockLeftFor(refusal, line)}
                  />
                </Fragment>
              ))}
              {removed && removed.index >= lines.length && (
                <UndoRow line={removed.line} onUndo={onUndo} onExpire={expire} />
              )}
            </ul>
          </section>

          <div className="contents lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
            <PromoField
              value={promoInput}
              onChange={(next) => {
                setPromoInput(next);
                setPromoRefusal(null);
              }}
              onApply={applyPromo}
              onRemove={removePromo}
              applying={appliedCode !== null && !appliedLabel}
              appliedLabel={appliedLabel}
              error={promoError}
            />
            <NoteField value={note} onChange={setNote} />
          </div>
        </div>

        <div className="contents lg:sticky lg:top-24 lg:flex lg:flex-col lg:gap-3">
          {priced && (
            <div>
              <PointsControl
                quote={priced}
                choice={points}
                warning={pointsWarning}
                onChange={(next) => {
                  setPointsWarning(null);
                  pointsChanged.current = true;
                  setPoints(next);
                }}
              />
            </div>
          )}
          <p className="sr-only" aria-live="polite">
            {announceVnd !== null && t('points.total', { total: formatVnd(announceVnd, locale) })}
          </p>
          <div aria-busy={busy} className={busy ? 'opacity-60' : undefined}>
            {refusal?.kind === 'total' ? (
              <div className="border-base-300 rounded-box border p-4">
                <p className="mb-3 font-medium">
                  {refusal.side === 'low'
                    ? t('refusal.tooLow', { min: formatVnd(refusal.limitVnd, locale) })
                    : t('refusal.tooHigh', { max: formatVnd(refusal.limitVnd, locale) })}
                </p>
                <Link href="/" className="btn btn-primary w-full text-base">
                  {t('refusal.backToMenu')}
                </Link>
              </div>
            ) : (
              <QuoteSummary
                subtotalVnd={priced?.subtotalVnd ?? null}
                promoCode={priced?.promoCode ?? null}
                promoDiscountVnd={priced?.promoDiscountVnd ?? 0}
                pointsRedeemed={priced?.pointsRedeemed ?? 0}
                pointsDiscountVnd={priced?.pointsDiscountVnd ?? 0}
                totalVnd={priced?.totalVnd ?? null}
                pointsEarnable={priced?.pointsEarnable ?? null}
                showPoints
              />
            )}
          </div>

          {/* Sticky at the foot of the screen; at the end of the page it sits 24 px under the
              summary, as in the frame — the main's bottom padding is taken back under it. */}
          <div className="border-base-300 bg-base-100 sticky bottom-0 z-30 -mx-4 mt-1 -mb-[max(1.5rem,env(safe-area-inset-bottom))] border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:m-0 lg:border-0 lg:bg-transparent lg:p-0">
            <button
              type="button"
              onClick={onPlace}
              disabled={!canPlace}
              // Placing keeps the brown button with a spinner; a blocked one is the frame's sand fill.
              className={`btn btn-primary w-full text-base ${placing ? 'disabled:bg-primary disabled:text-primary-content' : 'disabled:bg-base-300 disabled:text-base-content/50'}`}
            >
              {placing && <LoaderCircle aria-hidden size={20} className="animate-spin" />}
              {placing
                ? t('place.placing')
                : priced && canPlace
                  ? t('place.label', { price: formatVnd(priced.totalVnd, locale) })
                  : t('place.labelUnpriced')}
            </button>
            <p
              className="text-base-content/72 mt-2 text-center text-[13px] leading-[18px]"
              aria-live="polite"
            >
              {contended
                ? t('refusal.contended')
                : blocked
                  ? t(
                      // The frames' three hints: sold out · lower the quantity · anything else.
                      refusal?.kind === 'products'
                        ? 'place.blockedUnavailable'
                        : refusal?.kind === 'stock' && !atPlace
                          ? 'place.blockedStock'
                          : 'place.blockedOther',
                    )
                  : (priced?.pointsRedeemed ?? 0) > 0
                    ? t('place.pointsHint')
                    : t('place.hold', { minutes: ORDER_UNPAID_TTL_MS / 60_000 })}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
