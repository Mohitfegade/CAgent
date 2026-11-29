import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  COOKIE_NAME,
  DEFAULT_LANGUAGE,
  I18nProvider,
  SUPPORTED_LANGUAGES,
  dictionaries,
  en,
  formatMessage,
  getDictionary,
  getTranslations,
  hi,
  isSupportedLanguage,
  mr,
  normalizeLanguage,
  resolveLanguage,
  t,
  translate,
  useTranslation,
} from '../index';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Recursively collects all dot-separated key paths from a dictionary object.
 */
function collectLeafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  let keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys = keys.concat(collectLeafKeys(value as Record<string, unknown>, fullPath));
    } else {
      keys.push(fullPath);
    }
  }
  return keys;
}

/**
 * Retrieves value from a nested object using a dot-separated path.
 */
function getValueByPath(obj: Record<string, unknown>, keyPath: string): unknown {
  const parts = keyPath.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return current;
}

describe('i18n Core Specifications & Parity', () => {
  describe('Requirement 1: Native Review Comment Header', () => {
    it('asserts that hi.ts starts with // NEEDS_NATIVE_REVIEW on line 1', () => {
      const hiFilePath = path.resolve(__dirname, '../hi.ts');
      expect(fs.existsSync(hiFilePath)).toBe(true);

      const content = fs.readFileSync(hiFilePath, 'utf-8');
      const lines = content.split(/\r?\n/);
      expect(lines[0].trim()).toBe('// NEEDS_NATIVE_REVIEW');
    });

    it('asserts that mr.ts starts with // NEEDS_NATIVE_REVIEW on line 1', () => {
      const mrFilePath = path.resolve(__dirname, '../mr.ts');
      expect(fs.existsSync(mrFilePath)).toBe(true);

      const content = fs.readFileSync(mrFilePath, 'utf-8');
      const lines = content.split(/\r?\n/);
      expect(lines[0].trim()).toBe('// NEEDS_NATIVE_REVIEW');
    });
  });

  describe('Requirement 2: 100% Key Parity Across Languages', () => {
    const enKeys = collectLeafKeys(en as unknown as Record<string, unknown>).sort();
    const hiKeys = collectLeafKeys(hi as unknown as Record<string, unknown>).sort();
    const mrKeys = collectLeafKeys(mr as unknown as Record<string, unknown>).sort();

    it('asserts that en.ts contains all required domain sections', () => {
      expect(en).toHaveProperty('common');
      expect(en).toHaveProperty('nav');
      expect(en).toHaveProperty('uploadStatus');
      expect(en).toHaveProperty('uploadPanel');
      expect(en).toHaveProperty('voiceNote');
      expect(en).toHaveProperty('documentStatusTags');
      expect(en).toHaveProperty('resendPrompt');
      expect(en).toHaveProperty('billsPage');
      expect(en).toHaveProperty('statutory');
      expect(en).toHaveProperty('languages');
      expect(enKeys.length).toBeGreaterThanOrEqual(70);
    });

    it('asserts 100% key parity: every key in en.ts exists in hi.ts', () => {
      const missingInHi = enKeys.filter((k) => !hiKeys.includes(k));
      expect(missingInHi).toEqual([]);

      const extraInHi = hiKeys.filter((k) => !enKeys.includes(k));
      expect(extraInHi).toEqual([]);

      expect(hiKeys).toEqual(enKeys);
    });

    it('asserts 100% key parity: every key in en.ts exists in mr.ts', () => {
      const missingInMr = enKeys.filter((k) => !mrKeys.includes(k));
      expect(missingInMr).toEqual([]);

      const extraInMr = mrKeys.filter((k) => !enKeys.includes(k));
      expect(extraInMr).toEqual([]);

      expect(mrKeys).toEqual(enKeys);
    });

    it('asserts that every section matches structure across all languages', () => {
      const sections = Object.keys(en);
      expect(Object.keys(hi)).toEqual(sections);
      expect(Object.keys(mr)).toEqual(sections);
    });
  });

  describe('Requirement 3: No Empty String Values', () => {
    const allLanguages = [
      { code: 'en', dict: en },
      { code: 'hi', dict: hi },
      { code: 'mr', dict: mr },
    ];

    allLanguages.forEach(({ code, dict }) => {
      it(`asserts no empty or whitespace-only string values in ${code}.ts`, () => {
        const keys = collectLeafKeys(dict as unknown as Record<string, unknown>);
        const emptyKeys: string[] = [];

        for (const k of keys) {
          const val = getValueByPath(dict as unknown as Record<string, unknown>, k);
          if (typeof val !== 'string' || val.trim().length === 0) {
            emptyKeys.push(k);
          }
        }

        expect(emptyKeys).toEqual([]);
      });
    });
  });

  describe('Requirement 4: Language Resolution Priority Hierarchy', () => {
    it('Priority 1: respects user explicit cookie override over client preference and fallback', () => {
      const resolved = resolveLanguage({
        cookieLang: 'mr',
        clientLang: 'hi',
        client: { preferred_language: 'en' },
      });
      expect(resolved).toBe('mr');
    });

    it('Priority 1: handles direct language string parameter', () => {
      expect(resolveLanguage('hi')).toBe('hi');
      expect(resolveLanguage('mr')).toBe('mr');
      expect(resolveLanguage('en')).toBe('en');
    });

    it('Priority 2: falls back to clientLang when cookie override is missing', () => {
      const resolved = resolveLanguage({
        cookieLang: null,
        clientLang: 'hi',
      });
      expect(resolved).toBe('hi');
    });

    it('Priority 2: resolves client.preferred_language if clientLang is absent', () => {
      const resolved = resolveLanguage({
        client: { preferred_language: 'mr' },
      });
      expect(resolved).toBe('mr');
    });

    it('Priority 2: resolves client.language if preferred_language is absent', () => {
      const resolved = resolveLanguage({
        client: { language: 'hi' },
      });
      expect(resolved).toBe('hi');
    });

    it('Priority 3: falls back to English when language is unsupported or invalid', () => {
      expect(resolveLanguage('french')).toBe(DEFAULT_LANGUAGE);
      expect(resolveLanguage({ cookieLang: 'invalid', clientLang: 'de' })).toBe('en');
      expect(resolveLanguage(null)).toBe('en');
      expect(resolveLanguage(undefined)).toBe('en');
    });
  });

  describe('Requirement 5: Fallback & Translation Retrieval Behavior', () => {
    it('translates nested keys correctly in target language', () => {
      expect(translate('en', 'common.home')).toBe('Home');
      expect(translate('hi', 'common.home')).toBe('होम');
      expect(translate('mr', 'common.home')).toBe('होम');
    });

    it('falls back to English when key is missing in target language', () => {
      // Create a mock dictionary that omits a key
      const originalHiCommon = dictionaries.hi.common;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        delete (dictionaries.hi.common as any).appName;

        const result = translate('hi', 'common.appName');
        expect(result).toBe('GST Saathi'); // Fallback to en.common.appName
      } finally {
        dictionaries.hi.common = originalHiCommon;
      }
    });

    it('returns the raw key when missing in both target and English dictionaries', () => {
      const nonExistentKey = 'nonExistentSection.missingKey';
      const result = translate('hi', nonExistentKey);
      expect(result).toBe(nonExistentKey);
    });

    it('handles unsupported language by falling back to English dictionary', () => {
      expect(translate('es', 'uploadPanel.camera')).toBe('Take photo with camera');
    });

    it('substitutes parameters using formatMessage', () => {
      const formatted = formatMessage('Hello {name}, your bill total is {amount}', {
        name: 'Sharma Traders',
        amount: 4500,
      });
      expect(formatted).toBe('Hello Sharma Traders, your bill total is 4500');
    });

    it('translates with parameter interpolation via translate helper', () => {
      const enRes = translate('en', 'billsPage.showingBillsFor', { month: 'October 2026' });
      expect(enRes).toBe('Showing bills sent for October 2026');

      const hiRes = translate('hi', 'billsPage.showingBillsFor', { month: 'अक्टूबर 2026' });
      expect(hiRes).toBe('अक्टूबर 2026 के लिए भेजे गए बिल दिखाए जा रहे हैं');

      const mrRes = translate('mr', 'billsPage.showingBillsFor', { month: 'ऑक्टोबर 2026' });
      expect(mrRes).toBe('ऑक्टोबर 2026 साठी पाठवलेले बिल दाखवले जात आहेत');
    });

    it('top-level t helper translates with English default', () => {
      expect(t('common.bills')).toBe('Bills');
      expect(t('billsPage.showingBillsFor', { month: 'November 2026' })).toBe(
        'Showing bills sent for November 2026'
      );
    });
  });

  describe('Requirement 6: getTranslations Server Component Helper', () => {
    it('returns bound t function, dictionary sections, and resolved language', () => {
      const i18n = getTranslations('hi');
      expect(i18n.lang).toBe('hi');
      expect(i18n.t('uploadStatus.ready')).toBe('फाइलिंग के लिए तैयार');
      expect(i18n.uploadPanel.camera).toBe('कैमरे से फोटो लें');
      expect(i18n.messages.voiceNote.prompt).toBe('इस बिल के बारे में हमें बताएं');
    });

    it('supports Marathi via getTranslations', () => {
      const i18n = getTranslations('mr');
      expect(i18n.lang).toBe('mr');
      expect(i18n.t('uploadStatus.ready')).toBe('फायलिंगसाठी तयार');
      expect(i18n.uploadPanel.camera).toBe('कॅमेऱ्याने फोटो घ्या');
    });

    it('supports fallback to English when no argument is passed', () => {
      const i18n = getTranslations();
      expect(i18n.lang).toBe('en');
      expect(i18n.t('uploadStatus.ready')).toBe('Ready for filing');
    });
  });

  describe('Requirement 7: Voice Note & Owner Portal Specific Content', () => {
    it('provides all required voice note strings in all 3 languages', () => {
      const expectedVoiceKeys = [
        'prompt',
        'subtitle',
        'recordAudio',
        'stopRecording',
        'listenPreview',
        'uploadAudio',
        'recordingFailed',
        'notVerifiedNote',
      ];

      for (const key of expectedVoiceKeys) {
        expect(en.voiceNote).toHaveProperty(key);
        expect(hi.voiceNote).toHaveProperty(key);
        expect(mr.voiceNote).toHaveProperty(key);

        expect(typeof (en.voiceNote as unknown as Record<string, string>)[key]).toBe('string');
        expect(typeof (hi.voiceNote as unknown as Record<string, string>)[key]).toBe('string');
        expect(typeof (mr.voiceNote as unknown as Record<string, string>)[key]).toBe('string');
      }
    });

    it('provides all document status tags & flags in all 3 languages', () => {
      const expectedTags = [
        'unclearScan',
        'missingGstin',
        'fadedText',
        'needsResubmission',
        'missingInvoiceNo',
        'missingDate',
        'taxMismatch',
        'duplicate',
      ];

      for (const tag of expectedTags) {
        expect(en.documentStatusTags).toHaveProperty(tag);
        expect(hi.documentStatusTags).toHaveProperty(tag);
        expect(mr.documentStatusTags).toHaveProperty(tag);
      }
    });

    it('provides resend request prompts in all 3 languages', () => {
      expect(en.resendPrompt.caRequested).toBe('Your CA requested a clearer bill');
      expect(en.resendPrompt.reasonFromAccountant).toBe('Reason from accountant');

      expect(hi.resendPrompt.caRequested).toContain('सीए');
      expect(hi.resendPrompt.reasonFromAccountant).toContain('कारण');

      expect(mr.resendPrompt.caRequested).toContain('सीए');
      expect(mr.resendPrompt.reasonFromAccountant).toContain('कारण');
    });
  });

  describe('Requirement 8: Statutory Copy Compliance (docs/AGENT_HEADER.md)', () => {
    it('statutory IMS acceptance copy complies with section 3.1 wording', () => {
      // Must NOT state "mandatory since April 2026"
      // Must state that invoices with no action are treated as accepted when GSTR-2B is generated on the 14th
      expect(en.statutory.imsAcceptance).toBe(
        'Invoices with no action are treated as accepted when GSTR-2B is generated on the 14th.'
      );
      expect(en.statutory.imsAcceptance).not.toContain('mandatory since April 2026');
      expect(hi.statutory.imsAcceptance).toContain('14');
      expect(mr.statutory.imsAcceptance).toContain('14');
    });

    it('statutory interest references Section 50 without fixed rate', () => {
      expect(en.statutory.interestSection50).toBe('Interest under Section 50');
      expect(en.statutory.interestSection50).not.toContain('18%');
      expect(en.statutory.interestSection50).not.toContain('24%');
    });
  });

  describe('Utilities and Guards', () => {
    it('COOKIE_NAME is gst_lang', () => {
      expect(COOKIE_NAME).toBe('gst_lang');
    });

    it('SUPPORTED_LANGUAGES contains en, hi, mr', () => {
      expect(SUPPORTED_LANGUAGES).toEqual(['en', 'hi', 'mr']);
    });

    it('isSupportedLanguage validates accurately', () => {
      expect(isSupportedLanguage('en')).toBe(true);
      expect(isSupportedLanguage('hi')).toBe(true);
      expect(isSupportedLanguage('mr')).toBe(true);
      expect(isSupportedLanguage('fr')).toBe(false);
      expect(isSupportedLanguage('')).toBe(false);
      expect(isSupportedLanguage(123)).toBe(false);
      expect(isSupportedLanguage(null)).toBe(false);
    });

    it('normalizeLanguage cleans whitespace and case', () => {
      expect(normalizeLanguage('  HI  ')).toBe('hi');
      expect(normalizeLanguage('MR')).toBe('mr');
      expect(normalizeLanguage('EN')).toBe('en');
      expect(normalizeLanguage('es')).toBe(null);
    });

    it('getDictionary returns corresponding dictionary', () => {
      expect(getDictionary('en')).toBe(en);
      expect(getDictionary('hi')).toBe(hi);
      expect(getDictionary('mr')).toBe(mr);
      expect(getDictionary('unknown')).toBe(en);
    });
  });

  describe('Requirement 9: Client Provider & useTranslation Hook', () => {
    function TestConsumer() {
      const { t, lang, supportedLanguages } = useTranslation();
      return React.createElement(
        'div',
        {
          'data-testid': 'consumer',
          'data-lang': lang,
          'data-languages': supportedLanguages.join(','),
        },
        React.createElement('span', { 'data-testid': 'title' }, t('uploadPanel.title')),
        React.createElement('span', { 'data-testid': 'status' }, t('uploadStatus.ready'))
      );
    }

    it('renders localized strings inside I18nProvider with initialLang="hi"', () => {
      const html = renderToStaticMarkup(
        React.createElement(I18nProvider, { initialLang: 'hi' }, React.createElement(TestConsumer))
      );
      expect(html).toContain('data-lang="hi"');
      expect(html).toContain('बिल जोड़ें');
      expect(html).toContain('फाइलिंग के लिए तैयार');
    });

    it('renders localized strings inside I18nProvider with initialLang="mr"', () => {
      const html = renderToStaticMarkup(
        React.createElement(I18nProvider, { initialLang: 'mr' }, React.createElement(TestConsumer))
      );
      expect(html).toContain('data-lang="mr"');
      expect(html).toContain('बिल जोडा');
      expect(html).toContain('फायलिंगसाठी तयार');
    });

    it('renders English strings inside I18nProvider by default', () => {
      const html = renderToStaticMarkup(
        React.createElement(I18nProvider, null, React.createElement(TestConsumer))
      );
      expect(html).toContain('data-lang="en"');
      expect(html).toContain('Add bills');
      expect(html).toContain('Ready for filing');
    });

    it('falls back gracefully to English when rendered outside I18nProvider without crashing', () => {
      const html = renderToStaticMarkup(React.createElement(TestConsumer));
      expect(html).toContain('data-lang="en"');
      expect(html).toContain('Add bills');
      expect(html).toContain('Ready for filing');
    });
  });
});
