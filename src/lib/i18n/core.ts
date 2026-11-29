import { en } from './en';
import { hi } from './hi';
import { mr } from './mr';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  type LanguageResolutionOptions,
  type SupportedLanguage,
  type TranslationDictionary,
  type TranslationKey,
  type TranslationParams,
} from './types';

export const dictionaries: Record<SupportedLanguage, TranslationDictionary> = {
  en,
  hi,
  mr,
};

/**
 * Checks whether an unknown value is a supported language code.
 */
export function isSupportedLanguage(lang: unknown): lang is SupportedLanguage {
  return (
    typeof lang === 'string' &&
    (SUPPORTED_LANGUAGES as readonly string[]).includes(lang.trim().toLowerCase())
  );
}

/**
 * Sanitizes and normalizes an input language string, or returns null if unsupported.
 */
export function normalizeLanguage(lang: unknown): SupportedLanguage | null {
  if (typeof lang !== 'string') return null;
  const clean = lang.trim().toLowerCase();
  if ((SUPPORTED_LANGUAGES as readonly string[]).includes(clean)) {
    return clean as SupportedLanguage;
  }
  return null;
}

/**
 * Resolves the active language based on the 3-step priority hierarchy:
 * 1. User explicit session/cookie override (e.g. `gst_lang` cookie or active selector)
 * 2. Client preferred language (`client.preferred_language` / `clients.language`)
 * 3. Fallback to English (`'en'`)
 */
export function resolveLanguage(
  input?: LanguageResolutionOptions | SupportedLanguage | string | null
): SupportedLanguage {
  if (!input) {
    return DEFAULT_LANGUAGE;
  }

  // If a direct string or language code was passed:
  if (typeof input === 'string') {
    const normalized = normalizeLanguage(input);
    return normalized ?? DEFAULT_LANGUAGE;
  }

  // 1. Priority 1: User explicit session / cookie override
  const cookieNormalized = normalizeLanguage(input.cookieLang);
  if (cookieNormalized) {
    return cookieNormalized;
  }

  // 2. Priority 2: Client preferred language
  const directClientLang = normalizeLanguage(input.clientLang);
  if (directClientLang) {
    return directClientLang;
  }

  const clientPreferred = normalizeLanguage(input.client?.preferred_language);
  if (clientPreferred) {
    return clientPreferred;
  }

  const clientLanguage = normalizeLanguage(input.client?.language);
  if (clientLanguage) {
    return clientLanguage;
  }

  // 3. Priority 3: Fallback to English ('en')
  return DEFAULT_LANGUAGE;
}

/**
 * Returns the full message dictionary for the specified language.
 * Falls back to English dictionary if unsupported.
 */
export function getDictionary(lang?: unknown): TranslationDictionary {
  const resolved = normalizeLanguage(lang) ?? DEFAULT_LANGUAGE;
  return dictionaries[resolved] ?? en;
}

/**
 * Substitutes `{placeholder}` tokens in a message with values from `params`.
 */
export function formatMessage(template: string, params?: TranslationParams): string {
  if (!params || Object.keys(params).length === 0) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, paramName) => {
    if (paramName in params) {
      const val = params[paramName];
      return val !== undefined && val !== null ? String(val) : '';
    }
    return match;
  });
}

/**
 * Traverses a nested object by dot-separated path (e.g. "uploadPanel.dragDrop").
 */
function getNestedValue(obj: unknown, path: string): string | null {
  if (!obj || typeof obj !== 'object') return null;
  const segments = path.split('.');
  let current: unknown = obj;

  for (const segment of segments) {
    if (current && typeof current === 'object' && segment in current) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return null;
    }
  }

  return typeof current === 'string' ? current : null;
}

/**
 * Translates a key for the given language with fallback to English.
 * If not found in the target language or in English, returns the key itself.
 */
export function translate(
  lang: unknown,
  key: TranslationKey | string,
  params?: TranslationParams
): string {
  const resolvedLang = normalizeLanguage(lang) ?? DEFAULT_LANGUAGE;
  const targetDict = dictionaries[resolvedLang] ?? en;

  // 1. Try finding in target language dictionary
  let rawMessage = getNestedValue(targetDict, key);

  // 2. Fallback to English if missing or empty in target language
  if (rawMessage === null && resolvedLang !== DEFAULT_LANGUAGE) {
    rawMessage = getNestedValue(en, key);
  }

  // 3. Fallback to key if not found anywhere
  if (rawMessage === null) {
    return key;
  }

  return formatMessage(rawMessage, params);
}
