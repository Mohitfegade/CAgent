import {
  DEFAULT_LANGUAGE,
  COOKIE_NAME,
  type LanguageResolutionOptions,
  type SupportedLanguage,
  type TranslationDictionary,
  type TranslationKey,
  type TranslationParams,
} from './types';
import {
  dictionaries,
  getDictionary,
  isSupportedLanguage,
  normalizeLanguage,
  resolveLanguage,
  translate,
} from './core';
import { en } from './en';
import { hi } from './hi';
import { mr } from './mr';

export * from './types';
export { en } from './en';
export { hi } from './hi';
export { mr } from './mr';
export {
  dictionaries,
  isSupportedLanguage,
  normalizeLanguage,
  resolveLanguage,
  getDictionary,
  formatMessage,
  translate,
} from './core';
export { I18nContext, I18nProvider, useTranslation } from './context';

export interface ServerTranslationsResult extends TranslationDictionary {
  t: (key: TranslationKey, params?: TranslationParams) => string;
  lang: SupportedLanguage;
  messages: TranslationDictionary;
  dict: TranslationDictionary;
}

/**
 * Synchronous translation resolver for Server Components or client logic.
 * Accepts a language code, resolution options, or defaults to English.
 *
 * Spreads dictionary sections directly so callers can do either:
 * - const { t } = getTranslations(lang);
 * - const { uploadPanel } = getTranslations(lang);
 * - const { messages } = getTranslations(lang);
 */
export function getTranslations(
  langOrOptions?: SupportedLanguage | string | null | LanguageResolutionOptions
): ServerTranslationsResult {
  const resolvedLang = resolveLanguage(langOrOptions);
  const dict = getDictionary(resolvedLang);

  const t = (key: TranslationKey, params?: TranslationParams): string => {
    return translate(resolvedLang, key, params);
  };

  return {
    ...dict,
    t,
    lang: resolvedLang,
    messages: dict,
    dict,
  };
}

/**
 * Resolves language for Server Components, inspecting incoming cookies() if available.
 */
export async function getServerLanguage(options?: {
  cookieStore?: { get: (name: string) => { value: string } | undefined };
  clientLang?: string | null;
  client?: { preferred_language?: string | null; language?: string | null } | null;
}): Promise<SupportedLanguage> {
  let cookieLang: string | null | undefined = undefined;

  if (options?.cookieStore) {
    cookieLang = options.cookieStore.get(COOKIE_NAME)?.value;
  } else {
    try {
      const { cookies } = await import('next/headers');
      const store = await cookies();
      cookieLang = store.get(COOKIE_NAME)?.value;
    } catch {
      // In non-Next environments or static context, continue without cookie
    }
  }

  return resolveLanguage({
    cookieLang,
    clientLang: options?.clientLang,
    client: options?.client,
  });
}

/**
 * Server-side helper that automatically resolves language via cookies/client and returns translations.
 */
export async function getServerTranslations(options?: {
  cookieStore?: { get: (name: string) => { value: string } | undefined };
  clientLang?: string | null;
  client?: { preferred_language?: string | null; language?: string | null } | null;
}): Promise<ServerTranslationsResult> {
  const lang = await getServerLanguage(options);
  return getTranslations(lang);
}

/**
 * Top-level translation helper defaulting to English.
 */
export function t(key: TranslationKey, params?: TranslationParams): string {
  return translate(DEFAULT_LANGUAGE, key, params);
}
