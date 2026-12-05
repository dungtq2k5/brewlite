import { cleanup, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react';
import type { Resource } from 'i18next';
import type { ReactElement } from 'react';
import { afterEach, expect } from 'vitest';
import { I18nProvider } from '@/i18n/I18nProvider';
import type { Locale } from '@/i18n/settings';

// Every namespace of both locales, as the server hands them to the provider: a component test
// asserts the copy a user reads, not a key.
const files = import.meta.glob<{ default: Record<string, unknown> }>(
  '../src/i18n/locales/*/*.json',
  {
    eager: true,
  },
);
const RESOURCES: Resource = {};
for (const [file, json] of Object.entries(files)) {
  const [, locale, ns] = /locales\/(\w+)\/(\w+)\.json$/.exec(file)!;
  (RESOURCES[locale!] ??= {})[ns!] = json.default;
}

afterEach(cleanup);

/** The component inside the app's own i18n provider, in English unless `locale` says otherwise. */
export function renderWithI18n(ui: ReactElement, locale: Locale = 'en'): RenderResult {
  return render(
    <I18nProvider locale={locale} resources={RESOURCES}>
      {ui}
    </I18nProvider>,
  );
}

/** Clicks once the button is enabled: a save still pending keeps it disabled for a moment. */
export async function press(button: HTMLElement): Promise<void> {
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
}
