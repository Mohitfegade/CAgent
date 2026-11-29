import { z } from 'zod';

// =============================================================================
// 1. Central Feature Registry Schemas (Extended for Interactive App Tour)
// =============================================================================

export const REGISTRY_VERSION = '2026.11.29.2';

export const FeatureRoleSchema = z.enum(['admin', 'staff', 'intake', 'owner']);
export type FeatureRole = z.infer<typeof FeatureRoleSchema>;

export const FeatureWorkflowGroupSchema = z.enum([
  'overview',
  'collect',
  'review',
  'reconcile',
  'prepare',
  'pay_file',
  'follow_up',
  'admin',
  'portal',
  'system',
]);
export type FeatureWorkflowGroup = z.infer<typeof FeatureWorkflowGroupSchema>;

export const FeatureStatusSchema = z.enum(['live', 'beta', 'hidden']);
export type FeatureStatus = z.infer<typeof FeatureStatusSchema>;

export const FeatureIconKeySchema = z.enum([
  'home',
  'users',
  'upload',
  'inbox',
  'file-check',
  'git-compare',
  'truck',
  'calculator',
  'receipt',
  'calendar',
  'message-square',
  'shield',
  'sparkles',
  'compass',
  'clock',
  'book-open',
]);
export type FeatureIconKey = z.infer<typeof FeatureIconKeySchema>;

export const LocalizedTextSchema = z.object({
  en: z.string().min(1),
  hi: z.string().min(1),
  mr: z.string().min(1),
});
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const LocalizedStepsSchema = z.object({
  en: z.array(z.string().min(1)).min(1),
  hi: z.array(z.string().min(1)).min(1),
  mr: z.array(z.string().min(1)).min(1),
});
export type LocalizedSteps = z.infer<typeof LocalizedStepsSchema>;

export const FeatureTourDetailSchema = z.object({
  stepByStep: LocalizedStepsSchema,
  willNotDo: LocalizedTextSchema,
  relatedFeatureIds: z.array(z.string().min(1)).default([]),
  samplePreviewTitle: LocalizedTextSchema.optional(),
  samplePreviewMetrics: z.array(z.string()).optional(),
});
export type FeatureTourDetail = z.infer<typeof FeatureTourDetailSchema>;

export const FeaturePrerequisiteSchema = z.object({
  id: z.string().min(1),
  checkKey: z.enum([
    'has_client',
    'has_bills',
    'has_reviewed_bills',
    'has_gstr2b',
    'has_reconciled',
    'has_sales',
  ]),
  label: LocalizedTextSchema,
  targetRoute: z.string().min(1),
});
export type FeaturePrerequisite = z.infer<typeof FeaturePrerequisiteSchema>;

export const FeatureRegistryEntrySchema = z.object({
  id: z.string().min(1),
  labels: LocalizedTextSchema,
  whatItDoes: LocalizedTextSchema,
  whenToUse: LocalizedTextSchema,
  /** Primary route or template (uses `[id]` for client-scoped pages) */
  route: z.string().min(1),
  /** All Next.js App Router page patterns covered by this registry entry */
  routes: z.array(z.string().min(1)).min(1),
  rolesAllowed: z.array(FeatureRoleSchema).min(1),
  workflowGroup: FeatureWorkflowGroupSchema,
  icon: FeatureIconKeySchema,
  status: FeatureStatusSchema,
  prerequisites: z.array(FeaturePrerequisiteSchema).default([]),
  searchKeywords: z.array(z.string().min(1)).min(1),
  requiresClientContext: z.boolean().default(false),
  minClicksFromHome: z.number().int().min(0).max(5),
  /** Interactive App Tour fields (Stage 0) */
  tourOrder: z.number().int().nonnegative(),
  anchorId: z.string().min(1),
  previewRoute: z.string().min(1).optional(),
  addedInVersion: z.string().min(1).default('2026.11.29.1'),
  tourSummary: LocalizedTextSchema,
  detail: FeatureTourDetailSchema,
});
export type FeatureRegistryEntry = z.infer<typeof FeatureRegistryEntrySchema>;

// =============================================================================
// 2. Workflow Stage Metadata (en / hi / mr)
// =============================================================================

export const ACCOUNTANT_WORKFLOW_ORDER: readonly FeatureWorkflowGroup[] = [
  'overview',
  'collect',
  'review',
  'reconcile',
  'prepare',
  'pay_file',
  'follow_up',
  'admin',
] as const;

export const WORKFLOW_GROUP_LABELS: Record<FeatureWorkflowGroup, LocalizedText> = {
  overview: { en: 'Overview', hi: 'सारांश', mr: 'आढावा' },
  collect: { en: 'Collect', hi: 'दस्तावेज़ संग्रह', mr: 'कागदपत्रे गोळा करा' },
  review: { en: 'Review', hi: 'बिल जांच', mr: 'बिल तपासणी' },
  reconcile: { en: 'Reconcile', hi: 'मिलान (2B/IMS)', mr: 'जुळवणी (2B/IMS)' },
  prepare: { en: 'Prepare', hi: 'रिटर्न व ई-वे तैयारी', mr: 'ई-वे व रिटर्न तयारी' },
  pay_file: { en: 'Pay & File', hi: 'भुगतान व फाइलिंग', mr: 'कर भरणा व फाइलिंग' },
  follow_up: { en: 'Follow-up', hi: 'सप्लायर फॉलो-अप', mr: 'पुरवठादार पाठपुरावा' },
  admin: { en: 'Admin & Tools', hi: 'प्रशासन व टूल्स', mr: 'प्रशासन व साधने' },
  portal: { en: 'Business Portal', hi: 'व्यापारी पोर्टल', mr: 'व्यापारी पोर्टल' },
  system: { en: 'System & Auth', hi: 'सिस्टम', mr: 'प्रणाली' },
};

// =============================================================================
// 3. Central Feature Registry (Single Source of Truth)
// =============================================================================

