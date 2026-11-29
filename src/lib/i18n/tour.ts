import type { SupportedLanguage } from './types';

export interface TourUiStrings {
  featureProgress: string; // "Feature {current} of {total}"
  nextFeature: string;
  finishTour: string;
  back: string;
  skipTour: string;
  readInDetail: string;
  takeMeThere: string;
  remindMeLater: string;
  confirmSkipTitle: string;
  confirmSkipBody: string;
  confirmSkipYes: string;
  confirmSkipCancel: string;
  skipReplayHint: string;
  backToTour: string;
  whatItDoes: string;
  whenToUse: string;
  stepByStep: string;
  willNotDo: string;
  relatedFeatures: string;
  openLiveFeature: string;
  sampleDataBadge: string;
  sampleDataHint: string;
  takeTheTour: string;
  resumeTourLabel: string;
  replayTourLabel: string;
  whatsNewBadge: string;
  whatsNewCta: string;
  showMeThisFeature: string;
  firstLoginTitle: string;
  firstLoginSubtitle: string;
  startTourNow: string;
}

export const tourEn: TourUiStrings = {
  featureProgress: 'Feature {current} of {total}',
  nextFeature: 'Next feature',
  finishTour: 'Finish tour',
  back: 'Back',
  skipTour: 'Skip tour',
  readInDetail: 'Read in detail',
  takeMeThere: 'Take me there',
  remindMeLater: 'Remind me later',
  confirmSkipTitle: 'Pause or skip this tour?',
  confirmSkipBody: 'You can replay or resume this walkthrough anytime from Help (?) > Take the tour.',
  confirmSkipYes: 'Yes, skip tour',
  confirmSkipCancel: 'Keep going',
  skipReplayHint: 'Tour paused. Replay anytime from Help (?) > Take the tour.',
  backToTour: 'Back to tour',
  whatItDoes: 'What it does',
  whenToUse: 'When to use it',
  stepByStep: 'Step-by-step',
  willNotDo: 'What it will NOT do',
  relatedFeatures: 'Related features',
  openLiveFeature: 'Open live feature',
  sampleDataBadge: 'Sample data',
  sampleDataHint: 'Previewing synthetic sample data — no database changes are made.',
  takeTheTour: 'Take the tour',
  resumeTourLabel: 'Resume tour',
  replayTourLabel: 'Replay tour',
  whatsNewBadge: "What's new",
  whatsNewCta: "See what's new",
  showMeThisFeature: 'Show me this feature',
  firstLoginTitle: 'Welcome to GST Saathi',
  firstLoginSubtitle: 'Take a quick feature-by-feature walkthrough in plain language?',
  startTourNow: 'Start tour',
};

export const tourHi: TourUiStrings = {
  featureProgress: 'फीचर {current} / {total}',
  nextFeature: 'अगला फीचर',
  finishTour: 'टूर पूरा करें',
  back: 'पीछे',
  skipTour: 'टूर छोड़ें',
  readInDetail: 'विस्तार से पढ़ें',
  takeMeThere: 'वहां ले चलें',
  remindMeLater: 'बाद में याद दिलाएं',
  confirmSkipTitle: 'क्या आप यह टूर छोड़ना चाहते हैं?',
  confirmSkipBody: 'आप कभी भी मदद (?) > टूर लें से इसे फिर से शुरू कर सकते हैं।',
  confirmSkipYes: 'हां, छोड़ें',
  confirmSkipCancel: 'जारी रखें',
  skipReplayHint: 'टूर रोका गया। कभी भी मदद (?) > टूर लें से दोबारा शुरू करें।',
  backToTour: 'टूर पर वापस जाएं',
  whatItDoes: 'यह क्या करता है',
  whenToUse: 'कब उपयोग करें',
  stepByStep: 'कदम-दर-कदम तरीका',
  willNotDo: 'यह क्या नहीं करेगा',
  relatedFeatures: 'संबंधित फीचर्स',
  openLiveFeature: 'लाइव फीचर खोलें',
  sampleDataBadge: 'नमूना डेटा',
  sampleDataHint: 'यह केवल नमूना डेटा है — आपके डेटाबेस में कोई बदलाव नहीं होगा।',
  takeTheTour: 'टूर लें',
  resumeTourLabel: 'टूर जारी रखें',
  replayTourLabel: 'टूर दोबारा देखें',
  whatsNewBadge: 'नया क्या है',
  whatsNewCta: 'नए फीचर्स देखें',
  showMeThisFeature: 'मुझे यह फीचर दिखाएं',
  firstLoginTitle: 'GST Saathi में आपका स्वागत है',
  firstLoginSubtitle: 'क्या आप सरल भाषा में सभी फीचर्स का छोटा टूर देखना चाहेंगे?',
  startTourNow: 'टूर शुरू करें',
};

