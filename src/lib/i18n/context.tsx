'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  COOKIE_NAME,
  type I18nContextValue,
  type I18nProviderProps,
  type SupportedLanguage,
  type TranslationKey,
  type TranslationParams,
} from './types';
import { getDictionary, normalizeLanguage, resolveLanguage, translate } from './core';
import { en } from './en';

export const I18nContext = createContext<I18nContextValue | null>(null);

/**
 * Reads a cookie value by name in a browser environment.
 */
function getCookieInBrowser(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match && match[1] ? decodeURIComponent(match[1]) : null;
}

/**
 * Sets a cookie in a browser environment with 1-year expiration.
 */
function setCookieInBrowser(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  const maxAge = 60 * 60 * 24 * 365; // 365 days
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export function I18nProvider({
  children,
  initialLang,
  clientLang,
}: I18nProviderProps): React.JSX.Element {
  // Resolve initial language following standard priority hierarchy
  const [lang, setLangState] = useState<SupportedLanguage>(() => {
    return resolveLanguage({
      cookieLang: initialLang || (typeof document !== 'undefined' ? getCookieInBrowser(COOKIE_NAME) : undefined),
      clientLang,
    });
  });

  const setLang = useCallback((newLang: SupportedLanguage) => {
    const normalized = normalizeLanguage(newLang);
    if (!normalized) return;
    setLangState(normalized);
    setCookieInBrowser(COOKIE_NAME, normalized);
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => {
      return translate(lang, key, params);
    },
    [lang]
  );

  const dict = useMemo(() => getDictionary(lang), [lang]);

  const contextValue: I18nContextValue = useMemo(
    () => ({
      lang,
      language: lang,
      setLang,
      setLanguage: setLang,
      t,
      dict,
      messages: dict,
      supportedLanguages: SUPPORTED_LANGUAGES,
    }),
    [lang, setLang, t, dict]
  );

  return <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>;
}

const fallbackDefaultContext: I18nContextValue = {
  lang: DEFAULT_LANGUAGE,
  language: DEFAULT_LANGUAGE,
  setLang: () => {},
  setLanguage: () => {},
  t: (key: TranslationKey, params?: TranslationParams) => translate(DEFAULT_LANGUAGE, key, params),
  dict: en,
  messages: en,
  supportedLanguages: SUPPORTED_LANGUAGES,
};

/**
 * Hook to access current translation context, active language, and switcher.
 * If used outside an I18nProvider, falls back to English without crashing.
 */
export function useTranslation(): I18nContextValue {
  const context = useContext(I18nContext);
  return context ?? fallbackDefaultContext;
}
