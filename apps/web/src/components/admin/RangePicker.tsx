'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { hrefWith } from '@/lib/admin/list-params';
import type { RangePreset } from '@/lib/admin/range';
import { Notice } from '../Notice';

/**
 * Preset chips as links, and for *Custom…* two date chips in a plain GET form right after them
 * (`106:6700`) — the range lives in the address (`?range=7d`, `?range=custom&from=…&to=…`), so a
 * reload and a shared link keep it. A complete date applies itself (and Enter submits). A bad
 * custom range flags both fields (`error`) and a warning under the row says why; the page then sends nothing to the API. `heading` starts the row (`Sales`).
 */
export function RangePicker({
  path,
  params,
  presets,
  defaultPreset,
  labels,
  active,
  custom,
  error,
  fromLabel,
  toLabel,
  applyLabel,
  navLabel,
  heading,
}: Readonly<{
  path: string;
  /** Other parameters to keep (`{ id }` is in the path, so usually empty). */
  params: Record<string, string>;
  presets: readonly RangePreset[];
  /** The chip that needs no `range` parameter. */
  defaultPreset: RangePreset;
  labels: Record<string, string>;
  active: RangePreset;
  custom: { from: string; to: string };
  error?: string;
  fromLabel: string;
  toLabel: string;
  applyLabel: string;
  navLabel: string;
  heading?: ReactNode;
}>) {
  const chip = 'inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm';
  const chipClass = (p: RangePreset) =>
    `${chip} ${active === p ? 'bg-primary text-primary-content border-primary font-semibold' : 'bg-base-100 border-base-300 font-medium'}`;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        {heading && <div className="mr-auto pr-1">{heading}</div>}
        <nav aria-label={navLabel} className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Link
              key={p}
              href={
                p === 'custom'
                  ? hrefWith(path, params, { range: 'custom', from: custom.from, to: custom.to })
                  : hrefWith(path, params, {
                      range: p === defaultPreset ? undefined : p,
                      from: undefined,
                      to: undefined,
                    })
              }
              replace
              aria-current={active === p ? 'true' : undefined}
              className={chipClass(p)}
            >
              {labels[p]}
            </Link>
          ))}
        </nav>
        {active === 'custom' && (
          <form method="get" action={path} className="flex flex-wrap items-center gap-2">
            {Object.entries(params).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <input type="hidden" name="range" value="custom" />
            {(
              [
                ['from', fromLabel, custom.from],
                ['to', toLabel, custom.to],
              ] as const
            ).map(([name, label, value]) => (
              <label key={name}>
                <span className="sr-only">{label}</span>
                <input
                  type="date"
                  name={name}
                  defaultValue={value}
                  aria-invalid={error ? true : undefined}
                  // A year still being typed (0002, 0020…) is a valid date too: wait for a real one.
                  onChange={(e) => {
                    if (e.target.value >= '2000') e.target.form?.requestSubmit();
                  }}
                  className={`input min-h-11 w-auto rounded-[10px] px-3 text-sm font-medium ${error ? 'input-error border-2' : ''}`}
                />
              </label>
            ))}
            {/* The default button lets Enter submit the form; a change already applies it. */}
            <button type="submit" hidden>
              {applyLabel}
            </button>
          </form>
        )}
      </div>
      {error && (
        <div role="alert">
          <Notice type="warning">{error}</Notice>
        </div>
      )}
    </div>
  );
}
