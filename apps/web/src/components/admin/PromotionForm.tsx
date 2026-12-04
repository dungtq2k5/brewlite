'use client';

import { ChevronLeft, CircleAlert, Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useId, useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CreatePromotionDto,
  PromotionResponseDto,
  UpdatePromotionDto,
} from '@brewlite/api-client';
import {
  MAX_PRICE_VND,
  PROMO_CODE_MAX_LENGTH,
  PROMO_CODE_PATTERN,
  PROMO_DESCRIPTION_MAX_LENGTH,
  instantToVietnamLocal,
  vietnamLocalToInstant,
} from '@brewlite/contracts';
import { createPromotion, deletePromotion, updatePromotion } from '@/actions/admin/promotions';
import { formatDay, formatVnd } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { discountWords } from '@/lib/admin/discount-words';
import { promotionState } from '@/lib/admin/promotion-state';
import { clearUnsaved, setUnsaved } from '@/lib/admin/unsaved';
import { Alert } from '../Alert';
import { Notice } from '../Notice';
import { AdminConfirmDialog } from './AdminConfirmDialog';
import { PromotionBadge } from './PromotionBadge';
import { useAdminError } from './useAdminError';

interface Fields {
  code: string;
  description: string;
  type: 'PERCENT' | 'FIXED';
  value: string;
  cap: string;
  min: string;
  starts: string;
  ends: string;
  maxUses: string;
  perUser: string;
  active: boolean;
}

const fromPromotion = (p: PromotionResponseDto): Fields => ({
  code: p.code,
  description: p.description ?? '',
  type: p.discountType,
  value: String(p.discountValue),
  cap: p.maxDiscountVnd === null ? '' : String(p.maxDiscountVnd),
  min: String(p.minSubtotalVnd),
  starts: instantToVietnamLocal(p.startsAt),
  ends: instantToVietnamLocal(p.endsAt),
  maxUses: p.maxUses === null ? '' : String(p.maxUses),
  perUser: p.perUserLimit === null ? '' : String(p.perUserLimit),
  active: p.isActive,
});

const blank = (today: string, inThirtyDays: string): Fields => ({
  code: '',
  description: '',
  type: 'PERCENT',
  value: '',
  cap: '',
  min: '0',
  starts: `${today}T00:00`,
  ends: `${inThirtyDays}T23:59`,
  maxUses: '',
  perUser: '1',
  active: true,
});

const whole = (v: string) => /^\d+$/.test(v) && Number.isSafeInteger(Number(v));
const toInstant = (local: string): string | null => {
  try {
    return vietnamLocalToInstant(local);
  } catch {
    return null;
  }
};

/**
 * Create (`102:3633`) and edit (`102:4106`). On edit the code, discount and start are read-only with
 * the lock line; what stays editable is the description, the end, the two limits (each can be
 * emptied back to *unlimited*) and *Active*. Times are Vietnam time (`vietnamLocalToInstant`).
 */
