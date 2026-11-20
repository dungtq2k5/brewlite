'use client';

import { WifiOff } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createInstance } from 'i18next';
import { I18nextProvider, useTranslation } from 'react-i18next';
import enCommon from '@/i18n/locales/en/common.json';
import enPwa from '@/i18n/locales/en/pwa.json';
import viCommon from '@/i18n/locales/vi/common.json';
import viPwa from '@/i18n/locales/vi/pwa.json';
import { LOCALE_COOKIE, LOCALE_MAX_AGE_SECONDS } from '@/lib/cookies';
import { TicketShape } from './order/OrderTicket';
import { resolveLocale } from '@/i18n/locale';
import { LanguageToggle } from './LanguageToggle';
import type { Locale } from '@/i18n/settings';

const resources = {
  en: { common: enCommon, pwa: enPwa },
  vi: { common: viCommon, pwa: viPwa },
};

/** The ticket's number before there is one — four dashes, as drawn. */
const NO_NUMBER = '– – – –';

const cookieLocale = (): Locale =>
  resolveLocale(new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`).exec(document.cookie)?.[1]);

/**
 * The offline page (16:2). One static document serves both languages, so the language is
 * read from the `bl_locale` cookie after mount, and switched here without the network
 * (the header's usual switch is a Server Action, which cannot run offline).
 */
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function OfflineView() {
  // The prerendered HTML is English; the visitor's cookie takes over on the client.
  const locale = useSyncExternalStore(subscribe, cookieLocale, () => 'en' as Locale);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const i18n = useMemo(() => {
    const instance = createInstance();
    void instance.init({
      lng: locale,
      resources,
      ns: ['common', 'pwa'],
      interpolation: { escapeValue: false },
      initAsync: false,
    });
    return instance;
  }, [locale]);

  const choose = (next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${LOCALE_MAX_AGE_SECONDS}; samesite=lax`;
    listeners.forEach((notify) => notify());
  };

  return (
    <I18nextProvider i18n={i18n}>
      <OfflineContent locale={locale} onChoose={choose} />
    </I18nextProvider>
  );
}

function OfflineContent({
  locale,
  onChoose,
}: Readonly<{ locale: Locale; onChoose: (l: Locale) => void }>) {
  const { t } = useTranslation(['common', 'pwa']);
  return (
    <>
      <header className="pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-15 max-w-288 items-center pr-2 pl-3.5 lg:h-18 lg:px-4">
          <Image
            src="/logo.svg"
            alt={t('common:brand')}
            width={124}
            height={28}
            priority
            unoptimized
            className="max-[379px]:hidden"
          />
          <Image
            src="/symbol.svg"
            alt={t('common:brand')}
            width={28}
            height={28}
            priority
            unoptimized
            className="min-[380px]:hidden"
          />
          <div className="ml-auto">
            <LanguageToggle
              locale={locale}
              onChoose={onChoose}
              groupLabel={t('common:language.label')}
              nameOf={(l) => t(`common:language.name.${l}`)}
              shortOf={(l) => t(`common:language.${l}`)}
            />
          </div>
        </div>
      </header>
      {/* 93 px under the header, 32-px sides (frame 16:2). */}
      <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-8 pt-[93px] pb-8 text-center">
        {/* The large pickup ticket with no number yet — decoration. */}
        <TicketShape no={NO_NUMBER} size="large" />
        <WifiOff aria-hidden size={28} nonScalingStroke />
        <h1 className="text-3xl leading-[38px] font-bold">{t('pwa:offline.title')}</h1>
        <p className="text-base-content/80 text-[17px] leading-[26px]">{t('pwa:offline.body')}</p>
        <button
          type="button"
          className="btn btn-primary w-full"
          onClick={() => window.location.reload()}
        >
          {t('pwa:offline.retry')}
        </button>
      </main>
    </>
  );
}
