'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AdminCategoryResponseDto,
  AdminProductResponseDto,
  AdminToppingResponseDto,
} from '@brewlite/api-client';
import {
  MAX_PRICE_VND,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  PRODUCT_NAME_MAX_LENGTH,
  computeUnitPrice,
} from '@brewlite/contracts';
import {
  clearProductImage,
  createProduct,
  deleteProduct,
  liveCategories,
  replaceSizes,
  replaceToppings,
  restoreProduct,
  setProductImage,
  updateProduct,
} from '@/actions/admin/products';
import { liveToppings } from '@/actions/admin/toppings';
import { formatVnd, localized } from '@/i18n/format';
import type { Locale } from '@/i18n/settings';
import { checkPair, type PairIssue } from '@/lib/admin/bilingual';
import {
  dirtySections,
  planSave,
  runSteps,
  type ProductForm,
  type Section,
  type Step,
} from '@/lib/admin/product-save';
import { clearUnsaved, setUnsaved } from '@/lib/admin/unsaved';
import { customerSees } from '@/lib/staff/stock';
import { Alert } from '../Alert';
import { Notice } from '../Notice';
import { AdminConfirmDialog } from './AdminConfirmDialog';
import { BilingualField, FieldError } from './BilingualField';
import { ImageUploader, type PhotoChoice } from './ImageUploader';
import { Pill } from './Pill';
import { SaveBar, type SaveBarState } from './SaveBar';
import { useAdminError } from './useAdminError';

type Product = AdminProductResponseDto;
const SIZES = ['S', 'M', 'L'] as const;

/** A new product starts with no category and no price (frame 100:1968): both required. */
const toForm = (p: Product | undefined, sortOrder: number): ProductForm => ({
  categoryId: p?.categoryId ?? '',
  name: { en: p?.name.en ?? '', vi: p?.name.vi ?? '' },
  description: { en: p?.description?.en ?? '', vi: p?.description?.vi ?? '' },
  basePriceVnd: p?.basePriceVnd ?? EMPTY,
  sortOrder: p?.sortOrder ?? sortOrder,
  sizes: p ? p.sizes.map((s) => ({ size: s.size, priceDeltaVnd: s.priceDeltaVnd })) : [],
  toppingIds: p?.toppingIds ?? [],
  photo: { kind: 'unchanged' },
});

/** An emptied price field: no number yet, so it fails `isMoney` and the field shows blank. */
const EMPTY = Number.NaN;
const isMoney = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_PRICE_VND;
const digits = (v: string) => (v === '' ? 0 : Number(v.replace(/\D/g, '')));
const price = (v: string) => (v.replace(/\D/g, '') === '' ? EMPTY : digits(v));

/**
 * A size's price change (frame 100:1968): grouped (*6,000*) while it is not focused, the raw
 * digits while typing. The value stays a number.
 */
function GroupedInput({
  value,
  locale,
  onChange,
  ...rest
}: Readonly<
  { value: number; locale: Locale; onChange: (value: number) => void } & Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'value' | 'onChange'
  >
>) {
  const [focused, setFocused] = useState(false);
  const shown = focused ? String(value) : value.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US');
  return (
    <input
      {...rest}
      inputMode="numeric"
      value={shown}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => onChange(digits(e.target.value))}
    />
  );
}

/** Frame 100:1600's section: 24 px in, a 20 px title over a 14 px hint, 14 px between parts. */
function Card({
  id,
  title,
  hint,
  error,
  danger = false,
  children,
}: Readonly<{
  id: string;
  title: string;
  hint?: string;
  error?: string | null;
  danger?: boolean;
  children: React.ReactNode;
}>) {
  return (
    <section
      aria-labelledby={id}
      className={`bg-base-100 rounded-box flex flex-col gap-3.5 border p-6 ${danger ? 'border-error' : 'border-base-300'}`}
    >
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {hint && <p className="text-base-content/72 text-sm">{hint}</p>}
      </div>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {children}
    </section>
  );
}

/** The frames' filled error alert, announced when it appears. */
const ErrorNotice = ({ children }: Readonly<{ children: React.ReactNode }>) => (
  <div role="alert">
    <Notice type="error">{children}</Notice>
  </div>
);

const label = 'text-sm font-semibold';
const hintText = 'text-base-content/72 text-[13px] leading-[18px]';

/**
 * `/admin/products/new` and `/admin/products/[id]` (`100:1600`, `100:1968`): stacked section cards and a
 * sticky save bar. Each section is its own write (`planSave` / `runSteps`), so a failure in one
 * keeps every edit and says which section did not save.
 */
