/**
 * The app's language: the person's choice, else the phone's language when we have it, else English. The
 * catalogs are the shared ones (`@globetrot/i18n`, namespace `mobile` plus the rest); `use-intl` reads them
 * like next-intl does on the web. Currency is never derived from the language.
 */
import { catalogs, DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from '@globetrot/i18n';
import { getLocales } from 'expo-localization';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { IntlProvider } from 'use-intl';
import { readJson, writeJson } from './storage';

/** The first of the phone's languages we support (`pt-*` reads as pt-BR), or English. */
export function deviceLocale(tags: readonly string[]): SupportedLocale {
  for (const tag of tags) {
    if (isSupportedLocale(tag)) return tag;
    if (tag.toLowerCase().startsWith('pt')) return 'pt-BR';
    if (tag.toLowerCase().startsWith('en')) return 'en';
  }
  return DEFAULT_LOCALE;
}

interface LocaleState {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
}

const LocaleContext = createContext<LocaleState>({ locale: DEFAULT_LOCALE, setLocale: () => {} });
const KEY = 'globetrot.locale';

/** Read by non-React code (the auth calls' language header). */
let currentLocale: SupportedLocale = DEFAULT_LOCALE;
export const getCurrentLocale = () => currentLocale;

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<SupportedLocale>(() =>
    deviceLocale(getLocales().map((l) => l.languageTag)),
  );
  useEffect(() => {
    void readJson<string | null>(KEY, null).then((stored) => {
      if (isSupportedLocale(stored)) setLocaleState(stored);
    });
  }, []);
  useEffect(() => {
    currentLocale = locale;
  }, [locale]);
  const value = useMemo<LocaleState>(
    () => ({
      locale,
      setLocale: (next) => {
        setLocaleState(next);
        void writeJson(KEY, next);
      },
    }),
    [locale],
  );
  return (
    <LocaleContext.Provider value={value}>
      <IntlProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
        {children}
      </IntlProvider>
    </LocaleContext.Provider>
  );
}

export const useLocale = () => useContext(LocaleContext);