export const FEATURE_REGISTRY: readonly FeatureRegistryEntry[] = [
  // --- COLLECT (Tour stops 1–3) ---
  {
    id: 'intake-queue',
    labels: { en: 'Intake Queue', hi: 'इनटेक कतार', mr: 'इनटेक रांग' },
    whatItDoes: {
      en: 'Triage incoming bill photos and voice notes for legibility before OCR.',
      hi: 'OCR से पहले अपलोड किए गए बिल फ़ोटो और वॉइस नोट्स की गुणवत्ता जांचें।',
      mr: 'OCR पूर्वी अपलोड केलेले बिल फोटो आणि व्हॉइस नोट्स तपासा.',
    },
    whenToUse: {
      en: 'Use when shop owners or intake staff upload raw photos from mobile or cafe.',
      hi: 'जब दुकानदार मोबाइल से बिल फ़ोटो भेजें तब पहले यहां जांचें।',
      mr: 'दुकानदारांनी मोबाईलवरून बिल फोटो पाठवल्यावर येथे तपासा.',
    },
    route: '/app/intake',
    routes: ['/app/intake'],
    rolesAllowed: ['admin', 'staff', 'intake'],
    workflowGroup: 'collect',
    icon: 'inbox',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['intake', 'photos', 'voice note', 'triage', 'इनटेक', 'फोटो'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 1,
    anchorId: 'tour-nav-intake-queue',
    previewRoute: '/app/intake?preview=sample',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Check blurry photos or listen to voice notes sent by shop owners before bills enter the tax queue.',
      hi: 'बिल टैक्स कतार में जाने से पहले दुकानदार की भेजी फ़ोटो और वॉइस नोट की साफ-सफाई यहीं जांचें।',
      mr: 'बिल कर तपासणीत जाण्यापूर्वी दुकानदाराने पाठवलेले फोटो आणि व्हॉइस नोट येथे तपासा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Open the Intake Queue to view newly arrived mobile camera or cafe scans.',
          'Play any attached voice note from the shop owner for context.',
          'Mark clear photos as Looks Complete, or request a clean photo resend.',
        ],
        hi: [
          'मोबाइल या कैफे से आए नए बिल फ़ोटो देखने के लिए इनटेक कतार खोलें।',
          'संदर्भ समझने के लिए दुकानदार का वॉइस नोट सुनें।',
          'साफ़ फ़ोटो को पूर्ण चिह्नित करें या दोबारा भेजने को कहें।',
        ],
        mr: [
          'मोबाईलवरून आलेले नवीन बिल फोटो पाहण्यासाठी इनटेक रांग उघडा.',
          'माहितीसाठी दुकानदाराची व्हॉइस नोट ऐका.',
          'स्पष्ट फोटो पूर्ण म्हणून नोंदवा किंवा पुन्हा पाठवण्यास सांगा.',
        ],
      },
      willNotDo: {
        en: 'Never edits invoice tax figures, never runs OCR math, and never submits anything to GSTN.',
        hi: 'यह टैक्स की रकम नहीं बदलता और न ही GST पोर्टल पर कुछ भेजता है।',
        mr: 'हे बिलातील कर रक्कम बदलत नाही किंवा GST पोर्टलवर काहीही पाठवत नाही.',
      },
      relatedFeatureIds: ['purchase-bills-upload', 'bill-review'],
      samplePreviewTitle: {
        en: 'Sample Intake Item — Blurry Photo + Marathi Voice Note',
        hi: 'नमूना इनटेक आइटम — धुंधली फ़ोटो + वॉइस नोट',
        mr: 'नमुना इनटेक — अस्पष्ट फोटो + मराठी व्हॉइस नोट',
      },
      samplePreviewMetrics: ['Source: Mobile Camera', 'Voice note: 0:14s', 'Status: Needs Legibility Check'],
    },
  },
  {
    id: 'purchase-bills-upload',
    labels: { en: 'Upload & Purchase Bills', hi: 'खरीद बिल अपलोड', mr: 'खरेदी बिल अपलोड' },
    whatItDoes: {
      en: 'Upload purchase invoices (PDF/image) and monitor OCR extraction status.',
      hi: 'खरीद बिल (PDF/फ़ोटो) अपलोड करें और OCR प्रगति देखें।',
      mr: 'खरेदी बिले (PDF/फोटो) अपलोड करा आणि OCR स्थिती पहा.',
    },
    whenToUse: {
      en: 'Use whenever you receive purchase bills to process for a client.',
      hi: 'क्लाइंट के नए खरीद बिल अपलोड करने के लिए उपयोग करें।',
      mr: 'क्लायंटची नवीन खरेदी बिले अपलोड करण्यासाठी वापरा.',
    },
    route: '/app/clients/[id]/bills/new',
    routes: ['/app/clients/[id]/bills', '/app/clients/[id]/bills/new'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'collect',
    icon: 'upload',
    status: 'live',
    prerequisites: [
      {
        id: 'req-client-bills',
        checkKey: 'has_client',
        label: {
          en: 'Add or select a client business first.',
          hi: 'पहले एक क्लाइंट जोड़ें या चुनें।',
          mr: 'प्रथम क्लायंट जोडा किंवा निवडा.',
        },
        targetRoute: '/app/clients/new',
      },
    ],
    searchKeywords: ['upload', 'bills', 'purchase', 'ocr', 'invoice', 'खरीद', 'बिल', 'अपलोड'],
    requiresClientContext: true,
    minClicksFromHome: 2,
    tourOrder: 2,
    anchorId: 'tour-nav-purchase-bills-upload',
    previewRoute: '/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bills?preview=sample',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Drop supplier PDFs or photos here so GST Saathi extracts invoice numbers, GSTINs, and tax lines.',
      hi: 'यहां सप्लायर बिल की PDF या फ़ोटो डालें ताकि बिल नंबर, GSTIN और टैक्स लाइनें अपने-आप निकल आएं।',
      mr: 'येथे पुरवठादाराचे PDF किंवा फोटो टाका म्हणजे बिल क्रमांक, GSTIN आणि कर तपशील आपोआप वाचला जाईल.',
    },
    detail: {
      stepByStep: {
        en: [
          'Pick a client and open Upload & Purchase Bills.',
          'Select PDF, JPG, or PNG invoices from your folder.',
          'Watch extraction move from Queued to Needs Review.',
        ],
        hi: [
          'क्लाइंट चुनें और खरीद बिल अपलोड खोलें।',
          'अपने फ़ोल्डर से PDF, JPG या PNG बिल चुनें।',
          'OCR स्थिति को कतार से समीक्षा में बदलते देखें।',
        ],
        mr: [
          'क्लायंट निवडा आणि खरेदी बिल अपलोड उघडा.',
          'तुमच्या फोल्डरमधून PDF, JPG किंवा PNG बिले निवडा.',
          'OCR स्थिती रांगेतून तपासणीकडे जाताना पहा.',
        ],
      },
      willNotDo: {
        en: 'Never auto-approves extracted bills or posts entries to the GST portal.',
        hi: 'बिना आपकी मंजूरी के किसी बिल को फाइनल नहीं करता।',
        mr: 'तुमच्या मंजुरीशिवाय कोणतेही बिल अंतिम करत नाही.',
      },
      relatedFeatureIds: ['bill-review', 'intake-queue'],
      samplePreviewTitle: {
        en: 'Sample Purchase Register — 3 Uploaded Invoices',
        hi: 'नमूना खरीद रजिस्टर — 3 अपलोड किए गए बिल',
        mr: 'नमुना खरेदी नोंदणी — ३ अपलोड बिले',
      },
      samplePreviewMetrics: ['INV/2026/0045 · Needs Review', 'GST-8821 · Extracted', '2B-CHK-102 · Approved'],
    },
  },
  {
    id: 'outward-sales',
    labels: { en: 'Outward Sales & GSTR-1', hi: 'बिक्री रजिस्टर (GSTR-1)', mr: 'विक्री नोंदणी (GSTR-1)' },
    whatItDoes: {
      en: 'Import outward sales CSVs and prepare Draft GSTR-1 invoice summaries.',
      hi: 'बिक्री CSV इम्पोर्ट करें और ड्राफ्ट GSTR-1 सारांश तैयार करें।',
      mr: 'विक्री CSV इम्पोर्ट करा आणि ड्राफ्ट GSTR-1 तयार करा.',
    },
    whenToUse: {
      en: 'Use before GSTR-1 (11th), E-Way Bill prep, or GSTR-3B outward liability check.',
      hi: 'GSTR-1 (11 तारीख), ई-वे बिल, या GSTR-3B जांच से पहले उपयोग करें।',
      mr: 'GSTR-1 (११ तारीख), ई-वे बिल किंवा GSTR-3B तपासणीपूर्वी वापरा.',
    },
    route: '/app/clients/[id]/sales',
    routes: ['/app/clients/[id]/sales'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'collect',
    icon: 'receipt',
    status: 'live',
    prerequisites: [
      {
        id: 'req-client-sales',
        checkKey: 'has_client',
        label: {
          en: 'Add or select a client business first.',
          hi: 'पहले एक क्लाइंट जोड़ें या चुनें।',
          mr: 'प्रथम क्लायंट जोडा किंवा निवडा.',
        },
        targetRoute: '/app/clients/new',
      },
    ],
    searchKeywords: ['sales', 'outward', 'gstr1', 'gstr-1', 'csv', 'बिक्री', 'विक्री'],
    requiresClientContext: true,
    minClicksFromHome: 2,
    tourOrder: 3,
    anchorId: 'tour-nav-outward-sales',
    previewRoute: '/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/sales?preview=sample',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Import your client’s outward sales CSV to power Draft GSTR-1, E-Way Bill auto-fill, and GSTR-3B checks.',
      hi: 'ड्राफ्ट GSTR-1, ई-वे बिल और GSTR-3B जांच के लिए क्लाइंट की बिक्री CSV यहां इम्पोर्ट करें।',
      mr: 'ड्राफ्ट GSTR-1, ई-वे बिल आणि GSTR-3B तपासणीसाठी ग्राहकाची विक्री CSV येथे इम्पोर्ट करा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Upload your billing CSV or Excel export.',
          'Map invoice number, date, buyer GSTIN, and tax columns.',
          'Export Draft GSTR-1 JSON for offline tool verification.',
        ],
        hi: [
          'बिलिंग CSV या एक्सेल फ़ाइल अपलोड करें।',
          'बिल नंबर, तारीख, खरीदार GSTIN और टैक्स कॉलम मिलाएं।',
          'ऑफलाइन टूल जांच के लिए ड्राफ्ट GSTR-1 JSON निर्यात करें।',
        ],
        mr: [
          'बिलिंग CSV किंवा एक्सेल फाइल अपलोड करा.',
          'बिल क्रमांक, तारीख, खरेदीदार GSTIN आणि कर रकाने जुळवा.',
          'ऑफलाइन टूल तपासणीसाठी ड्राफ्ट GSTR-1 JSON काढा.',
        ],
      },
      willNotDo: {
        en: 'Never uploads GSTR-1 directly to GSTN; test the exported JSON in the official offline tool first (check with your CA for period cutoffs).',
        hi: 'सीधे GSTN पर GSTR-1 अपलोड नहीं करता; JSON को पहले आधिकारिक ऑफलाइन टूल में जांचें।',
        mr: 'थेट GSTN वर GSTR-1 अपलोड करत नाही; आधी अधिकृत ऑफलाइन टूलमध्ये तपासा.',
      },
      relatedFeatureIds: ['eway-bill-prep', 'gstr3b-prefiling'],
      samplePreviewTitle: {
        en: 'Sample Outward Sales — 4 Invoices (B2B + B2C)',
        hi: 'नमूना बिक्री रजिस्टर — 4 बिल (B2B + B2C)',
        mr: 'नमुना विक्री नोंदणी — ४ बिले (B2B + B2C)',
      },
      samplePreviewMetrics: ['Taxable: ₹2,40,000', 'B2B: 3 invoices', 'Credit Notes: 1'],
    },
  },

  // --- REVIEW (Tour stop 4) ---
  {
    id: 'bill-review',
    labels: { en: 'Bill OCR Review', hi: 'बिल OCR समीक्षा', mr: 'बिल OCR तपासणी' },
    whatItDoes: {
      en: 'Side-by-side bill viewer to verify extracted GSTINs, line items, and tax flags.',
      hi: 'असली बिल के साथ OCR डेटा, GSTIN और टैक्स झंडों की जांच व स्वीकृति करें।',
      mr: 'मूळ बिलासोबत OCR डेटा, GSTIN आणि कर त्रुटी तपासून मंजूर करा.',
    },
    whenToUse: {
      en: 'Use after bills are extracted to approve clean bills or fix low-confidence fields.',
      hi: 'OCR पूरा होने के बाद बिल स्वीकृत करने या सुधारने के लिए।',
      mr: 'OCR पूर्ण झाल्यावर बिले मंजूर करण्यासाठी किंवा दुरुस्त करण्यासाठी.',
    },
    route: '/app/clients/[id]/bills',
    routes: ['/app/clients/[id]/bills/[docId]'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'review',
    icon: 'file-check',
    status: 'live',
    prerequisites: [
      {
        id: 'req-bills-review',
        checkKey: 'has_bills',
        label: {
          en: 'Upload at least one purchase bill first.',
          hi: 'पहले कम से कम एक खरीद बिल अपलोड करें।',
          mr: 'प्रथम किमान एक खरेदी बिल अपलोड करा.',
        },
        targetRoute: '/app/clients/[id]/bills/new',
      },
    ],
    searchKeywords: ['review', 'ocr', 'verify', 'approve', 'purchase', 'समीक्षा', 'तपासणी'],
    requiresClientContext: true,
    minClicksFromHome: 2,
    tourOrder: 4,
    anchorId: 'tour-nav-bill-review',
    previewRoute: '/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bills?preview=sample',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Compare the original bill image side-by-side with extracted amounts and clear deterministic GSTIN or math flags.',
      hi: 'असली बिल की तस्वीर के साथ निकाले गए आंकड़े देखें और GSTIN या जोड़ के झंडे ठीक कर बिल मंजूर करें।',
      mr: 'मूळ बिलाच्या फोटोसोबत काढलेली रक्कम पहा आणि GSTIN किंवा बेरजेचे अलर्ट तपासून बिल मंजूर करा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Open any bill marked Needs Review.',
          'Check amber confidence highlights and fix any OCR typo.',
          'Click Approve to lock the bill for GSTR-2B reconciliation.',
        ],
        hi: [
          'समीक्षा के लिए चिह्नित किसी भी बिल को खोलें।',
          'कम आत्मविश्वास वाले फ़ील्ड और GSTIN सुधारें।',
          'GSTR-2B मिलान के लिए बिल को स्वीकृत करें।',
        ],
        mr: [
          'तपासणीसाठी असलेले कोणतेही बिल उघडा.',
          'कमी खात्रीचे रकाने आणि GSTIN दुरुस्त करा.',
          'GSTR-2B जुळवणीसाठी बिल मंजूर करा.',
        ],
      },
      willNotDo: {
        en: 'AI never performs final tax math; all GST totals and check-digits are verified deterministically.',
        hi: 'AI कभी अंतिम टैक्स गणित नहीं करता; सभी जोड़ और GSTIN नियम से जांचे जाते हैं।',
        mr: 'AI कधीही अंतिम कर गणित करत नाही; सर्व बेरीज व GSTIN नियमांनुसार तपासले जातात.',
      },
      relatedFeatureIds: ['purchase-bills-upload', 'itc-reconciliation'],
      samplePreviewTitle: {
        en: 'Sample Split-Screen Review — INV/2026/0045',
        hi: 'नमूना समीक्षा — INV/2026/0045',
        mr: 'नमुना तपासणी — INV/2026/0045',
      },
      samplePreviewMetrics: ['Supplier GSTIN verified (Luhn mod-36)', 'Total: ₹53,100.00', 'Status: Ready to Approve'],
    },
  },

  // --- RECONCILE (Tour stops 5–6) ---
  {
    id: 'gstr2b-import',
    labels: { en: 'GSTR-2B Import', hi: 'GSTR-2B इम्पोर्ट', mr: 'GSTR-2B इम्पोर्ट' },
    whatItDoes: {
      en: 'Upload portal GSTR-2B JSON/CSV statements generated after the 14th.',
      hi: '14 तारीख के बाद पोर्टल से डाउनलोड किया गया GSTR-2B JSON/CSV अपलोड करें।',
      mr: '१४ तारखेनंतर पोर्टलवरून डाउनलोड केलेले GSTR-2B JSON/CSV अपलोड करा.',
    },
    whenToUse: {
      en: 'Use once GSTR-2B is generated on the 14th before running ITC reconciliation.',
      hi: 'मिलान चलाने से पहले पोर्टल का GSTR-2B डेटा लोड करने के लिए।',
      mr: 'जुळवणी करण्यापूर्वी पोर्टलचा GSTR-2B डेटा लोड करण्यासाठी.',
    },
    route: '/app/clients/[id]/gstr2b',
    routes: ['/app/clients/[id]/gstr2b'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'reconcile',
    icon: 'upload',
    status: 'live',
    prerequisites: [
      {
        id: 'req-client-2b',
        checkKey: 'has_client',
        label: {
          en: 'Select a client business first.',
          hi: 'पहले क्लाइंट चुनें।',
          mr: 'प्रथम क्लायंट निवडा.',
        },
        targetRoute: '/app/clients',
      },
    ],
    searchKeywords: ['gstr2b', 'gstr-2b', '2b', 'import', 'portal', 'इम्पोर्ट'],
    requiresClientContext: true,
    minClicksFromHome: 2,
    tourOrder: 5,
    anchorId: 'tour-nav-gstr2b-import',
    previewRoute: '/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/gstr2b?preview=sample',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Upload the monthly GSTR-2B file downloaded from gst.gov.in after the 14th so we can match it to your books.',
      hi: '14 तारीख के बाद पोर्टल से डाउनलोड की गई GSTR-2B फ़ाइल यहां अपलोड करें ताकि किताबों से मिलान हो सके।',
      mr: '१४ तारखेनंतर पोर्टलवरून डाउनलोड केलेली GSTR-2B फाइल येथे अपलोड करा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Download GSTR-2B JSON or CSV manually from the GST portal.',
          'Select the tax period and upload the file here.',
          'Review imported B2B and credit-note counts before reconciling.',
        ],
        hi: [
          'GST पोर्टल से GSTR-2B JSON या CSV मैनुअल डाउनलोड करें।',
          'कर अवधि चुनें और यहां फ़ाइल अपलोड करें।',
          'मिलान से पहले इम्पोर्ट किए गए बिलों की संख्या जांचें।',
        ],
        mr: [
          'GST पोर्टलवरून GSTR-2B JSON किंवा CSV डाउनलोड करा.',
          'कर कालावधी निवडा आणि फाइल येथे अपलोड करा.',
          'जुळवणीपूर्वी इम्पोर्ट झालेल्या बिलांची संख्या तपासा.',
        ],
      },
      willNotDo: {
        en: 'Never connects directly to GSTN servers or fetches GSTR-2B automatically.',
        hi: 'सीधे GSTN सर्वर से जुड़कर ऑटो-डाउनलोड नहीं करता।',
        mr: 'थेट GSTN सर्व्हरशी संपर्क साधून ऑटो-डाउनलोड करत नाही.',
      },
      relatedFeatureIds: ['itc-reconciliation', 'bill-review'],
      samplePreviewTitle: {
        en: 'Sample GSTR-2B Ledger — Period 112026',
        hi: 'नमूना GSTR-2B खाता — अवधि 112026',
        mr: 'नमुना GSTR-2B नोंद — कालावधी 112026',
      },
      samplePreviewMetrics: ['18 Supplier Invoices', '2 Credit Notes', 'Generated on 14th'],
    },
  },
  {
    id: 'itc-reconciliation',
    labels: { en: 'ITC Reconciliation & IMS', hi: 'ITC मिलान व IMS', mr: 'ITC जुळवणी व IMS' },
    whatItDoes: {
      en: '4-pass deterministic matching between purchase books and GSTR-2B with IMS actions.',
      hi: 'खरीद रजिस्टर और GSTR-2B का सटीक मिलान कर IMS एक्शन और ITC जोखिम दिखाता है।',
      mr: 'खरेदी बिले आणि GSTR-2B ची जुळवणी करून IMS कृती व ITC धोका दाखवते.',
    },
    whenToUse: {
      en: 'Run after reviewing bills and importing GSTR-2B to quantify ITC at risk.',
      hi: 'बिल जांच और GSTR-2B इम्पोर्ट के बाद ITC जोखिम जानने के लिए चलाएं।',
      mr: 'बिले तपासल्यानंतर आणि GSTR-2B इम्पोर्ट केल्यानंतर ITC धोका पाहण्यासाठी.',
    },
    route: '/app/clients/[id]/reconciliation',
    routes: ['/app/clients/[id]/reconciliation'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'reconcile',
    icon: 'git-compare',
    status: 'live',
    prerequisites: [
      {
        id: 'req-2b-recon',
        checkKey: 'has_gstr2b',
        label: {
          en: 'Import GSTR-2B data before running reconciliation.',
          hi: 'मिलान से पहले GSTR-2B डेटा इम्पोर्ट करें।',
          mr: 'जुळवणीपूर्वी GSTR-2B डेटा इम्पोर्ट करा.',
        },
        targetRoute: '/app/clients/[id]/gstr2b',
      },
      {
        id: 'req-bills-recon',
        checkKey: 'has_reviewed_bills',
        label: {
          en: 'Review and approve purchase bills first.',
          hi: 'पहले खरीद बिल जांचें और स्वीकृत करें।',
          mr: 'प्रथम खरेदी बिले तपासून मंजूर करा.',
        },
        targetRoute: '/app/clients/[id]/bills',
      },
    ],
    searchKeywords: ['reconcile', 'reconciliation', 'ims', 'itc', '2b', 'matching', 'मिलान', 'जुळवणी'],
    requiresClientContext: true,
    minClicksFromHome: 2,
    tourOrder: 6,
    anchorId: 'tour-nav-itc-reconciliation',
    previewRoute: '/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/reconciliation?preview=sample',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Match books vs GSTR-2B in 4 exact passes, spot ITC at risk, and export IMS Accept/Pending/Reject guidance.',
      hi: '4 सटीक चरणों में किताबों और GSTR-2B का मिलान करें, जोखिम में ITC देखें और IMS सुझाव पाएं।',
      mr: '४ अचूक टप्प्यांत बिले आणि GSTR-2B जुळवा, धोक्यातील ITC पहा आणि IMS मार्गदर्शन मिळवा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Confirm bills are approved and GSTR-2B is imported for the month.',
          'Click Run Reconciliation to bucket Matched, Mismatch, Missing in 2B, and Missing in Books.',
          'Review suggested IMS actions (check with your CA for pending-cap rules).',
        ],
        hi: [
          'सुनिश्चित करें कि बिल स्वीकृत हैं और GSTR-2B इम्पोर्ट हो गया है।',
          'मिलान चलाएं पर क्लिक करें और अंतर देखें।',
          'IMS सुझाव जांचें और अनसुलझे मामलों पर सप्लायर केस खोलें।',
        ],
        mr: [
          'बिले मंजूर आहेत आणि GSTR-2B इम्पोर्ट झाला आहे याची खात्री करा.',
          'जुळवणी चालवा बटणावर क्लिक करून तफावत पहा.',
          'IMS सूचना तपासा आणि गरज असल्यास पुरवठादार प्रकरण उघडा.',
        ],
      },
      willNotDo: {
        en: 'Never submits IMS actions on gst.gov.in; outputs an IMS action sheet for manual portal confirmation.',
        hi: 'पोर्टल पर अपने-आप IMS एक्शन सबमिट नहीं करता।',
        mr: 'पोर्टलवर आपोआप IMS कृती सबमिट करत नाही.',
      },
      relatedFeatureIds: ['gstr2b-import', 'supplier-cases', 'gstr3b-prefiling'],
      samplePreviewTitle: {
        en: 'Sample 4-Pass Reconciliation — ₹14,200 ITC at Risk',
        hi: 'नमूना 4-पास मिलान — ₹14,200 ITC जोखिम में',
        mr: 'नमुना ४-पास जुळवणी — ₹१४,२०० ITC धोक्यात',
      },
      samplePreviewMetrics: ['14 Exact Matches', '2 Mismatches', '1 Missing in 2B (₹14,200 at risk)'],
    },
  },

  // --- PREPARE (Tour stop 7 — added in new version for What's New) ---
  {
    id: 'eway-bill-prep',
    labels: { en: 'E-Way Bill Prep', hi: 'ई-वे बिल तैयारी', mr: 'ई-वे बिल तयारी' },
    whatItDoes: {
      en: 'Auto-fill Part A, capture Part B transport, export bulk JSON, and track expiry.',
      hi: 'पार्ट A भरें, पार्ट B वाहन जोड़ें, बल्क JSON निर्यात करें और वैधता ट्रैक करें।',
      mr: 'भाग A भरा, भाग B वाहन तपशील जोडा, बल्क JSON काढा आणि मुदत तपासा.',
    },
    whenToUse: {
      en: 'Use for outward goods consignments exceeding threshold before dispatch.',
      hi: 'माल भेजने से पहले सीमा से अधिक मूल्य के बिलों के लिए उपयोग करें।',
      mr: 'माल पाठवण्यापूर्वी मर्यादेपेक्षा जास्त किमतीच्या बिलांसाठी वापरा.',
    },
    route: '/app/clients/[id]/eway',
    routes: ['/app/clients/[id]/eway'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'prepare',
    icon: 'truck',
    status: 'live',
    prerequisites: [
      {
        id: 'req-sales-eway',
        checkKey: 'has_sales',
        label: {
          en: 'Add or import outward sales invoices to auto-fill Part A.',
          hi: 'पार्ट A के लिए पहले बिक्री बिल जोड़ें या इम्पोर्ट करें।',
          mr: 'भाग A साठी प्रथम विक्री बिले जोडा किंवा इम्पोर्ट करा.',
        },
        targetRoute: '/app/clients/[id]/sales',
      },
    ],
    searchKeywords: ['eway', 'e-way', 'part a', 'part b', 'dispatch', 'vehicle', 'ई-वे', 'वाहन'],
    requiresClientContext: true,
    minClicksFromHome: 2,
    tourOrder: 7,
    anchorId: 'tour-nav-eway-bill-prep',
    previewRoute: '/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/eway?preview=sample',
    addedInVersion: '2026.11.29.2',
    tourSummary: {
      en: 'Flag goods shipments needing an E-Way bill, auto-fill Part A from sales, export bulk JSON, and track expiry alerts.',
      hi: 'बिक्री बिलों से पार्ट A भरें, ड्राइवर से पार्ट B लें, बल्क JSON डाउनलोड करें और समाप्ति चेतावनी देखें।',
      mr: 'विक्री बिलांतून भाग A भरा, गाडीचा भाग B घ्या, बल्क JSON काढा आणि मुदत समाप्तीचे अलर्ट पहा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Review flagged outward consignments in the Needs E-Way Bill queue (check with your CA on state intra-state thresholds).',
          'Collect Part B vehicle number and km distance from the owner or transporter.',
          'Export portal bulk JSON, upload manually on ewaybillgst.gov.in, and record the 12-digit EWB number back here.',
        ],
        hi: [
          'ई-वे बिल के लिए चिह्नित बिक्री शिपमेंट की जांच करें (राज्य सीमा के लिए अपने सीए से पुष्टि करें)।',
          'मालिक या ट्रांसपोर्टर से गाड़ी नंबर और दूरी (किमी) दर्ज करवाएं।',
          'बल्क JSON निर्यात करें, पोर्टल पर अपलोड करें और 12-अंकों का EWB नंबर यहां दर्ज करें।',
        ],
        mr: [
          'ई-वे बिलासाठी चिन्हांकित विक्री माल तपासा (राज्यानुसार मर्यादेसाठी सीएशी खात्री करा).',
          'मालकाकडून किंवा वाहनचालकाकडून गाडी क्रमांक व अंतर (किमी) घ्या.',
          'बल्क JSON डाउनलोड करा, पोर्टलवर अपलोड करा आणि १२-अंकी EWB क्रमांक येथे नोंदवा.',
        ],
      },
      willNotDo: {
        en: 'Never generates, extends, or cancels E-Way bills directly on ewaybillgst.gov.in.',
        hi: 'सीधे ई-वे बिल पोर्टल पर कोई बिल जनरेट या रद्द नहीं करता।',
        mr: 'थेट ई-वे बिल पोर्टलवर बिल तयार किंवा रद्द करत नाही.',
      },
      relatedFeatureIds: ['outward-sales', 'portal-eway', 'filing-calendar'],
      samplePreviewTitle: {
        en: 'Sample E-Way Queue — 8 Consignments',
        hi: 'नमूना ई-वे कतार — 8 शिपमेंट',
        mr: 'नमुना ई-वे रांग — ८ मालवाहतूक',
      },
      samplePreviewMetrics: ['2 Needs Part B', '1 Expiring < 6h', '1 Bulk JSON Ready'],
    },
  },

  // --- PAY & FILE (Tour stops 8–9 — GSTR-3B added in new version for What's New) ---
  {
    id: 'gstr3b-prefiling',
    labels: { en: 'GSTR-3B Pre-File & PMT-06', hi: 'GSTR-3B जांच व PMT-06', mr: 'GSTR-3B तपासणी व PMT-06' },
    whatItDoes: {
      en: 'Compare computed tax vs portal auto-3B, explain diffs, and plan PMT-06 cash.',
      hi: 'गणना किए गए कर और पोर्टल 3B की तुलना करें, अंतर समझें और PMT-06 कैश प्लान बनाएं।',
      mr: 'मोजलेला कर आणि पोर्टल 3B तपासा, फरक पहा आणि PMT-06 रोख रक्कम ठरवा.',
    },
    whenToUse: {
      en: 'Use before the 20th monthly due date after GSTR-1 and IMS actions are locked.',
      hi: '20 तारीख से पहले GSTR-1 और IMS के बाद अंतिम भुगतान जांच के लिए।',
      mr: '२० तारखेपूर्वी GSTR-1 आणि IMS नंतर अंतिम कर भरणा तपासण्यासाठी.',
    },
    route: '/app/clients/[id]/gstr3b',
    routes: ['/app/clients/[id]/gstr3b'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'pay_file',
    icon: 'calculator',
    status: 'live',
    prerequisites: [
      {
        id: 'req-recon-3b',
        checkKey: 'has_reconciled',
        label: {
          en: 'Run ITC reconciliation so Table 4 reflects accepted IMS bills.',
          hi: 'तालिका 4 के लिए पहले ITC मिलान चलाएं।',
          mr: 'तक्ता ४ साठी प्रथम ITC जुळवणी चालवा.',
        },
        targetRoute: '/app/clients/[id]/reconciliation',
      },
    ],
    searchKeywords: ['gstr3b', 'gstr-3b', '3b', 'pmt06', 'pmt-06', 'challan', 'setoff', 'भुगतान', 'कर'],
    requiresClientContext: true,
    minClicksFromHome: 2,
    tourOrder: 8,
    anchorId: 'tour-nav-gstr3b-prefiling',
    previewRoute: '/app/clients/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/gstr3b?preview=sample',
    addedInVersion: '2026.11.29.2',
    tourSummary: {
      en: 'Compare your books against the portal’s auto-populated GSTR-3B, resolve every difference, and see exact PMT-06 cash.',
      hi: 'पोर्टल के ऑटो-भरे GSTR-3B से अपने आंकड़ों की तुलना करें, अंतर सुलझाएं और सही PMT-06 कैश जानें।',
      mr: 'पोर्टलवरील ऑटो-भरलेल्या GSTR-3B सोबत हिशोब तपासा, फरक सोडवा आणि अचूक PMT-06 रोख रक्कम पहा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Import the auto-populated GSTR-3B summary JSON downloaded from gst.gov.in.',
          'Inspect cell-by-cell diffs (missing in GSTR-1, IMS pending/rejected, RCM, or rounding) and resolve blockers.',
          'Review ITC set-off and download the PMT-06 workings sheet (check with your CA for Table 4 lock rules and portal interest).',
        ],
        hi: [
          'gst.gov.in से डाउनलोड किया गया ऑटो-भरा GSTR-3B JSON इम्पोर्ट करें।',
          'हर अंतर (GSTR-1, IMS, RCM, राउंडिंग) की जांच करें और ब्लॉकर हल करें।',
          'PMT-06 नकद भुगतान शीट डाउनलोड करें (पोर्टल का अंतिम ब्याज ही मान्य होता है; अपने सीए से जांचें)।',
        ],
        mr: [
          'gst.gov.in वरून डाउनलोड केलेला ऑटो-भरलेला GSTR-3B JSON इम्पोर्ट करा.',
          'प्रत्येक फरकाची (GSTR-1, IMS, RCM) कारणे पाहून ब्लॉकर सोडवा.',
          'PMT-06 चलन शीट डाउनलोड करा (पोर्टलवरील अंतिम व्याज लागू राहते; सीएशी खात्री करा).',
        ],
      },
      willNotDo: {
        en: 'Never generates a fileable GSTR-3B JSON and never submits returns or challans on gst.gov.in.',
        hi: 'फाइल करने योग्य GSTR-3B JSON नहीं बनाता और न ही पोर्टल पर रिटर्न फाइल करता है।',
        mr: 'फायलिंगसाठी GSTR-3B JSON तयार करत नाही किंवा पोर्टलवर रिटर्न भरत नाही.',
      },
      relatedFeatureIds: ['itc-reconciliation', 'filing-calendar', 'portal-tax-summary'],
      samplePreviewTitle: {
        en: 'Sample GSTR-3B Check — 1 Diff + ₹18,450 PMT-06 Cash',
        hi: 'नमूना GSTR-3B जांच — 1 अंतर + ₹18,450 PMT-06 कैश',
        mr: 'नमुना GSTR-3B तपासणी — १ फरक + ₹१८,४५० PMT-06 रोख',
      },
      samplePreviewMetrics: ['Table 3.1/3.2 Locked', 'IMS Accepted ITC Only', 'PMT-06 Cash: ₹18,450'],
    },
  },
  {
    id: 'filing-calendar',
    labels: { en: 'Filing Calendar', hi: 'फाइलिंग कैलेंडर', mr: 'फायलिंग कॅलेंडर' },
    whatItDoes: {
      en: 'Monthly view of GSTR-1 (11th), GSTR-2B (14th), GSTR-3B (20th), and E-Way alerts.',
      hi: 'GSTR-1 (11), 2B (14), 3B (20) और ई-वे समय-सीमा का मासिक कैलेंडर।',
      mr: 'GSTR-1 (११), 2B (१४), 3B (२०) आणि ई-वे अंतिम तारखांचे कॅलेंडर.',
    },
    whenToUse: {
      en: 'Use to track upcoming statutory deadlines across all clients.',
      hi: 'सभी क्लाइंट्स की आगामी नियत तिथियां देखने के लिए।',
      mr: 'सर्व क्लायंट्सच्या आगामी अंतिम तारखा पाहण्यासाठी.',
    },
    route: '/app/calendar',
    routes: ['/app/calendar'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'pay_file',
    icon: 'calendar',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['calendar', 'due date', 'deadline', '11th', '14th', '20th', 'कैलेंडर', 'तारीख'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 9,
    anchorId: 'tour-nav-filing-calendar',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'See every client’s 11th, 14th, 20th/22nd/24th due dates plus live GSTR-3B and E-Way expiry alerts in one calendar.',
      hi: 'सभी क्लाइंट्स की 11, 14, 20/22/24 तारीखों के साथ E-Way और GSTR-3B अलर्ट एक ही कैलेंडर में देखें।',
      mr: 'सर्व क्लायंट्सच्या ११, १४, २०/२२/२४ तारखांसोबत E-Way आणि GSTR-3B अलर्ट एकाच कॅलेंडरवर पहा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Filter by Regular or QRMP scheme and return event.',
          'Review E-Way < 6h expiry and GSTR-3B payment-pending banners at the top.',
          'Click any alert to jump straight into that client’s screen.',
        ],
        hi: [
          'रेगुलर या QRMP स्कीम के अनुसार फ़िल्टर करें।',
          'ऊपर दिख रहे ई-वे और GSTR-3B भुगतान अलर्ट जांचें।',
          'सीधे उस क्लाइंट की स्क्रीन पर जाने के लिए क्लिक करें।',
        ],
        mr: [
          'रेग्युलर किंवा QRMP स्कीमनुसार फिल्टर करा.',
          'वर दिसणारे ई-वे व GSTR-3B कर भरणा अलर्ट पहा.',
          'थेट संबंधित क्लायंट स्क्रीनवर जाण्यासाठी क्लिक करा.',
        ],
      },
      willNotDo: {
        en: 'Never auto-files returns on due dates; check with your CA for state-specific extensions.',
        hi: 'अंतिम तिथि पर अपने-आप रिटर्न फाइल नहीं करता।',
        mr: 'अंतिम तारखेला आपोआप रिटर्न फाइल करत नाही.',
      },
      relatedFeatureIds: ['gstr3b-prefiling', 'eway-bill-prep'],
    },
  },

  // --- FOLLOW-UP (Tour stop 10) ---
  {
    id: 'supplier-cases',
    labels: { en: 'Supplier Cases', hi: 'सप्लायर केस', mr: 'पुरवठादार प्रकरणे' },
    whatItDoes: {
      en: 'Manage supplier ITC mismatch disputes with verified WhatsApp follow-up drafts.',
      hi: 'सप्लायर अंतर विवाद ट्रैक करें और प्रमाणित WhatsApp संदेश भेजें।',
      mr: 'पुरवठादार तफावत प्रकरणे हाताळा आणि प्रमाणित WhatsApp संदेश पाठवा.',
    },
    whenToUse: {
      en: 'Open when reconciliation finds bills missing in GSTR-2B or amount mismatches.',
      hi: 'मिलान में बिल गायब या अंतर मिलने पर सप्लायर से संपर्क करने के लिए।',
      mr: 'जुळवणीत बिल न सापडल्यास किंवा तफावत असल्यास पाठपुराव्यासाठी.',
    },
    route: '/app/cases',
    routes: ['/app/cases', '/app/clients/[id]/cases', '/app/clients/[id]/cases/[caseId]'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'follow_up',
    icon: 'message-square',
    status: 'live',
    prerequisites: [
      {
        id: 'req-recon-cases',
        checkKey: 'has_reconciled',
        label: {
          en: 'Run ITC reconciliation to detect supplier discrepancies first.',
          hi: 'सप्लायर अंतर खोजने के लिए पहले मिलान चलाएं।',
          mr: 'तफावत शोधण्यासाठी प्रथम जुळवणी चालवा.',
        },
        targetRoute: '/app/clients/[id]/reconciliation',
      },
    ],
    searchKeywords: ['cases', 'dispute', 'supplier', 'whatsapp', 'follow up', 'सप्लायर', 'तक्रार'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 10,
    anchorId: 'tour-nav-supplier-cases',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Track suppliers who missed uploading bills in GSTR-1 and copy grounded WhatsApp reminders in English, Hindi, or Marathi.',
      hi: 'जिन सप्लायर ने बिल अपलोड नहीं किए हैं उन्हें ट्रैक करें और हिंदी/मराठी/अंग्रेज़ी में WhatsApp रिमाइंडर भेजें।',
      mr: 'ज्या पुरवठादारांनी बिले अपलोड केली नाहीत त्यांचा मागोवा घ्या आणि WhatsApp रिमाइंडर पाठवा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Open a supplier case created from an unmatched bill.',
          'Pick English, Hindi, or Marathi reminder template.',
          'Click Open in WhatsApp (human reviews and sends manually).',
        ],
        hi: [
          'असमान बिल से बना सप्लायर केस खोलें।',
          'अंग्रेज़ी, हिंदी या मराठी संदेश चुनें।',
          'WhatsApp में खोलें पर क्लिक कर खुद भेजें।',
        ],
        mr: [
          'तफावतीवरून तयार झालेले पुरवठादार प्रकरण उघडा.',
          'इंग्रजी, हिंदी किंवा मराठी संदेश निवडा.',
          'WhatsApp मध्ये उघडून स्वतः पाठवा.',
        ],
      },
      willNotDo: {
        en: 'Never sends automated WhatsApp messages; every number is checked against real invoice data before opening wa.me.',
        hi: 'बिना आपकी सहमति के कोई स्वचालित WhatsApp संदेश नहीं भेजता।',
        mr: 'तुमच्या संमतीशिवाय कोणताही स्वयंचलित WhatsApp संदेश पाठवत नाही.',
      },
      relatedFeatureIds: ['itc-reconciliation', 'cockpit-home'],
    },
  },

  // --- OVERVIEW & ADMIN (Tour stops 11–14) ---
  {
    id: 'cockpit-home',
    labels: { en: 'Cockpit Home', hi: 'कॉकपिट होम', mr: 'मुख्य डॅशबोर्ड' },
    whatItDoes: {
      en: 'Shows portfolio urgency, statutory countdowns, and your top next actions.',
      hi: 'सभी क्लाइंट की प्राथमिकता, अंतिम तिथियां और अगले जरूरी कार्य दिखाता है।',
      mr: 'सर्व क्लायंट्सची प्राधान्य यादी, अंतिम तारखा आणि पुढील महत्त्वाची कामे दाखवते.',
    },
    whenToUse: {
      en: 'Start your day here to pick the highest-priority client task.',
      hi: 'दिन की शुरुआत में सबसे जरूरी क्लाइंट काम चुनने के लिए खोलें।',
      mr: 'दिवसाची सुरुवात करताना सर्वात महत्त्वाचे काम निवडण्यासाठी वापरा.',
    },
    route: '/app',
    routes: ['/app'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'overview',
    icon: 'home',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['home', 'cockpit', 'dashboard', 'urgency', 'overview', 'होम', 'डॅशबोर्ड'],
    requiresClientContext: false,
    minClicksFromHome: 0,
    tourOrder: 11,
    anchorId: 'tour-nav-cockpit-home',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Your daily command center: top 3 "Do This Next" priorities, onboarding checklist, and client urgency ranking.',
      hi: 'आपका दैनिक डैशबोर्ड: शीर्ष 3 "आगे यह करें" कार्य, सेटअप चेकलिस्ट और क्लाइंट प्राथमिकता।',
      mr: 'तुमचा मुख्य डॅशबोर्ड: सर्वोच्च ३ "पुढे हे करा" कामे, सेटअप चेकलिस्ट आणि प्राधान्य यादी.',
    },
    detail: {
      stepByStep: {
        en: [
          'Check the top 3 "Do This Next" cards first.',
          'Review E-Way and GSTR-3B alert banners.',
          'Click any client row in the urgency table to open their workspace.',
        ],
        hi: [
          'सबसे पहले शीर्ष 3 "आगे यह करें" कार्ड देखें।',
          'ई-वे और GSTR-3B अलर्ट बैनर जांचें।',
          'किसी भी क्लाइंट पर क्लिक करके उसका कार्यक्षेत्र खोलें।',
        ],
        mr: [
          'प्रथम वरची ३ "पुढे हे करा" कार्ड्स पहा.',
          'ई-वे आणि GSTR-3B अलर्ट तपासा.',
          'क्लायंटचे काम उघडण्यासाठी यादीतील नावावर क्लिक करा.',
        ],
      },
      willNotDo: {
        en: 'Never fabricates urgency counts or time savings; every metric comes from real rows.',
        hi: 'कोई नकली आंकड़ा या समय बचत नहीं दिखाता; सभी संख्याएं वास्तविक डेटा से आती हैं।',
        mr: 'कोणतेही बनावट आकडे दाखवत नाही; सर्व मोजमाप प्रत्यक्ष नोंदींवर आधारित असते.',
      },
      relatedFeatureIds: ['clients-directory', 'filing-calendar'],
    },
  },
  {
    id: 'clients-directory',
    labels: { en: 'Clients', hi: 'क्लाइंट्स', mr: 'क्लायंट्स' },
    whatItDoes: {
      en: 'Search, manage, and switch across all client GSTINs and workspaces.',
      hi: 'सभी क्लाइंट GSTIN खोजें, प्रबंधित करें और उनके कार्यक्षेत्र खोलें।',
      mr: 'सर्व क्लायंट GSTIN शोधा, व्यवस्थापित करा आणि त्यांचे कार्यक्षेत्र उघडा.',
    },
    whenToUse: {
      en: 'Open to locate a business, add a new client, or edit GST profile details.',
      hi: 'नया क्लाइंट जोड़ने या किसी व्यापार की प्रोफ़ाइल खोलने के लिए।',
      mr: 'नवीन क्लायंट जोडण्यासाठी किंवा व्यवसायाची माहिती उघडण्यासाठी.',
    },
    route: '/app/clients',
    routes: ['/app/clients', '/app/clients/new', '/app/clients/[id]', '/app/clients/[id]/edit'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'overview',
    icon: 'users',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['clients', 'gstin', 'business', 'add client', 'edit', 'क्लाइंट', 'ग्राहक'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 12,
    anchorId: 'tour-nav-clients-directory',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Add client GSTINs, invite shop owners to the mobile portal, and jump into any client’s full workflow.',
      hi: 'नए क्लाइंट जोड़ें, दुकान मालिकों को पोर्टल आमंत्रण भेजें और किसी भी व्यापार की फाइल खोलें।',
      mr: 'नवीन क्लायंट जोडा, दुकानदारांना पोर्टल निमंत्रण पाठवा आणि कामाची पाने उघडा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Search by trade name or 15-digit GSTIN.',
          'Click + Add Client to register a new business.',
          'Open a client to access Bills, Sales, 2B, Recon, E-Way, and 3B tabs.',
        ],
        hi: [
          'व्यापार के नाम या 15-अंकों के GSTIN से खोजें।',
          'नया व्यापार जोड़ने के लिए + क्लाइंट जोड़ें दबाएं।',
          'क्लाइंट खोलकर सभी मासिक कार्य टैब पाएं।',
        ],
        mr: [
          'व्यवसायाचे नाव किंवा १५-अंकी GSTIN ने शोधा.',
          'नवीन व्यवसाय जोडण्यासाठी + क्लायंट जोडा दाबा.',
          'सर्व मासिक टॅब पाहण्यासाठी क्लायंट उघडा.',
        ],
      },
      willNotDo: {
        en: 'Never shares client data across firms; every table is isolated by firm ID.',
        hi: 'एक फ़र्म का डेटा दूसरी फ़र्म के साथ कभी साझा नहीं होता।',
        mr: 'एका फर्मचा डेटा दुसऱ्या फर्मसोबत कधीही शेअर केला जात नाही.',
      },
      relatedFeatureIds: ['cockpit-home', 'all-features'],
    },
  },
  {
    id: 'all-features',
    labels: { en: 'All Features', hi: 'सभी फीचर्स', mr: 'सर्व सुविधा' },
    whatItDoes: {
      en: 'Complete directory of every workflow tool, status, and how to use it.',
      hi: 'हर कार्य और टूल की पूरी सूची और उपयोग मार्गदर्शिका।',
      mr: 'सर्व सुविधांची संपूर्ण यादी आणि वापरण्याची माहिती.',
    },
    whenToUse: {
      en: 'Use whenever you want to explore the platform or jump straight to a workflow.',
      hi: 'प्लेटफ़ॉर्म के सभी फीचर्स देखने या सीधे किसी टूल पर जाने के लिए।',
      mr: 'सर्व टूल्स पाहण्यासाठी किंवा थेट एखाद्या सुविधेवर जाण्यासाठी.',
    },
    route: '/app/features',
    routes: ['/app/features', '/app/features/[id]'],
    rolesAllowed: ['admin', 'staff', 'intake'],
    workflowGroup: 'overview',
    icon: 'compass',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['features', 'directory', 'map', 'help', 'guide', 'फीचर्स', 'सुविधा'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 13,
    anchorId: 'tour-nav-all-features',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Browse every GST Saathi workflow card in one place with "How it works" guides and one-click launch.',
      hi: 'सभी फीचर्स की पूरी सूची देखें और किसी भी टूल के बारे में विस्तार से पढ़ें।',
      mr: 'सर्व सुविधांची यादी पहा आणि कोणत्याही टूलची सविस्तर माहिती वाचा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Open All Features from the Overview sidebar.',
          'Click How it works or Read in detail on any card.',
          'Click Open to launch that screen directly.',
        ],
        hi: [
          'साइडबार से सभी फीचर्स खोलें।',
          'किसी भी कार्ड पर विस्तार से पढ़ें चुनें।',
          'सीधे स्क्रीन खोलने के लिए खोलें दबाएं।',
        ],
        mr: [
          'साइडबारमधून सर्व सुविधा उघडा.',
          'कोणत्याही कार्डवर सविस्तर वाचा निवडा.',
          'स्क्रीन उघडण्यासाठी उघडा बटण दाबा.',
        ],
      },
      willNotDo: {
        en: 'Intake users only see intake-permitted tools; financial tools remain hidden.',
        hi: 'इनटेक भूमिका को वित्तीय या टैक्स स्क्रीन नहीं दिखाई जाती।',
        mr: 'इनटेक भूमिकेला आर्थिक किंवा कर स्क्रीन दाखवल्या जात नाहीत.',
      },
      relatedFeatureIds: ['cockpit-home'],
    },
  },
  {
    id: 'time-trials',
    labels: { en: 'Time Trials', hi: 'समय परीक्षण', mr: 'वेळ चाचणी' },
    whatItDoes: {
      en: 'Measure manual vs GST Saathi processing minutes for firm capacity tracking.',
      hi: 'मैनुअल बनाम GST Saathi से बचे समय की तुलना रिकॉर्ड करें।',
      mr: 'मॅन्युअल विरुद्ध GST Saathi मधील वेळेची बचत नोंदवा.',
    },
    whenToUse: {
      en: 'Use to benchmark staff time savings on monthly client batches.',
      hi: 'मासिक कार्यक्षमता और समय बचत मापने के लिए।',
      mr: 'मासिक कार्यक्षमता व वेळेची बचत मोजण्यासाठी.',
    },
    route: '/app/trials',
    routes: ['/app/trials'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'admin',
    icon: 'clock',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['trials', 'time', 'capacity', 'savings', 'समय', 'वेळ'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 14,
    anchorId: 'tour-nav-time-trials',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Log real manual vs software processing minutes for a client batch to measure firm time savings.',
      hi: 'किसी क्लाइंट बैच में मैनुअल बनाम सॉफ्टवेयर समय दर्ज कर अपनी फ़र्म की बचत मापें।',
      mr: 'क्लायंट बॅचसाठी लागलेला प्रत्यक्ष वेळ नोंदवून वेळेची बचत मोजा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Record the number of bills and manual vs platform minutes.',
          'View average capacity savings on the Cockpit.',
        ],
        hi: [
          'बिलों की संख्या और मैनुअल बनाम प्लेटफ़ॉर्म समय दर्ज करें।',
          'कॉकपिट पर औसत समय बचत देखें।',
        ],
        mr: [
          'बिलांची संख्या आणि लागलेला वेळ नोंदवा.',
          'मुख्य डॅशबोर्डवर वेळेची बचत पहा.',
        ],
      },
      willNotDo: {
        en: 'Never invents fake productivity numbers when no trials are recorded.',
        hi: 'बिना रिकॉर्ड किए कोई नकली समय बचत नहीं दिखाता।',
        mr: 'नोंद केल्याशिवाय कोणतीही बनावट बचत दाखवत नाही.',
      },
      relatedFeatureIds: ['accuracy-benchmark'],
    },
  },
  {
    id: 'accuracy-benchmark',
    labels: { en: 'Accuracy Benchmark', hi: 'सटीकता बेंचमार्क', mr: 'अचूकता बेंचमार्क' },
    whatItDoes: {
      en: 'View deterministic accuracy benchmarks for extraction, recon, and statutory rules.',
      hi: 'OCR, मिलान और नियम इंजन की सटीकता रिपोर्ट देखें।',
      mr: 'OCR, जुळवणी आणि नियम इंजिनचे अचूकता अहवाल पहा.',
    },
    whenToUse: {
      en: 'Use during QA audits or demos to verify rule and extraction precision.',
      hi: 'ऑडिट या डेमो के दौरान सिस्टम की सटीकता जांचने के लिए।',
      mr: 'ऑडिट किंवा डेमो दरम्यान अचूकता तपासण्यासाठी.',
    },
    route: '/app/benchmark',
    routes: ['/app/benchmark'],
    rolesAllowed: ['admin', 'staff'],
    workflowGroup: 'admin',
    icon: 'sparkles',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['benchmark', 'accuracy', 'qa', 'metrics', 'बेंचमार्क'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 15,
    anchorId: 'tour-nav-accuracy-benchmark',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Inspect recorded extraction, reconciliation, and rule-engine accuracy benchmarks across test datasets.',
      hi: 'डेटा सेट पर OCR, मिलान और नियम इंजन की सटीकता रिपोर्ट देखें।',
      mr: 'चाचणी डेटावर OCR, जुळवणी आणि नियम इंजिनची अचूकता पहा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Open Accuracy Benchmark from Admin & Tools.',
          'Review precision, recall, and latency metrics per subsystem.',
        ],
        hi: [
          'प्रशासन से सटीकता बेंचमार्क खोलें।',
          'हर इंजन की सटीकता और गति के आंकड़े देखें।',
        ],
        mr: [
          'प्रशासनमधून अचूकता बेंचमार्क उघडा.',
          'प्रत्येक भागाची अचूकता व वेग पहा.',
        ],
      },
      willNotDo: {
        en: 'Never alters production client records or extrapolates unmeasured scores.',
        hi: 'असली क्लाइंट डेटा में कोई बदलाव नहीं करता।',
        mr: 'प्रत्यक्ष क्लायंट डेटामध्ये कोणताही बदल करत नाही.',
      },
      relatedFeatureIds: ['time-trials', 'rules-registry'],
    },
  },
  {
    id: 'rules-registry',
    labels: { en: 'Rules & Usage Admin', hi: 'नियम व उपयोग प्रशासन', mr: 'नियम व वापर प्रशासन' },
    whatItDoes: {
      en: 'Inspect statutory GST rules registry and feature adoption telemetry.',
      hi: 'वैधानिक नियम रजिस्ट्री और फीचर उपयोग रिपोर्ट देखें।',
      mr: 'वैधानिक नियम रजिस्ट्री आणि सुविधा वापर अहवाल पहा.',
    },
    whenToUse: {
      en: 'Admin-only governance view for verifying statutory citations and unused screens.',
      hi: 'एडमिन द्वारा नियमों की पुष्टि और फीचर उपयोग देखने के लिए।',
      mr: 'प्रशासकासाठी नियम पडताळणी आणि वापर तपासण्यासाठी.',
    },
    route: '/app/admin/rules',
    routes: ['/app/admin/rules'],
    rolesAllowed: ['admin'],
    workflowGroup: 'admin',
    icon: 'shield',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['rules', 'admin', 'telemetry', 'usage', 'citations', 'नियम'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 16,
    anchorId: 'tour-nav-rules-registry',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Admin governance screen showing statutory rule citations, verification status, and which features teams actually open.',
      hi: 'एडमिन स्क्रीन जहां वैधानिक नियम, उनकी पुष्टि स्थिति और फीचर उपयोग दिखता है।',
      mr: 'प्रशासकासाठी वैधानिक नियम, पडताळणी आणि सुविधा वापराची आकडेवारी.',
    },
    detail: {
      stepByStep: {
        en: [
          'Inspect statutory thresholds, rates, and effective dates.',
          'Review Feature Usage Telemetry to spot never-opened screens.',
        ],
        hi: [
          'वैधानिक सीमाएं, दरें और प्रभावी तिथियां जांचें।',
          'कम उपयोग किए गए फीचर्स देखने के लिए उपयोग टेलीमेट्री देखें।',
        ],
        mr: [
          'वैधानिक मर्यादा, दर आणि तारखा तपासा.',
          'कधीही न उघडलेल्या सुविधा पाहण्यासाठी वापर अहवाल पहा.',
        ],
      },
      willNotDo: {
        en: 'Never accessible to staff, intake, or shop owner roles.',
        hi: 'स्टाफ, इनटेक या दुकान मालिक को यह स्क्रीन नहीं दिखती।',
        mr: 'स्टाफ, इनटेक किंवा दुकानदाराला ही स्क्रीन दिसत नाही.',
      },
      relatedFeatureIds: ['accuracy-benchmark'],
    },
  },

  // --- OWNER PORTAL (4 plain-language stops) ---
  {
    id: 'portal-home',
    labels: { en: 'Home', hi: 'होम', mr: 'मुख्य' },
    whatItDoes: {
      en: 'Shows your single most important action right now in plain language.',
      hi: 'सरल भाषा में अभी करने वाला सबसे जरूरी काम दिखाता है।',
      mr: 'सोप्या भाषेत आत्ता करायचे सर्वात महत्त्वाचे काम दाखवते.',
    },
    whenToUse: {
      en: 'Open anytime to check what your accountant needs from your shop today.',
      hi: 'यह देखने के लिए कि आपके सीए को आज क्या चाहिए।',
      mr: 'तुमच्या सीए ला आज काय हवे आहे हे पाहण्यासाठी.',
    },
    route: '/portal',
    routes: ['/portal'],
    rolesAllowed: ['owner'],
    workflowGroup: 'portal',
    icon: 'home',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['portal', 'home', 'shop', 'owner', 'होम', 'दुकान'],
    requiresClientContext: false,
    minClicksFromHome: 0,
    tourOrder: 1,
    anchorId: 'tour-portal-home',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Welcome! This screen always shows your single most important step today, plus a quick language toggle.',
      hi: 'नमस्ते! यह स्क्रीन आपको आज का सबसे जरूरी काम आसान भाषा में दिखाती है।',
      mr: 'नमस्कार! ही स्क्रीन तुम्हाला आजचे सर्वात महत्त्वाचे काम सोप्या भाषेत दाखवते.',
    },
    detail: {
      stepByStep: {
        en: [
          'Check the top card to see what needs your attention today.',
          'Switch between EN, हिंदी, and मराठी anytime at the top.',
        ],
        hi: [
          'आज का सबसे जरूरी काम देखने के लिए ऊपर का कार्ड पढ़ें।',
          'ऊपर से कभी भी हिंदी, मराठी या अंग्रेज़ी भाषा चुनें।',
        ],
        mr: [
          'आज काय करायचे आहे ते पाहण्यासाठी वरचे कार्ड वाचा.',
          'वरच्या बटणावरून केव्हाही मराठी, हिंदी किंवा इंग्रजी भाषा निवडा.',
        ],
      },
      willNotDo: {
        en: 'Never shows confusing tax jargon or lets anyone file returns accidentally.',
        hi: 'कोई उलझाने वाले टैक्स शब्द नहीं दिखाता और न ही गलती से कुछ फाइल करता है।',
        mr: 'गोंधळात टाकणारे कर शब्द दाखवत नाही किंवा चुकीने काही फाइल करत नाही.',
      },
      relatedFeatureIds: ['portal-bills', 'portal-tax-summary', 'portal-eway'],
    },
  },
  {
    id: 'portal-bills',
    labels: { en: 'Upload & My Bills', hi: 'बिल भेजें व देखें', mr: 'बिले पाठवा व पहा' },
    whatItDoes: {
      en: 'Take a photo of a purchase bill or check if your accountant approved it.',
      hi: 'खरीद बिल की फ़ोटो भेजें और जांचें कि बिल स्वीकृत हुआ या नहीं।',
      mr: 'खरेदी बिलाचा फोटो पाठवा आणि बिल मंजूर झाले का ते पहा.',
    },
    whenToUse: {
      en: 'Use whenever you buy stock or get a new bill from a supplier.',
      hi: 'नया माल खरीदने या सप्लायर से बिल मिलने पर उपयोग करें।',
      mr: 'नवीन माल खरेदी केल्यावर किंवा बिल मिळाल्यावर वापरा.',
    },
    route: '/portal/bills',
    routes: ['/portal/bills'],
    rolesAllowed: ['owner'],
    workflowGroup: 'portal',
    icon: 'upload',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['upload', 'bills', 'photo', 'camera', 'voice', 'बिल', 'फोटो'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 2,
    anchorId: 'tour-portal-bills',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Tap Upload to snap a bill photo and record a short voice note so your CA knows what you bought.',
      hi: 'खरीद बिल की फ़ोटो भेजें और चाहें तो छोटा वॉइस नोट भी जोड़ें ताकि सीए को बात साफ समझ आए।',
      mr: 'खरेदी बिलाचा फोटो पाठवा आणि हवे असल्यास छोटी व्हॉइस नोट जोडा म्हणजे सीएला माहिती कळेल.',
    },
    detail: {
      stepByStep: {
        en: [
          'Tap Upload Bill and pick or take a clear photo.',
          'Optionally record a voice note in your own language.',
          'Track status badges (Checking → Approved) right here.',
        ],
        hi: [
          'बिल भेजें दबाएं और साफ़ फ़ोटो चुनें।',
          'चाहें तो अपनी भाषा में छोटा वॉइस नोट रिकॉर्ड करें।',
          'बिल की स्थिति (जांच जारी → स्वीकृत) यहीं देखें।',
        ],
        mr: [
          'बिल पाठवा दाबून स्पष्ट फोटो निवडा.',
          'हवे असल्यास तुमच्या भाषेत छोटी व्हॉइस नोट रेकॉर्ड करा.',
          'बिलाची स्थिती (तपासणी सुरू → मंजूर) येथे पहा.',
        ],
      },
      willNotDo: {
        en: 'Never asks you to type GST numbers or HSN codes manually.',
        hi: 'आपसे हाथ से GST नंबर या HSN कोड भरने को नहीं कहता।',
        mr: 'तुम्हाला स्वतः GST क्रमांक किंवा HSN कोड भरायला सांगत नाही.',
      },
      relatedFeatureIds: ['portal-home', 'portal-tax-summary'],
    },
  },
  {
    id: 'portal-tax-summary',
    labels: { en: 'To Pay', hi: 'कितना टैक्स भरना है', mr: 'कर भरायचा आहे' },
    whatItDoes: {
      en: 'See how much GST cash to deposit this month and the due date countdown.',
      hi: 'इस महीने कितना टैक्स नकद जमा करना है और अंतिम तिथि देखें।',
      mr: 'या महिन्यात किती कर भरायचा आहे आणि अंतिम तारीख पहा.',
    },
    whenToUse: {
      en: 'Check before the 20th so you know the exact amount to pay.',
      hi: 'हर महीने 20 तारीख से पहले कर राशि जानने के लिए देखें।',
      mr: 'दर महिन्याच्या २० तारखेपूर्वी कर रक्कम पाहण्यासाठी.',
    },
    route: '/portal/tax-summary',
    routes: ['/portal/tax-summary'],
    rolesAllowed: ['owner'],
    workflowGroup: 'portal',
    icon: 'calculator',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['tax', 'pay', 'kitna', 'bharna', 'टैक्स', 'कर'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 3,
    anchorId: 'tour-portal-tax-summary',
    addedInVersion: '2026.11.29.2',
    tourSummary: {
      en: 'See "Kitna Tax Bharna Hai" in one clear number along with how many days are left before the due date.',
      hi: 'एक साफ संख्या में देखें कि इस महीने कितना टैक्स भरना है और आखिरी तारीख में कितने दिन बाकी हैं।',
      mr: 'या महिन्यात किती कर भरायचा आहे आणि अंतिम तारखेला किती दिवस बाकी आहेत ते एकाच ठिकाणी पहा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Open To Pay to view your cash amount prepared by your CA.',
          'Check how much was saved by your purchase bill credits.',
          'Pay only after confirming with your CA (portal interest is final).',
        ],
        hi: [
          'सीए द्वारा तैयार नकद राशि देखने के लिए टैक्स भरें खोलें।',
          'देखें कि खरीद बिलों से कितना टैक्स बचा।',
          'भुगतान करने से पहले अपने सीए से पुष्टि जरूर करें।',
        ],
        mr: [
          'सीएने तयार केलेली रक्कम पाहण्यासाठी कर भरा उघडा.',
          'खरेदी बिलांमुळे किती कर वाचला ते पहा.',
          'कर भरण्यापूर्वी तुमच्या सीएशी खात्री करा.',
        ],
      },
      willNotDo: {
        en: 'Never debits your bank account or files returns automatically.',
        hi: 'आपके बैंक खाते से पैसे नहीं काटता और न ही ऑटो-फाइल करता है।',
        mr: 'तुमच्या बँक खात्यातून पैसे कापत नाही किंवा ऑटो-फाइल करत नाही.',
      },
      relatedFeatureIds: ['portal-bills', 'portal-eway'],
    },
  },
  {
    id: 'portal-eway',
    labels: { en: 'Transport', hi: 'गाड़ी / ई-वे', mr: 'वाहतूक / ई-वे' },
    whatItDoes: {
      en: 'Enter vehicle number and distance for goods leaving your shop.',
      hi: 'दुकान से बाहर जाने वाले माल के लिए गाड़ी नंबर और दूरी दर्ज करें।',
      mr: 'दुकानातून बाहेर जाणाऱ्या मालासाठी गाडी क्रमांक आणि अंतर नोंदवा.',
    },
    whenToUse: {
      en: 'Use when your driver or transporter is ready to dispatch goods.',
      hi: 'जब माल भेजने के लिए गाड़ी तैयार हो तब यह विवरण भरें।',
      mr: 'माल पाठवण्यासाठी गाडी तयार असताना तपशील भरा.',
    },
    route: '/portal/eway',
    routes: ['/portal/eway'],
    rolesAllowed: ['owner'],
    workflowGroup: 'portal',
    icon: 'truck',
    status: 'live',
    prerequisites: [],
    searchKeywords: ['transport', 'vehicle', 'driver', 'eway', 'गाड़ी', 'वाहतूक'],
    requiresClientContext: false,
    minClicksFromHome: 1,
    tourOrder: 4,
    anchorId: 'tour-portal-eway',
    addedInVersion: '2026.11.29.2',
    tourSummary: {
      en: 'When goods leave your shop, just pick the bill, type the vehicle number and km distance, and tap Save.',
      hi: 'दुकान से माल निकलते समय बस बिल चुनें, गाड़ी नंबर और दूरी डालें और सेव दबाएं।',
      mr: 'दुकानातून माल पाठवताना बिल निवडा, गाडी क्रमांक व अंतर भरा आणि सेव्ह दाबा.',
    },
    detail: {
      stepByStep: {
        en: [
          'Select the invoice waiting for dispatch.',
          'Enter Vehicle Number (e.g. MH12AB1234) and distance in km.',
          'Tap Save so your CA can finalize the E-Way slip.',
        ],
        hi: [
          'भेजने के लिए तैयार बिल चुनें।',
          'गाड़ी नंबर (जैसे MH12AB1234) और दूरी (किमी) भरें।',
          'सेव दबाएं ताकि आपका सीए ई-वे पर्ची तैयार कर सके।',
        ],
        mr: [
          'पाठवण्यासाठी तयार असलेले बिल निवडा.',
          'गाडी क्रमांक (उदा. MH12AB1234) आणि अंतर (किमी) भरा.',
          'सेव्ह दाबा म्हणजे तुमचे सीए ई-वे पावती तयार करतील.',
        ],
      },
      willNotDo: {
        en: 'Never sends anything directly to the E-Way portal without your CA’s review.',
        hi: 'सीए की जांच के बिना सीधे ई-वे पोर्टल पर कुछ नहीं भेजता।',
        mr: 'सीएच्या तपासणीशिवाय थेट ई-वे पोर्टलवर काहीही पाठवत नाही.',
      },
      relatedFeatureIds: ['portal-home', 'portal-tax-summary'],
    },
  },

  // --- SYSTEM & AUTH (Hidden from workspace nav & tours) ---
  {
    id: 'system-public-auth',
    labels: { en: 'Authentication & Legal', hi: 'लॉगिन व नियम', mr: 'लॉगिन व अटी' },
    whatItDoes: {
      en: 'Public landing, login, signup, invite acceptance, and legal policy pages.',
      hi: 'लॉगिन, साइनअप, आमंत्रण और कानूनी नीति पृष्ठ।',
      mr: 'लॉगिन, साइनअप, निमंत्रण आणि कायदेशीर अटी.',
    },
    whenToUse: {
      en: 'Used during sign-in or onboarding.',
      hi: 'लॉगिन या अकाउंट बनाते समय।',
      mr: 'लॉगिन किंवा खाते तयार करताना.',
    },
    route: '/login',
    routes: [
      '/',
      '/login',
      '/signup',
      '/forgot-password',
      '/reset-password',
      '/invite/[token]',
      '/no-access',
      '/privacy',
      '/terms',
    ],
    rolesAllowed: ['admin', 'staff', 'intake', 'owner'],
    workflowGroup: 'system',
    icon: 'book-open',
    status: 'hidden',
    prerequisites: [],
    searchKeywords: ['login', 'signup', 'privacy', 'terms'],
    requiresClientContext: false,
    minClicksFromHome: 0,
    tourOrder: 99,
    anchorId: 'tour-system-auth',
    addedInVersion: '2026.11.29.1',
    tourSummary: {
      en: 'Sign in and account onboarding screens.',
      hi: 'लॉगिन और अकाउंट स्क्रीन।',
      mr: 'लॉगिन आणि खाते स्क्रीन.',
    },
    detail: {
      stepByStep: {
        en: ['Sign in with email or invite link.'],
        hi: ['ईमेल या आमंत्रण लिंक से लॉगिन करें।'],
        mr: ['ईमेल किंवा निमंत्रण लिंकने लॉगिन करा.'],
      },
      willNotDo: {
        en: 'Never exposes firm data before authentication.',
        hi: 'लॉगिन से पहले कोई डेटा नहीं दिखाता।',
        mr: 'लॉगिनपूर्वी कोणताही डेटा दाखवत नाही.',
      },
      relatedFeatureIds: [],
    },
  },
] as const;

