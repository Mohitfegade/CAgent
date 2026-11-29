import type { SupportedLanguage } from './types';

export interface NavDiscoverabilityStrings {
  searchButton: string;
  searchPlaceholder: string;
  searchEmpty: string;
  searchGroups: {
    features: string;
    clients: string;
    bills: string;
    cases: string;
  };
  helpButton: string;
  helpTitle: string;
  whatItDoesLabel: string;
  whenToUseLabel: string;
  prerequisitesLabel: string;
  replayTour: string;
  showChecklist: string;
  closeLabel: string;
  doThisNextTitle: string;
  doThisNextSubtitle: string;
  doThisNextEmpty: string;
  ownerNextTitle: string;
  checklistTitle: string;
  checklistSubtitle: string;
  checklistDismiss: string;
  checklistCompleted: string;
  menuButton: string;
  allFeaturesTitle: string;
  allFeaturesSubtitle: string;
  openFeature: string;
  howItWorks: string;
  selectClientHint: string;
  tourStepOf: string;
  tourSkip: string;
  tourBack: string;
  tourNext: string;
  tourFinish: string;
  portalTabs: {
    upload: string;
    uploadHint: string;
    myBills: string;
    myBillsHint: string;
    toPay: string;
    toPayHint: string;
    transport: string;
    transportHint: string;
  };
}

export const navEn: NavDiscoverabilityStrings = {
  searchButton: 'Search',
  searchPlaceholder: 'Search features, clients, bill numbers, or cases...',
  searchEmpty: 'No matching features, clients, bills, or cases found.',
  searchGroups: {
    features: 'Features & Workflows',
    clients: 'Clients',
    bills: 'Bills',
    cases: 'Supplier Cases',
  },
  helpButton: 'Help',
  helpTitle: 'About This Screen',
  whatItDoesLabel: 'What it does',
  whenToUseLabel: 'When to use it',
  prerequisitesLabel: 'Do this first',
  replayTour: 'Replay Quick Tour',
  showChecklist: 'Show Setup Checklist',
  closeLabel: 'Close',
  doThisNextTitle: 'Do This Next',
  doThisNextSubtitle: 'Ranked by statutory deadlines (11th, 14th, 20th, E-Way expiry) and ITC risk.',
  doThisNextEmpty: 'All urgent items are clear across your portfolio.',
  ownerNextTitle: 'Your Next Step Today',
  checklistTitle: 'Monthly GST Setup Checklist',
  checklistSubtitle: 'Progress updates automatically as you complete real client work.',
  checklistDismiss: 'Hide',
  checklistCompleted: 'completed',
  menuButton: 'Menu',
  allFeaturesTitle: 'All Features & Workflow Map',
  allFeaturesSubtitle: 'Every GST Saathi screen organized by the monthly accounting workflow.',
  openFeature: 'Open',
  howItWorks: 'How it works',
  selectClientHint: 'Opens your Clients list if no client is selected yet.',
  tourStepOf: 'Step {step} of {total}',
  tourSkip: 'Skip tour',
  tourBack: 'Back',
  tourNext: 'Next',
  tourFinish: 'Got it',
  portalTabs: {
    upload: 'Upload',
    uploadHint: 'Send a new bill photo',
    myBills: 'My Bills',
    myBillsHint: 'Check bill status',
    toPay: 'To Pay',
    toPayHint: 'See tax to pay',
    transport: 'Transport',
    transportHint: 'Add vehicle & km',
  },
};