export function ProductEditor({
  product,
  categories,
  toppings: initialToppings,
  nextSortOrder,
  notice,
}: Readonly<{
  product?: Product;
  categories: AdminCategoryResponseDto[];
  toppings: AdminToppingResponseDto[];
  nextSortOrder: number;
  notice?: 'created' | 'photoFailed';
}>) {
  const { t, i18n } = useTranslation(['admin', 'menu']);
  const locale = i18n.language as Locale;
  const router = useRouter();
  const message = useAdminError();
  const key = useId();
  const mode = product ? 'existing' : 'new';
  const deleted = Boolean(product?.deletedAt);

  const [initial, setInitial] = useState(() => toForm(product, nextSortOrder));
  const [form, setForm] = useState(initial);
  const [photo, setPhoto] = useState<PhotoChoice>({ kind: 'unchanged' });
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? null);
  const [toppings, setToppings] = useState(initialToppings);
  const [cats, setCats] = useState(categories);
  const [issues, setIssues] = useState<{ name: PairIssue[]; description: PairIssue[] }>({
    name: [],
    description: [],
  });
  const [serverErrors, setServerErrors] = useState<{ en?: string; vi?: string }>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<Section, string>>>({});
  const [bar, setBar] = useState<SaveBarState | null>(null);
  const [leaveDelete, setLeaveDelete] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogPending, setDialogPending] = useState(false);
  const [restoreError, setRestoreError] = useState<{ category: string } | string | null>(null);
  const summary = useRef<HTMLDivElement>(null);

  const current: ProductForm = { ...form, photo };
  const dirty = useMemo(
    () =>
      deleted
        ? []
        : mode === 'new'
          ? ['basics' as Section]
          : dirtySections(initial, { ...form, photo }),
    [initial, form, photo, deleted, mode],
  );
  const changed = mode === 'new' ? isNewTouched(form, photo) : dirty.length > 0;
  const saving = bar?.kind === 'saving';

  useEffect(() => {
    setUnsaved(key, changed && !saving ? dirty : []);
    return () => clearUnsaved(key);
  }, [key, changed, saving, dirty]);

  const patch = (next: Partial<ProductForm>) => {
    setForm((f) => ({ ...f, ...next }));
    // A further edit puts *Save changes* back (a partial failure's bar only offers the retry).
    if (bar?.kind === 'saved' || bar?.kind === 'partial') setBar(null);
  };

  const validate = (): boolean => {
    const name = checkPair(form.name, { required: true, max: PRODUCT_NAME_MAX_LENGTH });
    const description = checkPair(form.description, {
      required: false,
      max: PRODUCT_DESCRIPTION_MAX_LENGTH,
    });
    const errors: Record<string, string> = {};
    if (!form.categoryId) errors.category = t('editor.categoryRequired');
    if (Number.isNaN(form.basePriceVnd)) errors.price = t('editor.priceRequired');
    else if (!isMoney(form.basePriceVnd)) errors.price = t('editor.priceInvalid');
    if (!Number.isInteger(form.sortOrder) || form.sortOrder < 0)
      errors.sort = t('editor.sortInvalid');
    if (form.sizes.length === 0) errors.sizes = t('editor.needOneSize');
    else if (form.sizes.some((s) => !isMoney(s.priceDeltaVnd)))
      errors.sizes = t('editor.priceInvalid');
    setIssues({ name, description });
    setFieldErrors(errors);
    setServerErrors({});
    setSectionErrors({});
    const count = name.length + description.length + Object.keys(errors).length;
    if (count > 0) requestAnimationFrame(() => summary.current?.focus());
    return count === 0;
  };
  const problems =
    issues.name.length +
    issues.description.length +
    Object.keys(fieldErrors).length +
    Object.keys(serverErrors).length;

  /** Names the toppings the API rejected: re-lists them and picks the selected ids no longer live. */
  const nameDeletedToppings = async (): Promise<string> => {
    const res = await liveToppings();
    if (!res.ok) return t('error.RESOURCE_REFERENCE_INVALID.toppings');
    setToppings(res.data);
    const live = new Set(res.data.filter((x) => !x.deletedAt).map((x) => x.id));
    const gone = form.toppingIds.filter((id) => !live.has(id));
    const names = gone
      .map((id) => toppings.find((x) => x.id === id))
      .filter((x): x is AdminToppingResponseDto => Boolean(x))
      .map((x) => localized(x.name, locale));
    return names.length === 0
      ? t('error.RESOURCE_REFERENCE_INVALID.toppings')
      : t('error.RESOURCE_REFERENCE_INVALID.toppingsNamed', {
          count: names.length,
          names: names.join(', '),
        });
  };

  const save = async (only?: Section) => {
    if (!validate()) return;
    let id = product?.id;
    let steps: Step[] = planSave(mode, initial, current);
    if (only) steps = steps.filter((s) => s.section === only);
    if (steps.length === 0) return;
    setBar({ kind: 'saving' });
    const failures: Partial<Record<Section, string>> = {};
    const done: Section[] = [];
    let latest = initial;
    let fieldRefused = false;

    const results = await runSteps<string | null>(steps, async (step) => {
      const target = id ?? '';
      const res =
        step.call === 'create'
          ? await createProduct(step.body)
          : step.call === 'update'
            ? await updateProduct(target, step.body)
            : step.call === 'replaceSizes'
              ? await replaceSizes(target, step.body)
              : step.call === 'replaceToppings'
                ? await replaceToppings(target, step.body)
                : step.call === 'setImage'
                  ? await setProductImage(target, imageForm(step.file))
                  : await clearProductImage(target);
      if (res.ok) {
        const data = res.data as Product | undefined;
        if (step.call === 'create' && data) id = data.id;
        if (data && 'imageUrl' in data) setImageUrl(data.imageUrl);
        return { ok: true };
      }
      const details = res.details as { field?: string; locale?: string } | undefined;
      if (res.code === 'PRODUCT_NAME_TAKEN') {
        // A field's error, as the editor's own checks show theirs (`185:6674`): under the name,
        // counted in the summary, the section left unsaved — no section failure.
        const language = details?.locale === 'vi' ? 'vi' : 'en';
        setServerErrors({ [language]: message(res.code, res.details) });
        return { ok: false, error: null };
      }
      if (res.code === 'RESOURCE_REFERENCE_INVALID') {
        if (step.section === 'toppings' || details?.field === 'toppingIds') {
          return { ok: false, error: await nameDeletedToppings() };
        }
        const fresh = await liveCategories();
        if (fresh.ok) setCats(fresh.data);
        setFieldErrors((e) => ({ ...e, category: t('error.RESOURCE_REFERENCE_INVALID.category') }));
        return { ok: false, error: t('error.RESOURCE_REFERENCE_INVALID.category') };
      }
      return { ok: false, error: message(res.code, res.details) };
    });

    for (const r of results) {
      if (r.ok) {
        done.push(r.section);
        latest = settle(latest, current, r.section);
      } else if (r.error === null) fieldRefused = true;
      else failures[r.section] = r.error;
    }
    const failed = Object.keys(failures) as Section[];

    if (mode === 'new' && id && !failed.includes('basics')) {
      // The product exists now: continue on its own page, carrying a failed photo along.
      clearUnsaved(key);
      const query = failed.includes('photo') ? '?notice=photoFailed' : '?notice=created';
      return router.replace(`/admin/products/${id}${query}`);
    }
    setInitial(latest);
    if (fieldRefused && failed.length === 0) {
      if (done.includes('photo')) setPhoto({ kind: 'unchanged' });
      setSectionErrors({});
      setBar(null); // back to *Unsaved changes in …* for what is left
      return requestAnimationFrame(() => summary.current?.focus());
    }
    if (failed.length === 0) {
      if (photo.kind !== 'unchanged') setPhoto({ kind: 'unchanged' });
      setSectionErrors({});
      setBar({ kind: 'saved' });
      return router.refresh();
    }
    if (done.includes('photo')) setPhoto({ kind: 'unchanged' });
    setSectionErrors(failures);
    setBar({ kind: 'partial', saved: done, failed });
  };

  const discard = () => {
    setForm(initial);
    setPhoto({ kind: 'unchanged' });
    setIssues({ name: [], description: [] });
    setFieldErrors({});
    setServerErrors({});
    setSectionErrors({});
    setBar(null);
  };

  const removeProduct = async () => {
    if (!product) return;
    setDialogPending(true);
    const res = await deleteProduct(product.id);
    setDialogPending(false);
    if (!res.ok) return setDialogError(message(res.code, res.details));
    clearUnsaved(key);
    router.replace('/admin/products');
  };

  const restore = async () => {
    if (!product) return;
    setRestoreError(null);
    const res = await restoreProduct(product.id);
    if (res.ok) return router.refresh();
    const d = res.details as { status?: string } | undefined;
    if (res.code === 'INVALID_STATE' && d?.status === 'CATEGORY_DELETED') {
      return setRestoreError({ category: localized(product.categoryName, locale) });
    }
    setRestoreError(message(res.code, res.details));
  };

  const sees = product ? customerSees(product.isAvailable, product.stockQty) : null;
  const offered = (size: (typeof SIZES)[number]) => form.sizes.find((s) => s.size === size);
  const setDelta = (size: (typeof SIZES)[number], value: number | null) =>
    patch({
      sizes:
        value === null
          ? form.sizes.filter((s) => s.size !== size)
          : offered(size)
            ? form.sizes.map((s) => (s.size === size ? { ...s, priceDeltaVnd: value } : s))
            : [...form.sizes, { size, priceDeltaVnd: value }],
    });
  const title = product ? localized(product.name, locale) : t('editor.titleNew');

  return (
    <div className="-mt-2 flex flex-col gap-5">
      <Link
        href="/admin/products"
        className="-mb-1 inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium"
      >
        <ChevronLeft aria-hidden size={18} />
        {t('editor.back')}
      </Link>
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-[28px] leading-9 font-bold">{title}</h1>
        {deleted ? (
          <Pill fill="bg-base-200" dot="bg-base-content">
            {t('status.deleted')}
          </Pill>
        ) : sees === 'onSale' ? (
          <Pill fill="bg-secondary text-secondary-content" dot="bg-secondary-content">
            {t('sees.onSale')}
          </Pill>
        ) : (
          sees && (
            <Pill fill="bg-neutral text-neutral-content" dot="bg-neutral-content">
              {t(`sees.${sees}`)}
            </Pill>
          )
        )}
      </div>
      {notice === 'created' && <Alert type="success">{t('editor.created')}</Alert>}
      {notice === 'photoFailed' && <ErrorNotice>{t('editor.photoFailed')}</ErrorNotice>}
      {restoreError && (
        <ErrorNotice>
          {typeof restoreError === 'string' ? (
            restoreError
          ) : (
            <>
              {t('product.restoreRefused', { name: restoreError.category })}{' '}
              <Link href="/admin/categories?deleted=true" className="underline">
                {t('product.restoreCategory')}
              </Link>
            </>
          )}
        </ErrorNotice>
      )}
      {problems > 0 && (
        <div ref={summary} tabIndex={-1} role="alert">
          <Notice type="error">{t('editor.summary', { count: problems })}</Notice>
        </div>
      )}

      <fieldset disabled={deleted || saving} className="flex flex-col gap-5">
        <Card
          id={`${key}-basics`}
          title={t('editor.basics')}
          hint={t('editor.basicsHint')}
          error={sectionErrors.basics}
        >
          <label className="flex flex-col gap-1.5">
            <span className={label}>{t('editor.category')}</span>
            <select
              value={form.categoryId}
              required
              aria-invalid={fieldErrors.category ? true : undefined}
              onChange={(e) => patch({ categoryId: e.target.value })}
              className={`select w-75 text-[15px] ${fieldErrors.category ? 'select-error' : ''} ${form.categoryId ? '' : 'text-base-content/72'}`}
            >
              {!form.categoryId && (
                <option value="" disabled>
                  {t('editor.chooseCategory')}
                </option>
              )}
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {localized(c.name, locale)}
                </option>
              ))}
              {!cats.some((c) => c.id === form.categoryId) && form.categoryId && (
                <option value={form.categoryId}>
                  {localized(product?.categoryName ?? { en: '', vi: '' }, locale)}
                </option>
              )}
            </select>
            {fieldErrors.category && <FieldError>{fieldErrors.category}</FieldError>}
          </label>
          <BilingualField
            label={t('editor.name')}
            required
            max={PRODUCT_NAME_MAX_LENGTH}
            value={form.name}
            onChange={(name) => patch({ name })}
            issues={issues.name}
            serverErrors={serverErrors}
            placeholder={
              mode === 'new'
                ? { en: t('editor.placeholder.nameEn'), vi: t('editor.placeholder.nameVi') }
                : undefined
            }
          />
          <BilingualField
            label={t('editor.description')}
            kind="textarea"
            noun="description"
            max={PRODUCT_DESCRIPTION_MAX_LENGTH}
            value={form.description}
            onChange={(description) => patch({ description })}
            issues={issues.description}
            placeholder={
              mode === 'new'
                ? {
                    en: t('editor.placeholder.description'),
                    vi: t('editor.placeholder.description'),
                  }
                : undefined
            }
          />
          <div className="flex flex-wrap items-start gap-6">
            <label className="flex basis-[412px] flex-col gap-1.5">
              <span className={label}>{t('editor.basePrice')}</span>
              <input
                inputMode="numeric"
                required
                value={Number.isNaN(form.basePriceVnd) ? '' : String(form.basePriceVnd)}
                placeholder={mode === 'new' ? t('editor.placeholder.price') : undefined}
                aria-invalid={fieldErrors.price ? true : undefined}
                onChange={(e) => patch({ basePriceVnd: price(e.target.value) })}
                className={`input w-55 text-[15px] ${fieldErrors.price ? 'input-error' : ''}`}
              />
              {fieldErrors.price ? (
                <FieldError>{fieldErrors.price}</FieldError>
              ) : (
                isMoney(form.basePriceVnd) && (
                  <span className={hintText}>
                    {t('editor.shownAs', { price: formatVnd(form.basePriceVnd, locale) })} ·{' '}
                    {t('editor.priceNote')}
                  </span>
                )
              )}
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={label}>{t('editor.sortOrder')}</span>
              <input
                inputMode="numeric"
                value={String(form.sortOrder)}
                onChange={(e) => patch({ sortOrder: digits(e.target.value) })}
                className="input w-30 text-[15px]"
              />
              {fieldErrors.sort && <FieldError>{fieldErrors.sort}</FieldError>}
            </label>
          </div>
        </Card>

        <Card
          id={`${key}-sizes`}
          title={t('editor.sizes')}
          hint={t('editor.sizesHint')}
          error={sectionErrors.sizes}
        >
          {/* Frame 100:1600's Size Editor: size, *Offered*, the change, what the customer pays. */}
          <div className="grid grid-cols-[140px_90px_180px_160px] items-center gap-x-2 gap-y-2 text-[15px] leading-[22px]">
            {(['size', 'offered', 'change', 'pays'] as const).map((col) => (
              <span key={col} className={`${hintText} font-semibold`}>
                {t(`editor.${col}`)}
              </span>
            ))}
            {SIZES.map((size) => {
              const row = offered(size);
              return (
                <div key={size} className="contents">
                  <span className={`py-1 font-semibold ${row ? '' : 'text-base-content/72'}`}>
                    {size} · {t(`menu:product.size.name.${size}`)}
                  </span>
                  <label className="flex min-h-11 items-center py-1">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-primary"
                      aria-label={size}
                      checked={Boolean(row)}
                      onChange={(e) => setDelta(size, e.target.checked ? 0 : null)}
                    />
                  </label>
                  <div className="flex items-center gap-1.5 py-1">
                    <span aria-hidden className="text-base-content/72 font-medium">
                      {'+ ₫' /* the frame's sign and currency, not words */}
                    </span>
                    <GroupedInput
                      aria-label={`${t('editor.change')} ${size}`}
                      value={row?.priceDeltaVnd ?? 0}
                      locale={locale}
                      disabled={!row}
                      onChange={(value) => setDelta(size, value)}
                      className="input w-30 text-[15px] disabled:opacity-50"
                    />
                  </div>
                  {row ? (
                    <span className="py-1 font-bold tabular-nums">
                      {isMoney(form.basePriceVnd) && isMoney(row.priceDeltaVnd)
                        ? formatVnd(
                            computeUnitPrice(form.basePriceVnd, row.priceDeltaVnd, []),
                            locale,
                          )
                        : '—'}
                    </span>
                  ) : (
                    <span className="text-base-content/72 py-1">{t('editor.notOffered')}</span>
                  )}
                </div>
              );
            })}
          </div>
          {fieldErrors.sizes && <FieldError>{fieldErrors.sizes}</FieldError>}
          <p className={hintText}>
            {t('editor.sizesNote', {
              base: isMoney(form.basePriceVnd) ? formatVnd(form.basePriceVnd, locale) : '—',
            })}
          </p>
        </Card>

        <Card
          id={`${key}-toppings`}
          title={t('editor.toppings')}
          hint={t('editor.toppingsHint')}
          error={sectionErrors.toppings}
        >
          {toppings.filter((x) => !x.deletedAt).length === 0 ? (
            <p>{t('editor.noToppings')}</p>
          ) : (
            <ul className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
              {toppings
                .filter((x) => !x.deletedAt)
                .map((x) => (
                  <li key={x.id}>
                    <label className="flex min-h-12 items-center gap-3">
                      <input
                        type="checkbox"
                        className="checkbox checkbox-primary"
                        checked={form.toppingIds.includes(x.id)}
                        onChange={(e) =>
                          patch({
                            toppingIds: e.target.checked
                              ? [...form.toppingIds, x.id]
                              : form.toppingIds.filter((id) => id !== x.id),
                          })
                        }
                      />
                      <span className="flex-1">{localized(x.name, locale)}</span>
                      <span className="text-base-content/72 pr-2 text-sm font-medium tabular-nums">
                        {formatVnd(x.priceVnd, locale)}
                      </span>
                    </label>
                  </li>
                ))}
            </ul>
          )}
        </Card>

        <Card
          id={`${key}-photo`}
          title={t('editor.photo')}
          hint={t('editor.photoHint')}
          error={sectionErrors.photo}
        >
          <ImageUploader
            currentUrl={imageUrl}
            choice={photo}
            onChange={setPhoto}
            disabled={deleted}
            uploading={saving && photo.kind === 'set'}
          />
        </Card>
      </fieldset>

      {/* What the customer sees is the pill by the title (frame 100:1600); here, the count. */}
      <Card id={`${key}-stock`} title={t('editor.stock')}>
        <div className="flex items-center gap-3">
          <p className="text-base-content/85 flex-1 text-[15px] leading-[22px]">
            {!product
              ? t('editor.stockNew')
              : product.stockQty === null
                ? t('editor.stockNone')
                : t('editor.stockCounted', { count: product.stockQty })}
          </p>
          <Link
            href="/staff/products"
            className="text-primary inline-flex min-h-11 items-center text-sm font-semibold underline"
          >
            {t('editor.openStock')}
          </Link>
        </div>
      </Card>

      {product && (
        <Card
          id={`${key}-danger`}
          title={deleted ? t('editor.restore') : t('editor.danger')}
          hint={deleted ? t('editor.deletedHint') : t('editor.deleteHint')}
          danger={!deleted}
        >
          {deleted ? (
            <button
              type="button"
              className="btn btn-secondary min-h-11 self-start"
              onClick={() => void restore()}
            >
              {t('editor.restore')}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-error min-h-11 self-start"
              onClick={() => {
                setDialogError(null);
                setLeaveDelete(true);
              }}
            >
              {t('editor.danger')}
            </button>
          )}
        </Card>
      )}

      {(changed || bar || mode === 'new') && !deleted && (
        <SaveBar
          state={
            bar ??
            (mode === 'new' && !changed ? { kind: 'new' } : { kind: 'unsaved', sections: dirty })
          }
          onSave={() => void save()}
          onDiscard={discard}
          onRetry={(section) => void save(section)}
          create={mode === 'new'}
        />
      )}

      {leaveDelete && product && (
        <AdminConfirmDialog
          title={t('confirm.deleteTitle', { name: title })}
          body={t('editor.deleteHint')}
          confirmLabel={t('action.delete')}
          pending={dialogPending}
          error={dialogError}
          onConfirm={() => void removeProduct()}
          onClose={() => setLeaveDelete(false)}
        />
      )}
    </div>
  );
}

/** A new form counts as edited once anything differs from a blank one. */
function isNewTouched(form: ProductForm, photo: PhotoChoice): boolean {
  return (
    form.name.en !== '' ||
    form.name.vi !== '' ||
    form.description.en !== '' ||
    form.description.vi !== '' ||
    !Number.isNaN(form.basePriceVnd) ||
    form.sizes.length > 0 ||
    form.toppingIds.length > 0 ||
    photo.kind !== 'unchanged'
  );
}

function imageForm(file: Blob): FormData {
  const data = new FormData();
  data.append('file', file);
  return data;
}

/** What `initial` becomes once `section` has been saved: that section now matches the form. */
function settle(initial: ProductForm, current: ProductForm, section: Section): ProductForm {
  switch (section) {
    case 'basics':
      return {
        ...initial,
        categoryId: current.categoryId,
        name: current.name,
        description: current.description,
        basePriceVnd: current.basePriceVnd,
        sortOrder: current.sortOrder,
      };
    case 'sizes':
      return { ...initial, sizes: current.sizes };
    case 'toppings':
      return { ...initial, toppingIds: current.toppingIds };
    case 'photo':
      return initial;
  }
}