export const tourMr: TourUiStrings = {
  featureProgress: 'सुविधा {current} / {total}',
  nextFeature: 'पुढील सुविधा',
  finishTour: 'टूर पूर्ण करा',
  back: 'मागे',
  skipTour: 'टूर वगळा',
  readInDetail: 'सविस्तर वाचा',
  takeMeThere: 'तिथे घेऊन जा',
  remindMeLater: 'नंतर आठवण करून द्या',
  confirmSkipTitle: 'तुम्हाला हा टूर थांबवायचा आहे का?',
  confirmSkipBody: 'तुम्ही केव्हाही मदत (?) > टूर घ्या मधून हा टूर पुन्हा सुरू करू शकता.',
  confirmSkipYes: 'होय, वगळा',
  confirmSkipCancel: 'सुरू ठेवा',
  skipReplayHint: 'टूर थांबवला आहे. केव्हाही मदत (?) > टूर घ्या मधून पुन्हा पहा.',
  backToTour: 'टूरवर परत जा',
  whatItDoes: 'हे काय करते',
  whenToUse: 'केव्हा वापरावे',
  stepByStep: 'टप्प्याटप्प्याने माहिती',
  willNotDo: 'हे काय करणार नाही',
  relatedFeatures: 'संबंधित सुविधा',
  openLiveFeature: 'थेट सुविधा उघडा',
  sampleDataBadge: 'नमुना डेटा',
  sampleDataHint: 'हा केवळ नमुना डेटा आहे — डेटाबेसमध्ये कोणताही बदल होणार नाही.',
  takeTheTour: 'टूर घ्या',
  resumeTourLabel: 'टूर पुढे सुरू करा',
  replayTourLabel: 'टूर पुन्हा पहा',
  whatsNewBadge: 'नवीन काय आहे',
  whatsNewCta: 'नवीन सुविधा पहा',
  showMeThisFeature: 'मला ही सुविधा दाखवा',
  firstLoginTitle: 'GST Saathi मध्ये स्वागत आहे',
  firstLoginSubtitle: 'सोप्या भाषेत सर्व सुविधांची झटपट ओळख करून घ्यायची का?',
  startTourNow: 'टूर सुरू करा',
};

export function getTourStrings(lang: SupportedLanguage): TourUiStrings {
  if (lang === 'hi') return tourHi;
  if (lang === 'mr') return tourMr;
  return tourEn;
}

/**
 * Lane H: Strings flagged for native Hindi & Marathi speaker review
 * to verify natural regional phrasing and non-technical tone.
 */
export const TODO_NATIVE_REVIEW_STRINGS: readonly {
  key: string;
  lang: 'hi' | 'mr';
  text: string;
  reason: string;
}[] = [
  {
    key: 'eway-bill-prep.tourSummary',
    lang: 'hi',
    text: 'बिक्री बिलों से पार्ट A भरें, ड्राइवर से पार्ट B लें, बल्क JSON डाउनलोड करें और समाप्ति चेतावनी देखें।',
    reason: 'Confirm natural colloquial phrasing for "Part A / Part B / Bulk JSON" with CA staff.',
  },
  {
    key: 'eway-bill-prep.tourSummary',
    lang: 'mr',
    text: 'विक्री बिलांतून भाग A भरा, गाडीचा भाग B घ्या, बल्क JSON काढा आणि मुदत समाप्तीचे अलर्ट पहा.',
    reason: 'Verify whether "पार्ट A / पार्ट B" or "भाग A / भाग B" is clearer for Marathi SME users.',
  },
  {
    key: 'gstr3b-prefiling.tourSummary',
    lang: 'hi',
    text: 'पोर्टल के ऑटो-भरे GSTR-3B से अपने आंकड़ों की तुलना करें, अंतर सुलझाएं और सही PMT-06 कैश जानें।',
    reason: 'Verify "ऑटो-भरे" vs "पोर्टलवर आपोआप आलेला" phrasing.',
  },
  {
    key: 'gstr3b-prefiling.tourSummary',
    lang: 'mr',
    text: 'पोर्टलवरील ऑटो-भरलेल्या GSTR-3B सोबत हिशोब तपासा, फरक सोडवा आणि अचूक PMT-06 रोख रक्कम पहा.',
    reason: 'Confirm natural Marathi wording for PMT-06 cash deposit guidance.',
  },
  {
    key: 'portal-tax-summary.tourSummary',
    lang: 'mr',
    text: 'या महिन्यात किती कर भरायचा आहे आणि अंतिम तारखेला किती दिवस बाकी आहेत ते एकाच ठिकाणी पहा.',
    reason: 'Confirm plain-language shop-owner Marathi tone.',
  },
];
