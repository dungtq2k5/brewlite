'use client';

import { ChevronDown, Search } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hrefWith } from '@/lib/admin/list-params';

export interface FilterSelect {
  key: string;
  /** Shown on the control, e.g. *Category: All*. */
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
}

/** The frames' filter controls (`96:920`), shared with the orders bar (a GET form, `105:5029`). */
export const filterBar = 'flex flex-wrap items-center gap-2.5';
/** A pill: *Deleted*, *Active only*, the orders' *Date*. `on` is gold (`98:1528`). */
export const chip = (on = false) =>
  `flex h-11 items-center gap-1.5 rounded-full border border-base-300 px-3.5 text-sm leading-5 ${
    on ? 'bg-secondary font-semibold' : 'bg-base-100 font-medium'
  }`;
/** *Clear filters*: just before *Sort*, only when something is narrowed (`98:1293`). */
export const clearFilters =
  'text-primary flex h-11 items-center px-2.5 text-sm leading-5 font-semibold underline';

/** The search box: 300 px, 12 px corners, a 50 % border and its icon. */
export function SearchField({ label, ...input }: { label: string } & ComponentProps<'input'>) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        size={18}
        className="pointer-events-none absolute top-1/2 left-3 z-10 -translate-y-1/2"
      />
      <input
        type="search"
        placeholder={label}
        {...input}
        className="input border-base-content/50 h-11 w-[300px] rounded-xl pl-10 text-[15px] leading-[22px]"
      />
    </label>
  );
}

/**
 * A real `<select>` drawn as the frames' chip with a chevron: a pill, gold with a primary border once
 * something is `chosen` (`98:1293`); or `sort`, 12 px corners and a 30 % border, never gold.
 */
export function ChipSelect({
  label,
  chosen = false,
  sort = false,
  ...select
}: { label: string; chosen?: boolean; sort?: boolean } & ComponentProps<'select'>) {
  const look = sort
    ? 'border-base-content/30 rounded-xl pr-[34px] pl-3 font-medium'
    : `rounded-full pr-9 pl-3.5 ${
        chosen
          ? 'border-primary bg-secondary text-secondary-content font-semibold'
          : 'border-base-300 bg-base-100 font-medium'
      }`;
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select {...select} className={`select h-11 w-auto bg-none text-sm leading-5 ${look}`} />
      <ChevronDown
        aria-hidden
        size={16}
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${sort ? 'right-3' : 'right-3.5'} ${chosen ? 'text-secondary-content' : ''}`}
      />
    </label>
  );
}

/**
 * Search, selects, the *Deleted* chip, sort and *Clear filters* (`96:920`). It only edits the
 * address (`router.replace`); the page is a Server Component that reads it, so a reload, the back
 * button and a shared link all keep the filters. Search waits 300 ms after the last keystroke.
 */
export function FilterBar({
  current,
  defaults = {},
  search = true,
  searchLabel,
  toggles = [],
  selects = [],
  deleted = true,
  sort,
}: Readonly<{
  current: Record<string, string>;
  defaults?: Record<string, string>;
  search?: boolean;
  /** The search box's words, when it is not a *name* search. */
  searchLabel?: string;
  /** Extra on/off chips (`?key=true`), e.g. *Active only*. */
  toggles?: readonly { key: string; label: string; on: boolean }[];
  selects?: readonly FilterSelect[];
  deleted?: boolean;
  sort?: { value: string; options: readonly { value: string; label: string }[] };
}>) {
  const { t } = useTranslation('admin');
  const router = useRouter();
  const path = usePathname();
  const [text, setText] = useState(current.q ?? '');

  const go = (patch: Record<string, string | undefined>) =>
    router.replace(hrefWith(path, current, patch, defaults));

  // Search waits 300 ms after the last keystroke; each keystroke restarts the wait.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const typeSearch = (value: string) => {
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (value.trim() !== (current.q ?? '')) go({ q: value.trim() });
    }, 300);
  };

  const isDeleted = current.deleted === 'true';
  // *Deleted* is another view, not a narrowing: the frame shows no *Clear filters* for it (`98:1528`).
  const filtered =
    Boolean(current.q) ||
    toggles.some((x) => x.on) ||
    selects.some((s) => s.value !== '') ||
    (sort ? sort.value !== (defaults.sort ?? sort.options[0]?.value) : false);

  return (
    <div className={filterBar}>
      {search && (
        <SearchField
          label={searchLabel ?? t('list.search')}
          value={text}
          onChange={(e) => typeSearch(e.target.value)}
        />
      )}
      {selects.map((select) => (
        <ChipSelect
          key={select.key}
          label={select.label}
          chosen={select.value !== ''}
          value={select.value}
          onChange={(e) => go({ [select.key]: e.target.value })}
        >
          {select.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </ChipSelect>
      ))}
      {toggles.map((toggle) => (
        <button
          key={toggle.key}
          type="button"
          aria-pressed={toggle.on}
          onClick={() => go({ [toggle.key]: toggle.on ? undefined : 'true' })}
          className={chip(toggle.on)}
        >
          {toggle.label}
        </button>
      ))}
      {deleted && (
        <button
          type="button"
          aria-pressed={isDeleted}
          onClick={() => go({ deleted: isDeleted ? undefined : 'true' })}
          className={chip(isDeleted)}
        >
          {t('list.deleted')}
        </button>
      )}
      <span aria-hidden className="flex-1" />
      {filtered && (
        <button type="button" className={clearFilters} onClick={() => router.replace(path)}>
          {t('list.clear')}
        </button>
      )}
      {sort && (
        <ChipSelect
          sort
          label={t('list.sortLabel', { label: '' })}
          value={sort.value}
          onChange={(e) => go({ sort: e.target.value })}
        >
          {sort.options.map((o) => (
            <option key={o.value} value={o.value}>
              {t('list.sortLabel', { label: o.label })}
            </option>
          ))}
        </ChipSelect>
      )}
    </div>
  );
}