export function PromotionForm({
  promotion,
  today,
  inThirtyDays,
  codeFont,
}: Readonly<{
  promotion?: PromotionResponseDto;
  today: string;
  inThirtyDays: string;
  codeFont: string;
}>) {
  const { t, i18n } = useTranslation('admin');
  const locale = i18n.language as Locale;
  const router = useRouter();
  const message = useAdminError();
  const key = useId();
  const [initial, setInitial] = useState(() =>
    promotion ? fromPromotion(promotion) : blank(today, inThirtyDays),
  );
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** The *n things to fix* banner: after the form's own checks, or the API's taken code. */
  const [showCount, setShowCount] = useState(false);
  const [now] = useState(() => new Date());
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const edit = Boolean(promotion);
  const set = (patch: Partial<Fields>) => {
    setF((x) => ({ ...x, ...patch }));
    setSaved(false);
  };

  const changed = JSON.stringify(f) !== JSON.stringify(initial);
  useEffect(() => {
    setUnsaved(key, changed ? ['basics'] : []);
    return () => clearUnsaved(key);
  }, [key, changed]);

  const validate = (): Partial<Record<keyof Fields, string>> => {
    const e: Partial<Record<keyof Fields, string>> = {};
    if (!edit) {
      if (!PROMO_CODE_PATTERN.test(f.code.toUpperCase())) e.code = t('promo.form.codeRule');
      const v = Number(f.value);
      if (!whole(f.value) || v < 1 || (f.type === 'PERCENT' && v > 100)) {
        e.value = f.type === 'PERCENT' ? t('promo.form.pctRange') : t('promo.form.needAmount');
      } else if (f.type === 'FIXED' && v > MAX_PRICE_VND) e.value = t('promo.form.needAmount');
      if (f.type === 'PERCENT' && f.cap !== '' && (!whole(f.cap) || Number(f.cap) < 1)) {
        e.cap = t('promo.form.needAmount');
      }
      if (!whole(f.min)) e.min = t('promo.form.needAmount');
      if (!toInstant(f.starts)) e.starts = t('promo.form.needDate');
    }
    if (f.description.length > PROMO_DESCRIPTION_MAX_LENGTH) {
      e.description = t('bilingual.tooLong', { max: PROMO_DESCRIPTION_MAX_LENGTH });
    }
    const end = toInstant(f.ends);
    const start = toInstant(f.starts);
    if (!end) e.ends = t('promo.form.needDate');
    else if (start && Date.parse(end) <= Date.parse(start)) e.ends = t('promo.form.endAfter');
    for (const [name, v] of [
      ['maxUses', f.maxUses],
      ['perUser', f.perUser],
    ] as const) {
      if (v !== '' && (!whole(v) || Number(v) < 1)) e[name] = t('promo.form.needNumber');
    }
    return e;
  };

  const limit = (v: string) => (v === '' ? null : Number(v));

  const submit = () => {
    const found = validate();
    setErrors(found);
    setShowCount(Object.keys(found).length > 0);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    start(async () => {
      if (!promotion) {
        const body: CreatePromotionDto = {
          code: f.code.toUpperCase(),
          ...(f.description.trim() && { description: f.description.trim() }),
          discountType: f.type,
          discountValue: Number(f.value),
          ...(f.type === 'PERCENT' && f.cap !== '' && { maxDiscountVnd: Number(f.cap) }),
          minSubtotalVnd: Number(f.min),
          startsAt: toInstant(f.starts)!,
          endsAt: toInstant(f.ends)!,
          maxUses: limit(f.maxUses),
          perUserLimit: limit(f.perUser),
          isActive: f.active,
        };
        const res = await createPromotion(body);
        if (res.ok) {
          clearUnsaved(key);
          return router.push('/admin/promotions');
        }
        if (res.code === 'PROMO_CODE_TAKEN') {
          setShowCount(true);
          return setErrors({ code: message(res.code, res.details) });
        }
        return setFormError(message(res.code, res.details));
      }
      const body: UpdatePromotionDto = {};
      const trimmed = f.description.trim();
      if (trimmed !== initial.description.trim()) {
        if (trimmed === '') body.clearDescription = true;
        else body.description = trimmed;
      }
      if (f.ends !== initial.ends) body.endsAt = toInstant(f.ends)!;
      if (f.maxUses !== initial.maxUses) body.maxUses = limit(f.maxUses);
      if (f.perUser !== initial.perUser) body.perUserLimit = limit(f.perUser);
      if (f.active !== initial.active) body.isActive = f.active;
      const res = await updatePromotion(promotion.id, body);
      if (res.ok) {
        setInitial(f);
        setSaved(true);
        return router.refresh();
      }
      if (res.code === 'PROMO_MAX_USES_BELOW_USED') {
        return setErrors({ maxUses: message(res.code, res.details) });
      }
      setFormError(message(res.code, res.details));
    });
  };

  const field = (name: keyof Fields) => (errors[name] ? 'input-error' : ''); // every one is an input
  const id = (name: keyof Fields) => `${key}-${name}`;
  const described = (name: keyof Fields) =>
    errors[name] ? { 'aria-invalid': true, 'aria-describedby': `${id(name)}-err` } : {};
  const err = (name: keyof Fields) =>
    errors[name] ? (
      <span
        id={`${id(name)}-err`}
        className="text-error flex items-center gap-1.5 text-[13px] leading-[18px] font-medium"
      >
        <CircleAlert aria-hidden size={16} className="shrink-0" />
        {errors[name]}
      </span>
    ) : null;
  const money = (v: string) => (whole(v) ? formatVnd(Number(v), locale) : '');
  const errorCount = Object.keys(errors).length;

  const previewWhat = (() => {
    const v = Number(f.value);
    if (!whole(f.value) || v < 1) return null;
    const words = discountWords(t, locale, {
      discountType: f.type,
      discountValue: v,
      maxDiscountVnd:
        f.type === 'PERCENT' && whole(f.cap) && Number(f.cap) > 0 ? Number(f.cap) : null,
    });
    return whole(f.min) && Number(f.min) > 0
      ? `${words} · ${t('promo.form.previewMin', { amount: formatVnd(Number(f.min), locale) })}`
      : words;
  })();

  // The frames' parts (`102:3633`): 24-px cards, 14/600 labels with a quiet 13-px hint beside them.
  const card = 'border-base-300 bg-base-100 rounded-box flex flex-col gap-3.5 border p-6';
  const row = 'flex flex-wrap items-start gap-6';
  const quiet = 'text-base-content/70 ms-1.5 text-[13px] leading-[18px] font-normal';
  const below = 'text-base-content/70 text-[13px] leading-[18px]';
  const suffix = 'text-base-content/70 text-sm font-medium';
  const box = (
    name: keyof Fields,
    label: string,
    hint: string | null,
    control: ReactNode,
    under?: ReactNode,
  ) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id(name)} className="text-sm font-semibold">
        {label}
        {hint && <span className={quiet}>{hint}</span>}
      </label>
      {control}
      {under}
      {err(name)}
    </div>
  );
  /** A field the edit page can't change: the value in a quiet box with a lock (`102:4106`). */
  const locked = (label: string, value: string, width: string, end?: string, mono = false) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <div className={`input bg-base-200 text-base-content/70 ${width}`}>
        <span className={`min-w-0 flex-1 truncate ${mono ? `${codeFont} font-bold` : ''}`}>
          {value}
        </span>
        <Lock aria-hidden size={16} className="shrink-0" />
        {end && (
          <span aria-hidden className={suffix}>
            {end}
          </span>
        )}
      </div>
    </div>
  );
  const unit = (sign: string) => (
    <span aria-hidden className={suffix}>
      {sign}
    </span>
  );
  const [codeRule, codeCase] = t('promo.form.codeHint').split(' · ');
  const valueLabel = f.type === 'PERCENT' ? t('promo.form.percent') : t('promo.form.amount');

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Link
        href="/admin/promotions"
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium"
      >
        <ChevronLeft aria-hidden size={18} />
        {t('promo.back')}
      </Link>
      <div className="flex items-center justify-between gap-3">
        <h1 className={`text-3xl font-bold ${promotion ? codeFont : ''}`}>
          {promotion ? promotion.code : t('promo.titleNew')}
        </h1>
        {promotion && <PromotionBadge state={promotionState(promotion, now)} />}
      </div>
      {saved && <Alert type="success">{t('promo.saved')}</Alert>}
      {showCount && errorCount > 0 && (
        <div role="alert">
          <Notice type="error">{t('promo.form.fixCount', { count: errorCount })}</Notice>
        </div>
      )}
      {formError && (
        <div role="alert">
          <Notice type="error">{formError}</Notice>
        </div>
      )}

      <section className={card} aria-labelledby={`${key}-s1`}>
        <div className="flex flex-col gap-0.5">
          <h2 id={`${key}-s1`} className="text-xl font-bold">
            {t('promo.form.sectionDiscount')}
          </h2>
          {edit && <p className="text-base-content/80 text-sm">{t('promo.locked')}</p>}
        </div>
        <div className={row}>
          {edit
            ? locked(t('promo.form.code'), promotion!.code, 'w-[280px]', undefined, true)
            : box(
                'code',
                t('promo.form.code'),
                codeRule ?? null,
                <input
                  id={id('code')}
                  value={f.code}
                  maxLength={PROMO_CODE_MAX_LENGTH}
                  {...described('code')}
                  onChange={(e) =>
                    set({ code: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() })
                  }
                  className={`input w-[280px] font-bold uppercase ${codeFont} ${field('code')}`}
                />,
                // The frame drops the case hint while the code is in error.
                codeCase && !errors.code && <span className={below}>{codeCase}</span>,
              )}
          <div className="min-w-64 flex-1">
            {box(
              'description',
              t('promo.form.description'),
              t('promo.form.descriptionHint'),
              <input
                id={id('description')}
                value={f.description}
                maxLength={PROMO_DESCRIPTION_MAX_LENGTH}
                {...described('description')}
                onChange={(e) => set({ description: e.target.value })}
                className={`input w-full ${field('description')}`}
              />,
            )}
          </div>
        </div>
        <fieldset
          disabled={edit}
          className={`bg-base-200 rounded-field flex gap-1 self-start p-1 ${edit ? 'opacity-60' : ''}`}
        >
          <legend className="sr-only">{t('promo.form.discount')}</legend>
          {(['PERCENT', 'FIXED'] as const).map((type) => (
            <label
              key={type}
              className="rounded-selector has-[:checked]:bg-base-100 has-[:focus-visible]:outline-primary flex h-10 cursor-pointer items-center px-4 text-sm font-medium has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:disabled]:cursor-default"
            >
              <input
                type="radio"
                name={`${key}-type`}
                className="sr-only"
                checked={f.type === type}
                onChange={() => set({ type })}
              />
              {t(type === 'PERCENT' ? 'promo.form.typePercent' : 'promo.form.typeFixed')}
            </label>
          ))}
        </fieldset>
        <div className={row}>
          {edit ? (
            <>
              {locked(valueLabel, f.value, 'w-[140px]', f.type === 'PERCENT' ? '%' : '₫')}
              {f.type === 'PERCENT' && locked(t('promo.form.cap'), f.cap, 'w-[200px]', '₫')}
              {locked(t('promo.form.minSubtotal'), f.min, 'w-[200px]', '₫')}
            </>
          ) : (
            <>
              {box(
                'value',
                valueLabel,
                null,
                <div className={`input w-[140px] ${field('value')}`}>
                  <input
                    id={id('value')}
                    inputMode="numeric"
                    value={f.value}
                    {...described('value')}
                    onChange={(e) => set({ value: e.target.value.replace(/\D/g, '') })}
                    className="min-w-0 grow"
                  />
                  {unit(f.type === 'PERCENT' ? '%' : '₫')}
                </div>,
              )}
              {f.type === 'PERCENT' &&
                box(
                  'cap',
                  t('promo.form.cap'),
                  t('bilingual.optional'),
                  <div className={`input w-[200px] ${field('cap')}`}>
                    <input
                      id={id('cap')}
                      inputMode="numeric"
                      value={f.cap}
                      {...described('cap')}
                      onChange={(e) => set({ cap: e.target.value.replace(/\D/g, '') })}
                      className="min-w-0 grow"
                    />
                    {unit('₫')}
                  </div>,
                  money(f.cap) && (
                    <span className={below}>
                      {t('promo.form.capHint', { amount: money(f.cap) })}
                    </span>
                  ),
                )}
              {box(
                'min',
                t('promo.form.minSubtotal'),
                null,
                <div className={`input w-[200px] ${field('min')}`}>
                  <input
                    id={id('min')}
                    inputMode="numeric"
                    value={f.min}
                    {...described('min')}
                    onChange={(e) => set({ min: e.target.value.replace(/\D/g, '') })}
                    className="min-w-0 grow"
                  />
                  {unit('₫')}
                </div>,
                <span className={below}>{t('promo.form.minHint')}</span>,
              )}
            </>
          )}
        </div>
        {previewWhat && (
          <p
            className="bg-secondary text-secondary-content self-start rounded-[10px] px-3 py-2 text-sm font-semibold"
            aria-live="polite"
          >
            {t('promo.form.preview', { what: previewWhat })}
          </p>
        )}
      </section>

      <section className={card} aria-labelledby={`${key}-s2`}>
        <div className="flex flex-col gap-0.5">
          <h2 id={`${key}-s2`} className="text-xl font-bold">
            {t('promo.form.sectionWhen')}
          </h2>
          <p className="text-base-content/80 text-sm">{t('promo.form.vnTime')}</p>
        </div>
        <div className={row}>
          {edit
            ? locked(
                t('promo.form.starts'),
                `${formatDay(promotion!.startsAt, locale, true)}, ${f.starts.slice(11)}`,
                'w-60',
              )
            : box(
                'starts',
                t('promo.form.starts'),
                null,
                <input
                  id={id('starts')}
                  type="datetime-local"
                  value={f.starts}
                  {...described('starts')}
                  onChange={(e) => set({ starts: e.target.value })}
                  className={`input w-60 ${field('starts')}`}
                />,
              )}
          {box(
            'ends',
            t('promo.form.ends'),
            null,
            <input
              id={id('ends')}
              type="datetime-local"
              value={f.ends}
              {...described('ends')}
              onChange={(e) => set({ ends: e.target.value })}
              className={`input w-60 ${field('ends')}`}
            />,
          )}
        </div>
        <div className={row}>
          {(
            [
              ['maxUses', 'promo.form.maxUses'],
              ['perUser', 'promo.form.perUser'],
            ] as const
          ).map(([name, label]) => (
            <div key={name}>
              {box(
                name,
                t(label),
                t('promo.form.unlimited'),
                <input
                  id={id(name)}
                  inputMode="numeric"
                  value={f[name]}
                  {...described(name)}
                  onChange={(e) => set({ [name]: e.target.value.replace(/\D/g, '') })}
                  className={`input w-40 ${field(name)}`}
                />,
              )}
            </div>
          ))}
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start">
          <input
            type="checkbox"
            className="toggle bg-base-content/45 text-base-100 checked:bg-primary checked:text-base-100 focus-visible:outline-primary border-0 [--size:1.625rem]"
            checked={f.active}
            onChange={(e) => set({ active: e.target.checked })}
          />
          {t('promo.form.active')}
        </label>
      </section>

      {confirmDelete && promotion && (
        <AdminConfirmDialog
          title={t('promo.deleteTitle', { code: promotion.code })}
          body={t('promo.deleteBody')}
          confirmLabel={t('action.delete')}
          pending={pending}
          error={deleteError}
          onConfirm={() =>
            start(async () => {
              const res = await deletePromotion(promotion.id);
              if (res.ok) {
                clearUnsaved(key);
                return router.push('/admin/promotions');
              }
              setDeleteError(message(res.code, res.details));
            })
          }
          onClose={() => setConfirmDelete(false)}
        />
      )}

      {/* Delete on its own at the left; Cancel then the main action at the right (`102:4106`). */}
      <div className="flex flex-wrap items-center gap-2.5">
        {promotion && (
          <button
            type="button"
            className="btn btn-ghost text-error min-h-11"
            onClick={() => {
              setDeleteError(null);
              setConfirmDelete(true);
            }}
          >
            {t('action.delete')}
          </button>
        )}
        <div className="ms-auto flex gap-2.5">
          <Link href="/admin/promotions" className="btn btn-ghost min-h-11">
            {t('action.cancel')}
          </Link>
          <button
            type="submit"
            className="btn btn-primary min-h-11"
            disabled={pending || (edit && !changed)}
          >
            {pending ? t('action.saving') : edit ? t('promo.saveChanges') : t('promo.create')}
          </button>
        </div>
      </div>
    </form>
  );
}