// Validate registry at module load so invalid metadata fails immediately
z.array(FeatureRegistryEntrySchema).parse(FEATURE_REGISTRY);

// =============================================================================
// 4. Registry Helper Functions
// =============================================================================

export interface ClientPrerequisiteContext {
  hasClient?: boolean;
  billsCount?: number;
  reviewedBillsCount?: number;
  gstr2bCount?: number;
  hasReconciledRun?: boolean;
  salesCount?: number;
}

export function getAllFeatures(options?: { includeHidden?: boolean }): FeatureRegistryEntry[] {
  if (options?.includeHidden) {
    return [...FEATURE_REGISTRY];
  }
  return FEATURE_REGISTRY.filter((f) => f.status !== 'hidden');
}

export function visibleFor(
  role: FeatureRole,
  options?: { includeHidden?: boolean }
): FeatureRegistryEntry[] {
  return getAllFeatures(options).filter((entry) => entry.rolesAllowed.includes(role));
}

export function groupedByWorkflow(
  role?: FeatureRole
): Array<{
  group: FeatureWorkflowGroup;
  labels: LocalizedText;
  items: FeatureRegistryEntry[];
}> {
  const entries = role ? visibleFor(role) : getAllFeatures();
  const order: FeatureWorkflowGroup[] =
    role === 'owner' ? ['portal'] : [...ACCOUNTANT_WORKFLOW_ORDER];

  const grouped: Array<{
    group: FeatureWorkflowGroup;
    labels: LocalizedText;
    items: FeatureRegistryEntry[];
  }> = [];

  for (const group of order) {
    const items = entries.filter((item) => item.workflowGroup === group);
    if (items.length > 0) {
      grouped.push({
        group,
        labels: WORKFLOW_GROUP_LABELS[group],
        items,
      });
    }
  }

  return grouped;
}

