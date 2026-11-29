import type { CaseLanguage, CaseTemplateContext } from '../types';
import { renderEnglishTemplate } from './en';
import { renderHindiTemplate } from './hi';
import { renderMarathiTemplate } from './mr';

export * from './en';
export * from './hi';
export * from './mr';

/**
 * Deterministically renders a supplier reminder draft in the specified language.
 */
export function renderCaseReminderDraft(
  language: CaseLanguage,
  context: CaseTemplateContext
): string {
  switch (language) {
    case 'en':
      return renderEnglishTemplate(context);
    case 'hi':
      return renderHindiTemplate(context);
    case 'mr':
      return renderMarathiTemplate(context);
    default:
      throw new Error(`UNSUPPORTED_LANGUAGE: Language '${language}' is not supported.`);
  }
}
