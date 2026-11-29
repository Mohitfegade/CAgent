import type { LocalizedText } from './registry';

export interface OnboardingProgressSignals {
  clientsCount: number;
  invitedOwnersCount: number;
  billsUploadedCount: number;
  billsReviewedCount: number;
  gstr2bImportedCount: number;
  reconRunsCount: number;
  exportsOr3bCount: number;
  supplierCasesCount: number;
  activeClientId?: string | null;
}

export interface ChecklistStepItem {
  id: string;
  order: number;
  title: LocalizedText;
  description: LocalizedText;
  completed: boolean;
  href: string;
}

export interface OnboardingChecklistState {
  steps: ChecklistStepItem[];
  completedCount: number;
  totalCount: number;
  percentComplete: number;
}

/**
 * Derives guided onboarding checklist progress strictly from real firm/client data
 * (never manual checkboxes).
 */
export function buildOnboardingChecklist(
  signals: OnboardingProgressSignals
): OnboardingChecklistState {
  const clientPath = signals.activeClientId
    ? `/app/clients/${encodeURIComponent(signals.activeClientId)}`
    : '/app/clients';

  const steps: ChecklistStepItem[] = [
    {
      id: 'add-client',
      order: 1,
      title: {
        en: 'Add your first client GSTIN',
        hi: 'पहला क्लाइंट GSTIN जोड़ें',
        mr: 'पहिला क्लायंट GSTIN जोडा',
      },
      description: {
        en: 'Create a client business profile with scheme & state code.',
        hi: 'योजना और राज्य कोड के साथ क्लाइंट प्रोफ़ाइल बनाएं।',
        mr: 'योजना आणि राज्य कोडसह क्लायंट प्रोफाइल तयार करा.',
      },
      completed: signals.clientsCount > 0,
      href: '/app/clients/new',
    },
    {
      id: 'invite-owner',
      order: 2,
      title: {
        en: 'Invite shop owner to portal',
        hi: 'दुकान मालिक को पोर्टल पर आमंत्रित करें',
        mr: 'दुकानदाराला पोर्टलवर निमंत्रित करा',
      },
      description: {
        en: 'Let the owner upload bill photos & fill E-Way vehicle numbers.',
        hi: 'मालिक सीधे बिल फ़ोटो और गाड़ी नंबर भेज सकेंगे।',
        mr: 'दुकानदार थेट बिलाचे फोटो आणि गाडी क्रमांक पाठवू शकतील.',
      },
      completed: signals.invitedOwnersCount > 0,
      href: clientPath,
    },
    {
      id: 'first-bill-upload',
      order: 3,
      title: {
        en: 'Upload first purchase bill',
        hi: 'पहला खरीद बिल अपलोड करें',
        mr: 'पहिले खरेदी बिल अपलोड करा',
      },
      description: {
        en: 'Upload a PDF or photo invoice to run OCR extraction.',
        hi: 'OCR निकालने के लिए PDF या फ़ोटो बिल अपलोड करें।',
        mr: 'OCR साठी PDF किंवा फोटो बिल अपलोड करा.',
      },
      completed: signals.billsUploadedCount > 0,
      href: signals.activeClientId ? `${clientPath}/bills/new` : '/app/clients',
    },
    {
      id: 'review-ocr',
      order: 4,
      title: {
        en: 'Review & approve OCR bill',
        hi: 'OCR बिल की समीक्षा व स्वीकृति करें',
        mr: 'OCR बिल तपासून मंजूर करा',
      },
      description: {
        en: 'Verify extracted GSTIN, tax heads, and deterministic flags.',
        hi: 'निकाले गए GSTIN, टैक्स और जांच झंडे सत्यापित करें।',
        mr: 'काढलेला GSTIN, कर रक्कम आणि त्रुटी तपासा.',
      },
      completed: signals.billsReviewedCount > 0,
      href: signals.activeClientId ? `${clientPath}/bills` : '/app/clients',
    },
    {
      id: 'import-gstr2b',
      order: 5,
      title: {
        en: 'Import GSTR-2B statement',
        hi: 'GSTR-2B स्टेटमेंट इम्पोर्ट करें',
        mr: 'GSTR-2B स्टेटमेंट इम्पोर्ट करा',
      },
      description: {
        en: 'Upload the portal GSTR-2B JSON/CSV generated on the 14th.',
        hi: '14 तारीख को पोर्टल से प्राप्त GSTR-2B JSON/CSV अपलोड करें।',
        mr: '१४ तारखेला पोर्टलवरून मिळालेले GSTR-2B JSON/CSV अपलोड करा.',
      },
      completed: signals.gstr2bImportedCount > 0,
      href: signals.activeClientId ? `${clientPath}/gstr2b` : '/app/clients',
    },
    {
      id: 'run-reconciliation',
      order: 6,
      title: {
        en: 'Run 4-pass ITC reconciliation',
        hi: '4-पास ITC मिलान चलाएं',
        mr: '४-पास ITC जुळवणी चालवा',
      },
      description: {
        en: 'Match purchase books vs GSTR-2B and set IMS actions.',
        hi: 'खरीद और GSTR-2B का मिलान कर IMS एक्शन सेट करें।',
        mr: 'खरेदी आणि GSTR-2B ची जुळवणी करून IMS कृती निवडा.',
      },
      completed: signals.reconRunsCount > 0,
      href: signals.activeClientId ? `${clientPath}/reconciliation` : '/app/clients',
    },
    {
      id: 'export-ims-or-3b',
      order: 7,
      title: {
        en: 'Export IMS sheet or check GSTR-3B',
        hi: 'IMS शीट या GSTR-3B प्री-फाइल जांचें',
        mr: 'IMS शीट किंवा GSTR-3B तपासा',
      },
      description: {
        en: 'Review PMT-06 cash payable and export workings for manual filing.',
        hi: 'PMT-06 नकद देयता जांचें और फाइलिंग कार्यपत्रक निर्यात करें।',
        mr: 'PMT-06 रोख रक्कम तपासा आणि फाइलिंग वर्कशीट काढा.',
      },
      completed: signals.exportsOr3bCount > 0,
      href: signals.activeClientId ? `${clientPath}/gstr3b` : '/app/clients',
    },
    {
      id: 'first-supplier-case',
      order: 8,
      title: {
        en: 'Open first supplier follow-up case',
        hi: 'पहला सप्लायर फॉलो-अप केस खोलें',
        mr: 'पहिले पुरवठादार प्रकरण उघडा',
      },
      description: {
        en: 'Send a grounded WhatsApp reminder for missing or mismatched invoices.',
        hi: 'गायब या अंतर वाले बिलों के लिए प्रमाणित WhatsApp संदेश भेजें।',
        mr: 'न सापडलेल्या किंवा तफावतीच्या बिलांसाठी WhatsApp संदेश पाठवा.',
      },
      completed: signals.supplierCasesCount > 0,
      href: '/app/cases',
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const totalCount = steps.length;
  const percentComplete = Math.round((completedCount / totalCount) * 100);

  return {
    steps,
    completedCount,
    totalCount,
    percentComplete,
  };
}