export function prerequisitesMet(
  featureId: string,
  clientContext: ClientPrerequisiteContext
): {
  met: boolean;
  missing: FeaturePrerequisite[];
} {
  const entry = FEATURE_REGISTRY.find((f) => f.id === featureId);
  if (!entry || entry.prerequisites.length === 0) {
    return { met: true, missing: [] };
  }

  const missing: FeaturePrerequisite[] = [];

  for (const req of entry.prerequisites) {
    let ok = false;
    switch (req.checkKey) {
      case 'has_client':
        ok = Boolean(clientContext.hasClient);
        break;
      case 'has_bills':
        ok = (clientContext.billsCount ?? 0) > 0;
        break;
      case 'has_reviewed_bills':
        ok = (clientContext.reviewedBillsCount ?? 0) > 0;
        break;
      case 'has_gstr2b':
        ok = (clientContext.gstr2bCount ?? 0) > 0;
        break;
      case 'has_reconciled':
        ok = Boolean(clientContext.hasReconciledRun);
        break;
      case 'has_sales':
        ok = (clientContext.salesCount ?? 0) > 0;
        break;
    }
    if (!ok) {
      missing.push(req);
    }
  }

  return { met: missing.length === 0, missing };
}

export function findFeatureByRoute(pathname: string): FeatureRegistryEntry | null {
  const cleanPath = pathname.split('?')[0].replace(/\/+$/, '') || '/';

  for (const entry of FEATURE_REGISTRY) {
    if (entry.routes.includes(cleanPath)) {
      return entry;
    }
  }

  for (const entry of FEATURE_REGISTRY) {
    for (const pattern of entry.routes) {
      if (!pattern.includes('[')) continue;
      const regexStr =
        '^' +
        pattern
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/\\\[[^\]]+\\\]/g, '[^/]+') +
        '$';
      if (new RegExp(regexStr).test(cleanPath)) {
        return entry;
      }
    }
  }

  return null;
}

export function resolveFeatureRoute(
  entry: FeatureRegistryEntry,
  clientId?: string | null
): string {
  if (!entry.route.includes('[id]')) {
    return entry.route;
  }
  if (clientId) {
    return entry.route.replace('[id]', encodeURIComponent(clientId));
  }
  return '/app/clients';
}

export function searchFeatures(
  query: string,
  role?: FeatureRole
): FeatureRegistryEntry[] {
  const entries = role ? visibleFor(role) : getAllFeatures();
  const q = query.trim().toLowerCase();
  if (!q) return entries;

  return entries.filter((entry) => {
    const haystack = [
      entry.labels.en,
      entry.labels.hi,
      entry.labels.mr,
      entry.whatItDoes.en,
      entry.whatItDoes.hi,
      entry.whatItDoes.mr,
      entry.route,
      ...entry.searchKeywords,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
