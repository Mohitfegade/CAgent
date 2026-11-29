import type React from 'react';

export const SUPPORTED_LANGUAGES = ['en', 'hi', 'mr'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: SupportedLanguage = 'en';
export const COOKIE_NAME = 'gst_lang';

export interface LanguageNames {
  en: string;
  hi: string;
  mr: string;
}

export interface CommonMessages {
  appName: string;
  home: string;
  bills: string;
  upload: string;
  language: string;
  logout: string;
  back: string;
  cancel: string;
  save: string;
  confirm: string;
  close: string;
  loading: string;
  actions: string;
  refresh: string;
  error: string;
  success: string;
  business: string;
}

export interface NavMessages {
  home: string;
  bills: string;
  upload: string;
  language: string;
  logout: string;
  switchBusiness: string;
  currentBusiness: string;
  help: string;
}

export interface UploadStatusMessages {
  uploaded: string;
  queued: string;
  processing: string;
  ready: string;
  needsReview: string;
  needsClearerPhoto: string;
  underReview: string;
  rejected: string;
  error: string;
  failed: string;
  draft: string;
  done: string;
}

export interface UploadPanelMessages {
  title: string;
  description: string;
  dragDrop: string;
  camera: string;
  selectFiles: string;
  maxSize: string;
  supportedFormats: string;
  uploading: string;
  uploadSuccess: string;
  uploadFailed: string;
  dropToUpload: string;
  savingFor: string;
}

export interface VoiceNoteMessages {
  prompt: string;
  subtitle: string;
  recordAudio: string;
  stopRecording: string;
  listenPreview: string;
  uploadAudio: string;
  recordingFailed: string;
  notVerifiedNote: string;
  recording: string;
  deleteNote: string;
  reRecord: string;
  play: string;
  pause: string;
  recordingTime: string;
  attachToBill: string;
  noteAttached: string;
}

export interface DocumentStatusTagMessages {
  unclearScan: string;
  missingGstin: string;
  fadedText: string;
  needsResubmission: string;
  missingInvoiceNo: string;
  missingDate: string;
  taxMismatch: string;
  duplicate: string;
  readyForFiling: string;
  actionNeeded: string;
  verified: string;
}

export interface ResendPromptMessages {
  caRequested: string;
  reasonFromAccountant: string;
  defaultReason: string;
  resendButton: string;
  replacementSent: string;
  originalFile: string;
  messageToAccountant: string;
  enterMessagePlaceholder: string;
  sending: string;
  resendSuccess: string;
  resendFailed: string;
}

export interface BillsPageMessages {
  title: string;
  subtitle: string;
  switchBusiness: string;
  switchBusinessDesc: string;
  whichMonth: string;
  monthDesc: string;
  changeMonth: string;
  allMonths: string;
  currentMonth: string;
  currentMonthBadge: string;
  recentMonths: string;
  quickSwitch: string;
  recentBills: string;
  showingBillsFor: string;
  showingAllBills: string;
  totalCount: string;
  refreshList: string;
  emptyTitle: string;
  emptyDesc: string;
  emptyAction: string;
  viewBill: string;
  sentOn: string;
  previousPage: string;
  nextPage: string;
  pageOf: string;
  firstPage: string;
  lastPage: string;
  underReviewNotice: string;
  readyForFilingNotice: string;
  rejectedNotice: string;
}

export interface StatutoryMessages {
  imsAcceptance: string;
  interestSection50: string;
  section16_2: string;
  section16_4: string;
  rule36_4: string;
  rule37A: string;
}

export interface TranslationDictionary {
  common: CommonMessages;
  nav: NavMessages;
  uploadStatus: UploadStatusMessages;
  uploadPanel: UploadPanelMessages;
  voiceNote: VoiceNoteMessages;
  documentStatusTags: DocumentStatusTagMessages;
  resendPrompt: ResendPromptMessages;
  billsPage: BillsPageMessages;
  statutory: StatutoryMessages;
  languages: LanguageNames;
}

type NestedKeyOf<T> = T extends object
  ? {
      [K in keyof T & (string | number)]: T[K] extends object
        ? `${K}.${NestedKeyOf<T[K]>}`
        : `${K}`;
    }[keyof T & (string | number)]
  : never;

export type TranslationKey = NestedKeyOf<TranslationDictionary> | (string & {});

export interface LanguageResolutionOptions {
  cookieLang?: string | null;
  clientLang?: string | null;
  client?: { preferred_language?: string | null; language?: string | null } | null;
}

export type TranslationParams = Record<string, string | number>;

export type TranslationFn = (key: TranslationKey, params?: TranslationParams) => string;

export interface I18nContextValue {
  lang: SupportedLanguage;
  language: SupportedLanguage;
  setLang: (lang: SupportedLanguage) => void;
  setLanguage: (lang: SupportedLanguage) => void;
  t: TranslationFn;
  dict: TranslationDictionary;
  messages: TranslationDictionary;
  supportedLanguages: readonly SupportedLanguage[];
}

export interface I18nProviderProps {
  children?: React.ReactNode;
  initialLang?: SupportedLanguage | string | null;
  clientLang?: SupportedLanguage | string | null;
}