export const navHi: NavDiscoverabilityStrings = {
  searchButton: 'खोजें',
  searchPlaceholder: 'फीचर, क्लाइंट, बिल नंबर या केस खोजें...',
  searchEmpty: 'कोई मेल खाने वाला फीचर, क्लाइंट, बिल या केस नहीं मिला।',
  searchGroups: {
    features: 'फीचर्स और कार्यप्रवाह',
    clients: 'क्लाइंट्स',
    bills: 'बिल',
    cases: 'सप्लायर केस',
  },
  helpButton: 'मदद',
  helpTitle: 'इस स्क्रीन के बारे में',
  whatItDoesLabel: 'यह क्या करता है',
  whenToUseLabel: 'कब उपयोग करें',
  prerequisitesLabel: 'पहले यह करें',
  replayTour: 'गाइडेड टूर फिर देखें',
  showChecklist: 'सेटअप चेकलिस्ट दिखाएं',
  closeLabel: 'बंद करें',
  doThisNextTitle: 'आगे यह करें',
  doThisNextSubtitle: 'अंतिम तिथियों (11, 14, 20, ई-वे समाप्ति) और ITC जोखिम के अनुसार क्रमबद्ध।',
  doThisNextEmpty: 'आपके सभी क्लाइंट्स में कोई तत्काल कार्य लंबित नहीं है।',
  ownerNextTitle: 'आज आपका अगला कदम',
  checklistTitle: 'मासिक GST सेटअप चेकलिस्ट',
  checklistSubtitle: 'असली काम पूरा होते ही प्रगति अपने-आप अपडेट होती है।',
  checklistDismiss: 'छुपाएं',
  checklistCompleted: 'पूर्ण',
  menuButton: 'मेनू',
  allFeaturesTitle: 'सभी फीचर्स और कार्य मानचित्र',
  allFeaturesSubtitle: 'मासिक लेखा कार्यप्रवाह के अनुसार व्यवस्थित हर स्क्रीन।',
  openFeature: 'खोलें',
  howItWorks: 'यह कैसे काम करता है',
  selectClientHint: 'यदि कोई क्लाइंट चयनित नहीं है तो क्लाइंट सूची खुलेगी।',
  tourStepOf: 'चरण {step} / {total}',
  tourSkip: 'टूर छोड़ें',
  tourBack: 'पीछे',
  tourNext: 'आगे',
  tourFinish: 'समझ गया',
  portalTabs: {
    upload: 'अपलोड',
    uploadHint: 'नया बिल फ़ोटो भेजें',
    myBills: 'मेरे बिल',
    myBillsHint: 'बिल स्थिति देखें',
    toPay: 'टैक्स भरें',
    toPayHint: 'कितना टैक्स भरना है',
    transport: 'गाड़ी',
    transportHint: 'गाड़ी नंबर व दूरी',
  },
};

export const navMr: NavDiscoverabilityStrings = {
  searchButton: 'शोधा',
  searchPlaceholder: 'सुविधा, क्लायंट, बिल क्रमांक किंवा प्रकरण शोधा...',
  searchEmpty: 'कोणतीही जुळणारी सुविधा, क्लायंट, बिल किंवा प्रकरण सापडले नाही.',
  searchGroups: {
    features: 'सुविधा व कार्यपद्धती',
    clients: 'क्लायंट्स',
    bills: 'बिले',
    cases: 'पुरवठादार प्रकरणे',
  },
  helpButton: 'मदत',
  helpTitle: 'या स्क्रीनबद्दल माहिती',
  whatItDoesLabel: 'हे काय करते',
  whenToUseLabel: 'केव्हा वापरावे',
  prerequisitesLabel: 'प्रथम हे करा',
  replayTour: 'मार्गदर्शक टूर पुन्हा पहा',
  showChecklist: 'सेटअप चेकलिस्ट दाखवा',
  closeLabel: 'बंद करा',
  doThisNextTitle: 'पुढे हे करा',
  doThisNextSubtitle: 'अंतिम तारखा (११, १४, २०, ई-वे मुदत) आणि ITC धोक्यानुसार क्रमवारी.',
  doThisNextEmpty: 'तुमच्या सर्व क्लायंट्समध्ये कोणतेही तातडीचे काम बाकी नाही.',
  ownerNextTitle: 'आजचे तुमचे पुढचे पाऊल',
  checklistTitle: 'मासिक GST सेटअप चेकलिस्ट',
  checklistSubtitle: 'प्रत्यक्ष काम पूर्ण होताच प्रगती आपोआप अपडेट होते.',
  checklistDismiss: 'लपवा',
  checklistCompleted: 'पूर्ण',
  menuButton: 'मेनू',
  allFeaturesTitle: 'सर्व सुविधा व कार्य नकाशा',
  allFeaturesSubtitle: 'मासिक कामकाजानुसार मांडलेली प्रत्येक स्क्रीन.',
  openFeature: 'उघडा',
  howItWorks: 'हे कसे काम करते',
  selectClientHint: 'क्लायंट निवडलेला नसल्यास क्लायंट यादी उघडेल.',
  tourStepOf: 'पायरी {step} / {total}',
  tourSkip: 'टूर वगळा',
  tourBack: 'मागे',
  tourNext: 'पुढे',
  tourFinish: 'समजले',
  portalTabs: {
    upload: 'अपलोड',
    uploadHint: 'नवीन बिलाचा फोटो पाठवा',
    myBills: 'माझी बिले',
    myBillsHint: 'बिलाची स्थिती पहा',
    toPay: 'कर भरा',
    toPayHint: 'किती कर भरायचा',
    transport: 'वाहतूक',
    transportHint: 'गाडी क्रमांक व अंतर',
  },
};

export function getNavStrings(lang: SupportedLanguage): NavDiscoverabilityStrings {
  if (lang === 'hi') return navHi;
  if (lang === 'mr') return navMr;
  return navEn;
}
