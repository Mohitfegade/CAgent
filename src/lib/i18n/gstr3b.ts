import type { SupportedLanguage } from './types';
import type { Gstr3bDiffCategory, Gstr3bRunStatus } from '@/lib/gstr3b/types';

export interface Gstr3bTranslations {
  languageName: {
    en: string;
    hi: string;
    mr: string;
  };
  statuses: Record<Gstr3bRunStatus, string>;
  diffCategories: Record<Gstr3bDiffCategory, string>;
  accountant: {
    pageTitle: string;
    pageSubtitle: string;
    backToClients: string;
    periodLabel: string;
    computeButton: string;
    computingButton: string;
    importPortalButton: string;
    runVersionLabel: string;
    lastUpdatedLabel: string;
    noRunTitle: string;
    noRunBody: string;
    tabs: {
      computedVsPortal: string;
      itcUtilization: string;
      paymentPlan: string;
      blockers: string;
    };
    locks: {
      table31LockedTitle: string;
      table31LockedBody: string;
      table4AutoTitle: string;
      table4AutoConfirmed: string;
      table4AutoUnconfirmed: string;
      table4AutoEditable: string;
    };
    importModal: {
      title: string;
      subtitle: string;
      adapterHint: string;
      uploadFileLabel: string;
      pasteJsonLabel: string;
      pasteJsonPlaceholder: string;
      invalidJsonError: string;
      importError: string;
      importSuccess: string;
      cancel: string;
      submit: string;
      submitting: string;
    };
    tab1: {
      noPortalImportTitle: string;
      noPortalImportBody: string;
      table31Heading: string;
      table32Heading: string;
      table4Heading: string;
      diffsHeading: string;
      noDiffsBanner: string;
      unresolvedCount: string;
      resolvedCount: string;
      colTableRef: string;
      colParticulars: string;
      colTaxable: string;
      colIgst: string;
      colCgst: string;
      colSgst: string;
      colCess: string;
      colOurPaise: string;
      colPortalPaise: string;
      colDelta: string;
      colCategory: string;
      colExplanation: string;
      colAction: string;
      ourLabel: string;
      portalLabel: string;
      deltaLabel: string;
      posCol: string;
      unregTaxableCol: string;
      unregIgstCol: string;
      compTaxableCol: string;
      compIgstCol: string;
      uinTaxableCol: string;
      uinIgstCol: string;
      noTable32Rows: string;
      resolveButton: string;
      resolvedBadge: string;
      resolutionNoteLabel: string;
      resolutionNotePlaceholder: string;
      saveResolution: string;
      savingResolution: string;
      cancelResolution: string;
      rows: {
        outwardTaxable31a: string;
        zeroRated31b: string;
        nilExempt31c: string;
        inwardRcm31d: string;
        nonGst31e: string;
        itc4A1ImportGoods: string;
        itc4A2ImportServices: string;
        itc4A3InwardRcm: string;
        itc4A4Isd: string;
        itc4A5AllOther: string;
        itc4B1Rule38_42_43: string;
        itc4B2Others: string;
        itc4CNet: string;
        itc4D1Sec17_5: string;
        itc4D2Others: string;
      };
    };
    tab2: {
      breakdownTitle: string;
      itcAtRiskTitle: string;
      itcAtRiskSubtitle: string;
      acceptedInvoices: string;
      pendingInvoices: string;
      rejectedInvoices: string;
      pendingExcludedLabel: string;
      rejectedExcludedLabel: string;
      ineligibleLabel: string;
      setoffTitle: string;
      setoffRuleSummary: string;
      noCrossUseBadge: string;
      colHead: string;
      colGrossLiability: string;
      colPaidIgst: string;
      colPaidCgst: string;
      colPaidSgst: string;
      colPaidCess: string;
      colRcmCash: string;
      colCashPayable: string;
      creditSummaryTitle: string;
      openingCredit: string;
      utilizedCredit: string;
      closingCredit: string;
    };
    tab3: {
      cashPayableTitle: string;
      cashPayableSubtitle: string;
      rcmCashNote: string;
      estimateCardTitle: string;
      estimateBadge: string;
      portalValueFinalNote: string;
      daysLateLabel: string;
      nilReturnYes: string;
      nilReturnNo: string;
      estimatedInterestLabel: string;
      estimatedLateFeeLabel: string;
      totalEstimatedChargesLabel: string;
      pmt06TableTitle: string;
      colChallanHead: string;
      colTaxCash: string;
      colEstInterest: string;
      colEstLateFee: string;
      colTotalChallan: string;
      totalRowLabel: string;
      actionsTitle: string;
      downloadWorkingsCsv: string;
      downloadWorkingsHtml: string;
      downloadPmt06Sheet: string;
      copyWhatsapp: string;
      openWhatsapp: string;
      whatsappCopied: string;
      whatsappTemplate: string;
    };
    tab4: {
      blockingTitle: string;
      warningsTitle: string;
      noBlocking: string;
      noWarnings: string;
      blockingBadge: string;
      warningBadge: string;
      markReadyTitle: string;
      markReadyBody: string;
      markReadyBlockedHint: string;
      markReadyButton: string;
      markingReadyButton: string;
      markReadySuccess: string;
      markFiledButton: string;
      alreadyReadyBadge: string;
      alreadyFiledBadge: string;
    };
  };
  portal: {
    pageTitle: string;
    pageSubtitle: string;
    languageLabel: string;
    primaryCardTitle: string;
    primaryCardSubtitle: string;
    periodLabel: string;
    totalCashToDepositLabel: string;
    dueDateLabel: string;
    daysLeftText: string;
    dueTodayText: string;
    overdueDaysText: string;
    splitHeading: string;
    grossTaxLabel: string;
    grossTaxHelp: string;
    paidViaCreditsLabel: string;
    paidViaCreditsHelp: string;
    cashToPayLabel: string;
    cashToPayHelp: string;
    rcmNote: string;
    pendingBillsWarningTitle: string;
    pendingBillsWarningBody: string;
    estimateDisclaimerTitle: string;
    estimateDisclaimerBody: string;
    statusLabel: string;
    statusPlain: Record<Gstr3bRunStatus, string>;
    emptyTitle: string;
    emptyBody: string;
  };
}

export const gstr3bEn: Gstr3bTranslations = {
  languageName: {
    en: 'English',
    hi: 'हिन्दी',
    mr: 'मराठी',
  },
  statuses: {
    draft: 'Draft Computed',
    imported: 'Portal JSON Imported',
    diff_review: 'Diff Review Needed',
    ready_to_file: 'Ready to File (Manual)',
    filed_manually: 'Filed Manually',
  },
  diffCategories: {
    missing_in_gstr1: 'Missing in GSTR-1 / 1A',
    ims_action_differs: 'IMS Action Differs',
    period_shift: 'Period Shift',
    rounding: 'Rounding Difference',
    rcm_mismatch: 'RCM Mismatch',
    unknown: 'Needs Investigation',
  },
  accountant: {
    pageTitle: 'GSTR-3B Pre-Filing Check & PMT-06',
    pageSubtitle:
      'Compare our computed workings against auto-populated GST portal values, inspect ITC set-off, and generate the PMT-06 payment plan.',
    backToClients: '← Back to clients',
    periodLabel: 'Return Period',
    computeButton: 'Compute / Refresh Workings',
    computingButton: 'Computing...',
    importPortalButton: 'Import Portal JSON',
    runVersionLabel: 'Run v{version}',
    lastUpdatedLabel: 'Updated {date}',
    noRunTitle: 'No GSTR-3B workings computed for {period} yet',
    noRunBody:
      'Run the deterministic computation for this period to view Table 3.1, Table 3.2, Table 4, ITC set-off, and PMT-06 payment amounts.',
    tabs: {
      computedVsPortal: 'Computed vs Portal',
      itcUtilization: 'ITC Utilization',
      paymentPlan: 'Payment Plan (PMT-06)',
      blockers: 'Blockers',
    },
    locks: {
      table31LockedTitle: 'Tables 3.1 & 3.2 Locked on Portal',
      table31LockedBody:
        'Auto-populated from GSTR-1 / IFF and non-editable in GSTR-3B. Any outward supply correction requires filing Form GSTR-1A prior to GSTR-3B.',
      table4AutoTitle: 'Table 4 Auto-Populated from IMS / GSTR-2B',
      table4AutoConfirmed:
        'Portal manual edits in Table 4 are confirmed removed — changes must flow through IMS actions.',
      table4AutoUnconfirmed:
        'Table 4 auto-populates from GSTR-2B / IMS actions (manual edit removal status: unconfirmed — verify against current GSTN advisory).',
      table4AutoEditable:
        'Table 4 auto-populates from GSTR-2B / IMS actions; review portal advisory before manual adjustments.',
    },
    importModal: {
      title: 'Import Auto-Populated GSTR-3B Portal JSON',
      subtitle:
        'Upload or paste the GSTR-3B JSON summary downloaded manually from gst.gov.in to compare every Table 3.1, 3.2, and Table 4 cell.',
      adapterHint: 'Expected GSTN adapter version: {version}. Required keys: {keys}.',
      uploadFileLabel: 'Upload Portal JSON File (.json)',
      pasteJsonLabel: 'Or Paste Portal JSON Payload',
      pasteJsonPlaceholder: '{ "gstin": "27...", "ret_period": "112026", "sup_details": { ... }, "itc_elg": { ... } }',
      invalidJsonError: 'Invalid JSON syntax. Please check the pasted text or uploaded file.',
      importError: 'Could not import portal JSON. Please verify the file structure and try again.',
      importSuccess: 'Portal JSON imported and cell-by-cell comparison updated.',
      cancel: 'Cancel',
      submit: 'Import & Compare',
      submitting: 'Importing...',
    },
    tab1: {
      noPortalImportTitle: 'Portal JSON not imported yet for {period}',
      noPortalImportBody:
        'Our computed Table 3.1, 3.2, and Table 4 figures are shown below. Import the portal JSON to run a cell-by-cell diff check.',
      table31Heading: 'Table 3.1 — Outward Supplies & Inward Supplies Liable to Reverse Charge',
      table32Heading: 'Table 3.2 — Inter-State Supplies to Unregistered / Composition / UIN',
      table4Heading: 'Table 4 — Eligible ITC, Reversals & Ineligible ITC',
      diffsHeading: 'Computed vs Portal Cell Differences',
      noDiffsBanner: 'All compared cells match within zero-paise tolerance (no differences found).',
      unresolvedCount: '{count} Unresolved',
      resolvedCount: '{count} Resolved',
      colTableRef: 'Table Ref',
      colParticulars: 'Particulars',
      colTaxable: 'Taxable Value',
      colIgst: 'IGST',
      colCgst: 'CGST',
      colSgst: 'SGST',
      colCess: 'Cess',
      colOurPaise: 'Our Computed',
      colPortalPaise: 'Portal Value',
      colDelta: 'Diff (Our - Portal)',
      colCategory: 'Category',
      colExplanation: 'Explanation Code',
      colAction: 'Action',
      ourLabel: 'Ours',
      portalLabel: 'Portal',
      deltaLabel: 'Diff',
      posCol: 'Place of Supply',
      unregTaxableCol: 'Unreg. Taxable',
      unregIgstCol: 'Unreg. IGST',
      compTaxableCol: 'Comp. Taxable',
      compIgstCol: 'Comp. IGST',
      uinTaxableCol: 'UIN Taxable',
      uinIgstCol: 'UIN IGST',
      noTable32Rows: 'No Table 3.2 inter-state unregistered/composition/UIN supplies in this period.',
      resolveButton: 'Resolve Diff',
      resolvedBadge: 'Resolved',
      resolutionNoteLabel: 'CA Resolution Note',
      resolutionNotePlaceholder: 'e.g. GSTR-1A filed / supplier missed IFF cutoff, accepted for this cycle',
      saveResolution: 'Confirm Resolution',
      savingResolution: 'Saving...',
      cancelResolution: 'Cancel',
      rows: {
        outwardTaxable31a: '3.1(a) Outward taxable supplies (other than zero/nil/exempt)',
        zeroRated31b: '3.1(b) Outward taxable supplies (zero rated)',
        nilExempt31c: '3.1(c) Other outward supplies (Nil rated, exempted)',
        inwardRcm31d: '3.1(d) Inward supplies (liable to reverse charge)',
        nonGst31e: '3.1(e) Non-GST outward supplies',
        itc4A1ImportGoods: '4(A)(1) Import of goods',
        itc4A2ImportServices: '4(A)(2) Import of services',
        itc4A3InwardRcm: '4(A)(3) Inward supplies liable to reverse charge',
        itc4A4Isd: '4(A)(4) Inward supplies from ISD',
        itc4A5AllOther: '4(A)(5) All other ITC',
        itc4B1Rule38_42_43: '4(B)(1) Reversed as per Rules 38, 42 & 43',
        itc4B2Others: '4(B)(2) Others reversed',
        itc4CNet: '4(C) Net ITC Available = 4(A) - 4(B)',
        itc4D1Sec17_5: '4(D)(1) Ineligible ITC u/s 17(5)',
        itc4D2Others: '4(D)(2) Other ineligible / Sec 16(4) restricted ITC',
      },
    },
    tab2: {
      breakdownTitle: 'Table 4(A) / 4(B) / 4(C) / 4(D) ITC Breakdown',
      itcAtRiskTitle: 'ITC at Risk (IMS Pending / Rejected & Ineligible)',
      itcAtRiskSubtitle:
        'Pending and Rejected IMS invoices are excluded from Table 4(A) until accepted on the IMS dashboard.',
      acceptedInvoices: 'Accepted IMS Invoices',
      pendingInvoices: 'Pending IMS Invoices',
      rejectedInvoices: 'Rejected IMS Invoices',
      pendingExcludedLabel: 'Pending ITC Excluded from 4(A)',
      rejectedExcludedLabel: 'Rejected ITC Excluded from 4(A)',
      ineligibleLabel: 'Ineligible ITC in 4(D)',
      setoffTitle: 'ITC Set-Off Order Allocation Matrix',
      setoffRuleSummary:
        'Order: IGST credit → IGST, CGST, SGST; CGST credit → CGST, IGST; SGST credit → SGST, IGST.',
      noCrossUseBadge: 'Zero CGST ↔ SGST cross-use',
      colHead: 'Liability Head',
      colGrossLiability: 'Gross Liability',
      colPaidIgst: 'Via IGST Credit',
      colPaidCgst: 'Via CGST Credit',
      colPaidSgst: 'Via SGST Credit',
      colPaidCess: 'Via Cess Credit',
      colRcmCash: 'Mandatory RCM Cash',
      colCashPayable: 'Net Cash Tax',
      creditSummaryTitle: 'Electronic Credit Ledger Summary',
      openingCredit: 'Opening Available ITC (4C)',
      utilizedCredit: 'Utilized ITC',
      closingCredit: 'Closing Carry-Forward ITC',
    },
    tab3: {
      cashPayableTitle: 'Cash Tax Payable by Head (incl. Mandatory RCM Cash)',
      cashPayableSubtitle:
        'Reverse charge liability u/s 9(3)/9(4) cannot be offset using ITC and must be paid in cash.',
      rcmCashNote: 'Includes mandatory RCM cash',
      estimateCardTitle: 'Estimated Interest & Late Fee (Portal Value Is Final)',
      estimateBadge: 'Estimate Only — Portal Value Final',
      portalValueFinalNote:
        'System-computed interest (Table 5.1) and late fee on the GST portal govern at filing time. Treat these figures as indicative only.',
      daysLateLabel: '{days} day(s) past due date',
      nilReturnYes: 'Nil Return',
      nilReturnNo: 'Non-Nil Return',
      estimatedInterestLabel: 'Estimated Interest (Sec 50)',
      estimatedLateFeeLabel: 'Estimated Late Fee (Sec 47)',
      totalEstimatedChargesLabel: 'Total Estimated Interest + Late Fee',
      pmt06TableTitle: 'PMT-06 Challan Payment Summary',
      colChallanHead: 'Major Head',
      colTaxCash: 'Tax (Cash)',
      colEstInterest: 'Est. Interest',
      colEstLateFee: 'Est. Late Fee',
      colTotalChallan: 'Total PMT-06 Cash',
      totalRowLabel: 'Total PMT-06 Challan',
      actionsTitle: 'Workings Export & Owner Reminder',
      downloadWorkingsCsv: 'Download Workings CSV',
      downloadWorkingsHtml: 'Download Workings HTML',
      downloadPmt06Sheet: 'Download PMT-06 Sheet',
      copyWhatsapp: 'Copy WhatsApp Owner Reminder',
      openWhatsapp: 'Open WhatsApp',
      whatsappCopied: 'Owner reminder copied to clipboard',
      whatsappTemplate:
        'Namaste {clientName}, for GST period {period}, your estimated GST cash payment (PMT-06) is {totalCash} (due by {dueDate}). Please arrange funds and confirm so we can complete filing. - {firmName}',
    },
    tab4: {
      blockingTitle: 'Blocking Checks (Must Clear Before Marking Ready)',
      warningsTitle: 'Advisory Warnings',
      noBlocking: 'No blocking flags detected.',
      noWarnings: 'No warnings for this period.',
      blockingBadge: 'Blocking',
      warningBadge: 'Warning',
      markReadyTitle: 'Pre-Filing Sign-Off',
      markReadyBody:
        'GST Saathi never files GSTR-3B automatically or exports fileable GSTR-3B JSON. Once all blocking flags and diffs are resolved, mark ready for manual portal filing.',
      markReadyBlockedHint:
        'Disabled: resolve all {diffs} unresolved diff(s) and clear {blockers} blocking flag(s) first.',
      markReadyButton: 'Mark Ready to File (Manual)',
      markingReadyButton: 'Updating...',
      markReadySuccess: 'Marked as Ready to File (Manual).',
      markFiledButton: 'Mark Filed Manually',
      alreadyReadyBadge: 'Ready for Manual Portal Filing',
      alreadyFiledBadge: 'Filed Manually',
    },
  },
  portal: {
    pageTitle: 'Monthly GST Payment Summary',
    pageSubtitle: 'Simple view of how much tax to pay for your shop this month.',
    languageLabel: 'Language',
    primaryCardTitle: 'Kitna Tax Bharna Hai — How Much Tax to Pay',
    primaryCardSubtitle: 'Cash to deposit in bank / GST challan',
    periodLabel: 'Month / Period',
    totalCashToDepositLabel: 'Total Cash to Pay',
    dueDateLabel: 'Last Date to Pay: {date}',
    daysLeftText: '{days} days left',
    dueTodayText: 'Due today',
    overdueDaysText: '{days} days overdue',
    splitHeading: 'Simple Calculation',
    grossTaxLabel: '1. Total GST on your sales',
    grossTaxHelp: 'Tax collected on sales bills + reverse-charge bills.',
    paidViaCreditsLabel: '2. Paid using purchase bill credits',
    paidViaCreditsHelp: 'Saved automatically from your confirmed supplier purchase bills.',
    cashToPayLabel: '3. Cash to deposit via challan',
    cashToPayHelp: 'Remaining amount to pay in bank / UPI / netbanking.',
    rcmNote: 'Includes {amount} mandatory cash tax on reverse-charge bills.',
    pendingBillsWarningTitle: '{count} purchase bill(s) waiting for supplier confirmation',
    pendingBillsWarningBody:
      'About {amount} of bill credit is currently on hold. Your accountant is reviewing this before filing.',
    estimateDisclaimerTitle: 'Estimate Only — No Auto-Filing',
    estimateDisclaimerBody:
      'Any late fee or interest shown is only an estimate. The government GST portal calculates the final exact amount when your accountant files manually.',
    statusLabel: 'Status',
    statusPlain: {
      draft: 'Accountant is checking your bills',
      imported: 'Matching with government portal',
      diff_review: 'Accountant reviewing bill differences',
      ready_to_file: 'Ready for payment & manual filing',
      filed_manually: 'Filed for this month',
    },
    emptyTitle: 'Tax summary not ready yet',
    emptyBody:
      'Your accountant has not prepared this month’s tax summary yet. Check back soon or contact your CA.',
  },
};

export const gstr3bHi: Gstr3bTranslations = {
  languageName: {
    en: 'English',
    hi: 'हिन्दी',
    mr: 'मराठी',
  },
  statuses: {
    draft: 'ड्राफ्ट तैयार',
    imported: 'पोर्टल JSON आयातित',
    diff_review: 'अंतर समीक्षा बाकी',
    ready_to_file: 'फाइलिंग के लिए तैयार (मैनुअल)',
    filed_manually: 'मैनुअल फाइल हो गया',
  },
  diffCategories: {
    missing_in_gstr1: 'GSTR-1 / 1A में छूटा हुआ',
    ims_action_differs: 'IMS कार्रवाई अलग है',
    period_shift: 'अवधि अंतर (Period Shift)',
    rounding: 'राउंडिंग अंतर',
    rcm_mismatch: 'RCM मिलान अंतर',
    unknown: 'जांच आवश्यक',
  },
  accountant: {
    pageTitle: 'GSTR-3B प्री-फाइलिंग जांच और PMT-06',
    pageSubtitle:
      'हमारे गणना किए गए आंकड़ों की तुलना पोर्टल के ऑटो-पॉपुलेटेड डेटा से करें, ITC सेट-ऑफ जांचें और PMT-06 भुगतान योजना बनाएं।',
    backToClients: '← क्लाइंट्स पर वापस जाएं',
    periodLabel: 'रिटर्न अवधि',
    computeButton: 'गणना / रिफ्रेश करें',
    computingButton: 'गणना हो रही है...',
    importPortalButton: 'पोर्टल JSON आयात करें',
    runVersionLabel: 'रन v{version}',
    lastUpdatedLabel: 'अपडेट: {date}',
    noRunTitle: '{period} के लिए अभी कोई GSTR-3B गणना नहीं हुई है',
    noRunBody:
      'Table 3.1, Table 3.2, Table 4, ITC सेट-ऑफ और PMT-06 भुगतान राशि देखने के लिए गणना चलाएं।',
    tabs: {
      computedVsPortal: 'गणना बनाम पोर्टल',
      itcUtilization: 'ITC उपयोग',
      paymentPlan: 'भुगतान योजना (PMT-06)',
      blockers: 'ब्लॉकर्स',
    },
    locks: {
      table31LockedTitle: 'Table 3.1 और 3.2 पोर्टल पर लॉक हैं',
      table31LockedBody:
        'ये GSTR-1 / IFF से ऑटो-भरे जाते हैं और GSTR-3B में बदले नहीं जा सकते। किसी भी सुधार के लिए GSTR-3B से पहले Form GSTR-1A भरना जरूरी है।',
      table4AutoTitle: 'Table 4 IMS / GSTR-2B से ऑटो-भरा जाता है',
      table4AutoConfirmed:
        'Table 4 में मैनुअल बदलाव बंद होने की पुष्टि हो चुकी है — बदलाव केवल IMS कार्रवाई से होंगे।',
      table4AutoUnconfirmed:
        'Table 4 GSTR-2B / IMS कार्रवाई से ऑटो-भरता है (मैनुअल एडिट हटने की स्थिति: unconfirmed — वर्तमान GSTN एडवाइजरी से जांचें)।',
      table4AutoEditable:
        'Table 4 GSTR-2B / IMS कार्रवाई से ऑटो-भरता है; मैनुअल बदलाव से पहले पोर्टल नियम जांचें।',
    },
    importModal: {
      title: 'ऑटो-पॉपुलेटेड GSTR-3B पोर्टल JSON आयात करें',
      subtitle:
        'gst.gov.in से डाउनलोड की गई GSTR-3B JSON फाइल अपलोड करें या पेस्ट करें ताकि Table 3.1, 3.2 और Table 4 के हर सेल की तुलना हो सके।',
      adapterHint: 'अपेक्षित GSTN एडॉप्टर संस्करण: {version}। जरूरी कुंजियां: {keys}।',
      uploadFileLabel: 'पोर्टल JSON फाइल अपलोड करें (.json)',
      pasteJsonLabel: 'या पोर्टल JSON यहां पेस्ट करें',
      pasteJsonPlaceholder: '{ "gstin": "27...", "ret_period": "112026", "sup_details": { ... }, "itc_elg": { ... } }',
      invalidJsonError: 'JSON फॉर्मेट गलत है। कृपया फाइल या पेस्ट किया गया टेक्स्ट जांचें।',
      importError: 'पोर्टल JSON आयात नहीं हो सका। कृपया फाइल संरचना जांचें।',
      importSuccess: 'पोर्टल JSON आयात हो गया और सेल-दर-सेल अंतर अपडेट हो गए।',
      cancel: 'रद्द करें',
      submit: 'आयात करें और तुलना करें',
      submitting: 'आयात हो रहा है...',
    },
    tab1: {
      noPortalImportTitle: '{period} के लिए अभी पोर्टल JSON आयात नहीं हुआ है',
      noPortalImportBody:
        'नीचे हमारी गणना की गई Table 3.1, 3.2 और Table 4 की राशि दिख रही है। अंतर जांचने के लिए पोर्टल JSON आयात करें।',
      table31Heading: 'Table 3.1 — बिक्री एवं रिवर्स चार्ज (RCM) सप्लाई',
      table32Heading: 'Table 3.2 — अपंजीकृत / कंपोजीशन / UIN को अंतर-राज्य सप्लाई',
      table4Heading: 'Table 4 — पात्र ITC, रिवर्सल और अपात्र ITC',
      diffsHeading: 'गणना बनाम पोर्टल सेल अंतर',
      noDiffsBanner: 'सभी तुलना किए गए सेल शून्य-पैसे अंतर के साथ मेल खाते हैं।',
      unresolvedCount: '{count} अनसुलझे',
      resolvedCount: '{count} सुलझे हुए',
      colTableRef: 'टेबल संदर्भ',
      colParticulars: 'विवरण',
      colTaxable: 'कर योग्य मूल्य',
      colIgst: 'IGST',
      colCgst: 'CGST',
      colSgst: 'SGST',
      colCess: 'सेस',
      colOurPaise: 'हमारी गणना',
      colPortalPaise: 'पोर्टल मान',
      colDelta: 'अंतर (हम - पोर्टल)',
      colCategory: 'श्रेणी',
      colExplanation: 'कोड',
      colAction: 'कार्रवाई',
      ourLabel: 'हमारा',
      portalLabel: 'पोर्टल',
      deltaLabel: 'अंतर',
      posCol: 'सप्लाई का स्थान',
      unregTaxableCol: 'अपंजीकृत करयोग्य',
      unregIgstCol: 'अपंजीकृत IGST',
      compTaxableCol: 'कंपोजीशन करयोग्य',
      compIgstCol: 'कंपोजीशन IGST',
      uinTaxableCol: 'UIN करयोग्य',
      uinIgstCol: 'UIN IGST',
      noTable32Rows: 'इस अवधि में Table 3.2 की कोई अंतर-राज्य सप्लाई नहीं है।',
      resolveButton: 'अंतर सुलझाएं',
      resolvedBadge: 'सुलझा हुआ',
      resolutionNoteLabel: 'CA समाधान नोट',
      resolutionNotePlaceholder: 'उदा. GSTR-1A फाइल किया / सप्लायर ने समय सीमा छोड़ी, इस माह स्वीकृत',
      saveResolution: 'समाधान सहेजें',
      savingResolution: 'सहेजा जा रहा है...',
      cancelResolution: 'रद्द करें',
      rows: {
        outwardTaxable31a: '3.1(a) कर योग्य बिक्री (zero/nil/exempt को छोड़कर)',
        zeroRated31b: '3.1(b) जीरो-रेटेड सप्लाई',
        nilExempt31c: '3.1(c) शून्य-दर / कर-मुक्त सप्लाई',
        inwardRcm31d: '3.1(d) रिवर्स चार्ज (RCM) आवक सप्लाई',
        nonGst31e: '3.1(e) नॉन-GST सप्लाई',
        itc4A1ImportGoods: '4(A)(1) माल आयात',
        itc4A2ImportServices: '4(A)(2) सेवा आयात',
        itc4A3InwardRcm: '4(A)(3) रिवर्स चार्ज आवक सप्लाई',
        itc4A4Isd: '4(A)(4) ISD से आवक सप्लाई',
        itc4A5AllOther: '4(A)(5) अन्य सभी ITC',
        itc4B1Rule38_42_43: '4(B)(1) नियम 38, 42 व 43 के तहत रिवर्सल',
        itc4B2Others: '4(B)(2) अन्य रिवर्सल',
        itc4CNet: '4(C) शुद्ध उपलब्ध ITC = 4(A) - 4(B)',
        itc4D1Sec17_5: '4(D)(1) धारा 17(5) अपात्र ITC',
        itc4D2Others: '4(D)(2) अन्य अपात्र / धारा 16(4) प्रतिबंधित ITC',
      },
    },
    tab2: {
      breakdownTitle: 'Table 4(A) / 4(B) / 4(C) / 4(D) ITC विवरण',
      itcAtRiskTitle: 'जोखिम में ITC (IMS पेंडिंग / रिजेक्टेड व अपात्र)',
      itcAtRiskSubtitle:
        'IMS पर पेंडिंग और रिजेक्टेड बिल Table 4(A) से बाहर रखे गए हैं जब तक उन्हें स्वीकार न किया जाए।',
      acceptedInvoices: 'स्वीकृत IMS बिल',
      pendingInvoices: 'पेंडिंग IMS बिल',
      rejectedInvoices: 'रिजेक्टेड IMS बिल',
      pendingExcludedLabel: '4(A) से बाहर पेंडिंग ITC',
      rejectedExcludedLabel: '4(A) से बाहर रिजेक्टेड ITC',
      ineligibleLabel: '4(D) अपात्र ITC',
      setoffTitle: 'ITC सेट-ऑफ क्रम आवंटन तालिका',
      setoffRuleSummary:
        'क्रम: IGST क्रेडिट → IGST, CGST, SGST; CGST क्रेडिट → CGST, IGST; SGST क्रेडिट → SGST, IGST।',
      noCrossUseBadge: 'CGST ↔ SGST क्रॉस-उपयोग शून्य',
      colHead: 'टैक्स मद',
      colGrossLiability: 'कुल देनदारी',
      colPaidIgst: 'IGST क्रेडिट से',
      colPaidCgst: 'CGST क्रेडिट से',
      colPaidSgst: 'SGST क्रेडिट से',
      colPaidCess: 'Cess क्रेडिट से',
      colRcmCash: 'अनिवार्य RCM नकद',
      colCashPayable: 'शुद्ध नकद टैक्स',
      creditSummaryTitle: 'इलेक्ट्रॉनिक क्रेडिट लेजर सारांश',
      openingCredit: 'उपलब्ध ITC (4C)',
      utilizedCredit: 'उपयोग किया गया ITC',
      closingCredit: 'शेष कैरी-फॉरवर्ड ITC',
    },
    tab3: {
      cashPayableTitle: 'मद-वार नकद टैक्स देय (अनिवार्य RCM नकद सहित)',
      cashPayableSubtitle:
        'धारा 9(3)/9(4) के तहत RCM देनदारी ITC से नहीं चुकाई जा सकती — नकद जमा अनिवार्य है।',
      rcmCashNote: 'अनिवार्य RCM नकद शामिल',
      estimateCardTitle: 'अनुमानित ब्याज और लेट फीस (पोर्टल मान अंतिम है)',
      estimateBadge: 'केवल अनुमान — पोर्टल मान अंतिम',
      portalValueFinalNote:
        'फाइलिंग के समय GST पोर्टल द्वारा गणना किया गया ब्याज (Table 5.1) और लेट फीस ही अंतिम होगा।',
      daysLateLabel: 'देय तिथि से {days} दिन देरी',
      nilReturnYes: 'निल रिटर्न',
      nilReturnNo: 'सामान्य (नॉन-निल) रिटर्न',
      estimatedInterestLabel: 'अनुमानित ब्याज (धारा 50)',
      estimatedLateFeeLabel: 'अनुमानित लेट फीस (धारा 47)',
      totalEstimatedChargesLabel: 'कुल अनुमानित ब्याज + लेट फीस',
      pmt06TableTitle: 'PMT-06 चालान भुगतान सारांश',
      colChallanHead: 'प्रमुख मद',
      colTaxCash: 'टैक्स (नकद)',
      colEstInterest: 'अनुमानित ब्याज',
      colEstLateFee: 'अनुमानित लेट फीस',
      colTotalChallan: 'कुल PMT-06 नकद',
      totalRowLabel: 'कुल PMT-06 चालान',
      actionsTitle: 'वर्किंग्स डाउनलोड और ग्राहक रिमाइंडर',
      downloadWorkingsCsv: 'Workings CSV डाउनलोड करें',
      downloadWorkingsHtml: 'Workings HTML डाउनलोड करें',
      downloadPmt06Sheet: 'PMT-06 शीट डाउनलोड करें',
      copyWhatsapp: 'WhatsApp रिमाइंडर कॉपी करें',
      openWhatsapp: 'WhatsApp खोलें',
      whatsappCopied: 'ग्राहक संदेश कॉपी हो गया',
      whatsappTemplate:
        'नमस्ते {clientName}, GST अवधि {period} के लिए आपका अनुमानित नकद GST भुगतान (PMT-06) {totalCash} है (अंतिम तिथि: {dueDate})। कृपया राशि तैयार रखें और पुष्टि करें। - {firmName}',
    },
    tab4: {
      blockingTitle: 'ब्लॉकिंग जांच (तैयार चिह्नित करने से पहले ठीक करें)',
      warningsTitle: 'चेतावनियां',
      noBlocking: 'कोई ब्लॉकिंग समस्या नहीं है।',
      noWarnings: 'इस अवधि के लिए कोई चेतावनी नहीं है।',
      blockingBadge: 'ब्लॉकिंग',
      warningBadge: 'चेतावनी',
      markReadyTitle: 'प्री-फाइलिंग स्वीकृति',
      markReadyBody:
        'GST Saathi अपने आप GSTR-3B फाइल नहीं करता और न ही अपलोड करने योग्य GSTR-3B JSON बनाता है। सभी जांच पूरी होने पर मैनुअल पोर्टल फाइलिंग के लिए तैयार चिह्नित करें।',
      markReadyBlockedHint:
        'बंद है: पहले {diffs} अनसुलझे अंतर और {blockers} ब्लॉकिंग समस्याएं हल करें।',
      markReadyButton: 'फाइलिंग के लिए तैयार चिह्नित करें (मैनुअल)',
      markingReadyButton: 'अपडेट हो रहा है...',
      markReadySuccess: 'फाइलिंग के लिए तैयार (मैनुअल) चिह्नित हो गया।',
      markFiledButton: 'मैनुअल फाइल दर्ज करें',
      alreadyReadyBadge: 'मैनुअल पोर्टल फाइलिंग के लिए तैयार',
      alreadyFiledBadge: 'मैनुअल फाइल हो चुका है',
    },
  },
  portal: {
    pageTitle: 'मासिक GST टैक्स सारांश',
    pageSubtitle: 'सरल भाषा में जानें कि इस महीने आपकी दुकान का कितना टैक्स भरना है।',
    languageLabel: 'भाषा',
    primaryCardTitle: 'कितना टैक्स भरना है',
    primaryCardSubtitle: 'बैंक / GST चालान से जमा करने की राशि',
    periodLabel: 'महीना / अवधि',
    totalCashToDepositLabel: 'कुल नकद भरना है',
    dueDateLabel: 'जमा करने की अंतिम तारीख: {date}',
    daysLeftText: '{days} दिन बाकी',
    dueTodayText: 'आज अंतिम दिन है',
    overdueDaysText: '{days} दिन की देरी',
    splitHeading: 'सरल हिसाब',
    grossTaxLabel: '1. आपकी बिक्री पर कुल टैक्स',
    grossTaxHelp: 'बिक्री बिलों और रिवर्स-चार्ज बिलों पर कुल टैक्स।',
    paidViaCreditsLabel: '2. खरीद बिल क्रेडिट से चुकाया गया',
    paidViaCreditsHelp: 'आपके कन्फर्म खरीद बिलों से अपने आप कम हुआ टैक्स।',
    cashToPayLabel: '3. चालान से नकद जमा करना है',
    cashToPayHelp: 'बैंक / UPI / नेटबैंकिंग से भरने की बची हुई राशि।',
    rcmNote: 'इसमें रिवर्स-चार्ज बिलों का {amount} अनिवार्य नकद टैक्स शामिल है।',
    pendingBillsWarningTitle: '{count} खरीद बिल सप्लायर की पुष्टि के लिए रुके हैं',
    pendingBillsWarningBody:
      'लगभग {amount} का बिल क्रेडिट अभी होल्ड पर है। फाइलिंग से पहले आपके अकाउंटेंट इसे जांच रहे हैं।',
    estimateDisclaimerTitle: 'केवल अनुमान — ऑटो फाइलिंग नहीं',
    estimateDisclaimerBody:
      'दिखाया गया ब्याज या लेट फीस केवल अनुमान है। अंतिम सटीक राशि सरकारी GST पोर्टल पर मैनुअल फाइलिंग के समय तय होती है।',
    statusLabel: 'स्थिति',
    statusPlain: {
      draft: 'अकाउंटेंट आपके बिलों की जांच कर रहे हैं',
      imported: 'सरकारी पोर्टल से मिलान हो रहा है',
      diff_review: 'अकाउंटेंट बिलों के अंतर की जांच कर रहे हैं',
      ready_to_file: 'भुगतान और मैनुअल फाइलिंग के लिए तैयार',
      filed_manually: 'इस महीने का रिटर्न फाइल हो चुका है',
    },
    emptyTitle: 'टैक्स सारांश अभी तैयार नहीं है',
    emptyBody:
      'आपके अकाउंटेंट ने इस महीने का टैक्स सारांश अभी तैयार नहीं किया है। कृपया थोड़ी देर बाद देखें या अपने CA से बात करें।',
  },
};

export const gstr3bMr: Gstr3bTranslations = {
  languageName: {
    en: 'English',
    hi: 'हिन्दी',
    mr: 'मराठी',
  },
  statuses: {
    draft: 'मसुदा तयार',
    imported: 'पोर्टल JSON आयात केले',
    diff_review: 'फरक तपासणी बाकी',
    ready_to_file: 'फायलिंगसाठी तयार (मॅन्युअल)',
    filed_manually: 'मॅन्युअल फाइल झाले',
  },
  diffCategories: {
    missing_in_gstr1: 'GSTR-1 / 1A मध्ये सुटलेले',
    ims_action_differs: 'IMS कृती वेगळी आहे',
    period_shift: 'कालावधी फरक (Period Shift)',
    rounding: 'राउंडिंग फरक',
    rcm_mismatch: 'RCM जुळणी फरक',
    unknown: 'तपासणी आवश्यक',
  },
  accountant: {
    pageTitle: 'GSTR-3B पूर्व-फायलिंग तपासणी आणि PMT-06',
    pageSubtitle:
      'आमच्या मोजणीची तुलना पोर्टलच्या ऑटो-पॉप्युलेटेड मूल्यांशी करा, ITC सेट-ऑफ तपासा आणि PMT-06 पेमेंट योजना तयार करा.',
    backToClients: '← ग्राहकांकडे परत जा',
    periodLabel: 'रिटर्न कालावधी',
    computeButton: 'मोजणी / रिफ्रेश करा',
    computingButton: 'मोजणी होत आहे...',
    importPortalButton: 'पोर्टल JSON आयात करा',
    runVersionLabel: 'रन v{version}',
    lastUpdatedLabel: 'अद्यतनित: {date}',
    noRunTitle: '{period} साठी अद्याप GSTR-3B मोजणी झालेली नाही',
    noRunBody:
      'Table 3.1, Table 3.2, Table 4, ITC सेट-ऑफ आणि PMT-06 पेमेंट रक्कम पाहण्यासाठी मोजणी सुरू करा.',
    tabs: {
      computedVsPortal: 'मोजणी विरुद्ध पोर्टल',
      itcUtilization: 'ITC वापर',
      paymentPlan: 'पेमेंट योजना (PMT-06)',
      blockers: 'ब्लॉकर्स',
    },
    locks: {
      table31LockedTitle: 'Table 3.1 आणि 3.2 पोर्टलवर लॉक आहेत',
      table31LockedBody:
        'ही माहिती GSTR-1 / IFF मधून आपोआप येते आणि GSTR-3B मध्ये बदलता येत नाही. कोणत्याही दुरुस्तीसाठी GSTR-3B पूर्वी Form GSTR-1A भरणे आवश्यक आहे.',
      table4AutoTitle: 'Table 4 IMS / GSTR-2B मधून आपोआप भरले जाते',
      table4AutoConfirmed:
        'Table 4 मधील मॅन्युअल बदल बंद झाल्याची पुष्टी झाली आहे — बदल फक्त IMS कृतींद्वारे होतील.',
      table4AutoUnconfirmed:
        'Table 4 GSTR-2B / IMS कृतींमधून आपोआप भरले जाते (मॅन्युअल बदल हटवण्याची स्थिती: unconfirmed — सद्य GSTN मार्गदर्शक तपासा).',
      table4AutoEditable:
        'Table 4 GSTR-2B / IMS मधून आपोआप येते; मॅन्युअल बदलापूर्वी पोर्टल नियम तपासा.',
    },
    importModal: {
      title: 'ऑटो-पॉप्युलेटेड GSTR-3B पोर्टल JSON आयात करा',
      subtitle:
        'Table 3.1, 3.2 आणि Table 4 मधील प्रत्येक सेलची तुलना करण्यासाठी gst.gov.in वरून डाउनलोड केलेली GSTR-3B JSON फाईल अपलोड किंवा पेस्ट करा.',
      adapterHint: 'अपेक्षित GSTN अडॅप्टर आवृत्ती: {version}. आवश्यक कीज: {keys}.',
      uploadFileLabel: 'पोर्टल JSON फाईल अपलोड करा (.json)',
      pasteJsonLabel: 'किंवा पोर्टल JSON येथे पेस्ट करा',
      pasteJsonPlaceholder: '{ "gstin": "27...", "ret_period": "112026", "sup_details": { ... }, "itc_elg": { ... } }',
      invalidJsonError: 'JSON स्वरूप चुकीचे आहे. कृपया फाईल किंवा पेस्ट केलेला मजकूर तपासा.',
      importError: 'पोर्टल JSON आयात करता आले नाही. कृपया फाईल रचना तपासा.',
      importSuccess: 'पोर्टल JSON आयात झाले आणि सेल-नुसार फरक अद्यतनित झाले.',
      cancel: 'रद्द करा',
      submit: 'आयात करा आणि तुलना करा',
      submitting: 'आयात होत आहे...',
    },
    tab1: {
      noPortalImportTitle: '{period} साठी अद्याप पोर्टल JSON आयात केलेले नाही',
      noPortalImportBody:
        'खाली आमच्या मोजणीतील Table 3.1, 3.2 आणि Table 4 आकडे दिसत आहेत. फरक तपासण्यासाठी पोर्टल JSON आयात करा.',
      table31Heading: 'Table 3.1 — विक्री आणि रिव्हर्स चार्ज (RCM) पुरवठा',
      table32Heading: 'Table 3.2 — अनोंदणीकृत / कंपोझिशन / UIN ला आंतर-राज्य पुरवठा',
      table4Heading: 'Table 4 — पात्र ITC, रिव्हर्सल आणि अपात्र ITC',
      diffsHeading: 'मोजणी विरुद्ध पोर्टल सेल फरक',
      noDiffsBanner: 'सर्व तुलना केलेले सेल शून्य-पैसे फरकाने जुळतात.',
      unresolvedCount: '{count} प्रलंबित',
      resolvedCount: '{count} सोडवलेले',
      colTableRef: 'टेबल संदर्भ',
      colParticulars: 'तपशील',
      colTaxable: 'करपात्र रक्कम',
      colIgst: 'IGST',
      colCgst: 'CGST',
      colSgst: 'SGST',
      colCess: 'सेस',
      colOurPaise: 'आमची मोजणी',
      colPortalPaise: 'पोर्टल मूल्य',
      colDelta: 'फरक (आम्ही - पोर्टल)',
      colCategory: 'वर्ग',
      colExplanation: 'स्पष्टीकरण कोड',
      colAction: 'कृती',
      ourLabel: 'आमचे',
      portalLabel: 'पोर्टल',
      deltaLabel: 'फरक',
      posCol: 'पुरवठा ठिकाण',
      unregTaxableCol: 'अनोंदणीकृत करपात्र',
      unregIgstCol: 'अनोंदणीकृत IGST',
      compTaxableCol: 'कंपोझिशन करपात्र',
      compIgstCol: 'कंपोझिशन IGST',
      uinTaxableCol: 'UIN करपात्र',
      uinIgstCol: 'UIN IGST',
      noTable32Rows: 'या कालावधीत Table 3.2 मधील कोणताही आंतर-राज्य पुरवठा नाही.',
      resolveButton: 'फरक सोडवा',
      resolvedBadge: 'सोडवलेले',
      resolutionNoteLabel: 'CA निराकरण नोंद',
      resolutionNotePlaceholder: 'उदा. GSTR-1A भरले / पुरवठादाराने अंतिम तारीख चुकवली, या महिन्यासाठी मान्य',
      saveResolution: 'निराकरण जतन करा',
      savingResolution: 'जतन होत आहे...',
      cancelResolution: 'रद्द करा',
      rows: {
        outwardTaxable31a: '3.1(a) करपात्र विक्री (शून्य/सूट वगळून)',
        zeroRated31b: '3.1(b) झिरो-रेटेड पुरवठा',
        nilExempt31c: '3.1(c) शून्य-दर / कर-मुक्त पुरवठा',
        inwardRcm31d: '3.1(d) रिव्हर्स चार्ज (RCM) आवक पुरवठा',
        nonGst31e: '3.1(e) नॉन-GST पुरवठा',
        itc4A1ImportGoods: '4(A)(1) माल आयात',
        itc4A2ImportServices: '4(A)(2) सेवा आयात',
        itc4A3InwardRcm: '4(A)(3) रिव्हर्स चार्ज आवक पुरवठा',
        itc4A4Isd: '4(A)(4) ISD कडून आवक पुरवठा',
        itc4A5AllOther: '4(A)(5) इतर सर्व ITC',
        itc4B1Rule38_42_43: '4(B)(1) नियम 38, 42 आणि 43 नुसार रिव्हर्सल',
        itc4B2Others: '4(B)(2) इतर रिव्हर्सल',
        itc4CNet: '4(C) निव्वळ उपलब्ध ITC = 4(A) - 4(B)',
        itc4D1Sec17_5: '4(D)(1) कलम 17(5) अपात्र ITC',
        itc4D2Others: '4(D)(2) इतर अपात्र / कलम 16(4) मर्यादित ITC',
      },
    },
    tab2: {
      breakdownTitle: 'Table 4(A) / 4(B) / 4(C) / 4(D) ITC तपशील',
      itcAtRiskTitle: 'धोक्यातील ITC (IMS प्रलंबित / नाकारलेले व अपात्र)',
      itcAtRiskSubtitle:
        'IMS वर प्रलंबित आणि नाकारलेली बिले स्वीकारली जाईपर्यंत Table 4(A) मधून वगळली जातात.',
      acceptedInvoices: 'मान्य IMS बिले',
      pendingInvoices: 'प्रलंबित IMS बिले',
      rejectedInvoices: 'नाकारलेली IMS बिले',
      pendingExcludedLabel: '4(A) मधून वगळलेले प्रलंबित ITC',
      rejectedExcludedLabel: '4(A) मधून वगळलेले नाकारलेले ITC',
      ineligibleLabel: '4(D) अपात्र ITC',
      setoffTitle: 'ITC सेट-ऑफ क्रम वाटप तक्ता',
      setoffRuleSummary:
        'क्रम: IGST क्रेडिट → IGST, CGST, SGST; CGST क्रेडिट → CGST, IGST; SGST क्रेडिट → SGST, IGST.',
      noCrossUseBadge: 'CGST ↔ SGST क्रॉस-वापर शून्य',
      colHead: 'कर शीर्षक',
      colGrossLiability: 'एकूण देयता',
      colPaidIgst: 'IGST क्रेडिटमधून',
      colPaidCgst: 'CGST क्रेडिटमधून',
      colPaidSgst: 'SGST क्रेडिटमधून',
      colPaidCess: 'Cess क्रेडिटमधून',
      colRcmCash: 'अनिवार्य RCM रोख',
      colCashPayable: 'निव्वळ रोख कर',
      creditSummaryTitle: 'इलेक्ट्रॉनिक क्रेडिट लेजर सारांश',
      openingCredit: 'उपलब्ध ITC (4C)',
      utilizedCredit: 'वापरलेले ITC',
      closingCredit: 'शिल्लक पुढील महिन्यासाठी ITC',
    },
    tab3: {
      cashPayableTitle: 'शीर्षकानुसार रोख कर देय (अनिवार्य RCM रोखसह)',
      cashPayableSubtitle:
        'कलम 9(3)/9(4) अंतर्गत RCM देयता ITC मधून भरता येत नाही — रोख भरणे अनिवार्य आहे.',
      rcmCashNote: 'अनिवार्य RCM रोख समाविष्ट',
      estimateCardTitle: 'अंदाजे व्याज आणि विलंब शुल्क (पोर्टल मूल्य अंतिम आहे)',
      estimateBadge: 'फक्त अंदाज — पोर्टल मूल्य अंतिम',
      portalValueFinalNote:
        'फायलिंगच्या वेळी GST पोर्टलने मोजलेले व्याज (Table 5.1) आणि विलंब शुल्कच अंतिम असेल.',
      daysLateLabel: 'अंतिम तारखेपेक्षा {days} दिवस उशीर',
      nilReturnYes: 'निल रिटर्न',
      nilReturnNo: 'सामान्य (नॉन-निल) रिटर्न',
      estimatedInterestLabel: 'अंदाजे व्याज (कलम 50)',
      estimatedLateFeeLabel: 'अंदाजे विलंब शुल्क (कलम 47)',
      totalEstimatedChargesLabel: 'एकूण अंदाजे व्याज + विलंब शुल्क',
      pmt06TableTitle: 'PMT-06 चलन पेमेंट सारांश',
      colChallanHead: 'प्रमुख शीर्षक',
      colTaxCash: 'कर (रोख)',
      colEstInterest: 'अंदाजे व्याज',
      colEstLateFee: 'अंदाजे विलंब शुल्क',
      colTotalChallan: 'एकूण PMT-06 रोख',
      totalRowLabel: 'एकूण PMT-06 चलन',
      actionsTitle: 'वर्किंग्स डाउनलोड आणि ग्राहक रिमाइंडर',
      downloadWorkingsCsv: 'Workings CSV डाउनलोड करा',
      downloadWorkingsHtml: 'Workings HTML डाउनलोड करा',
      downloadPmt06Sheet: 'PMT-06 शीट डाउनलोड करा',
      copyWhatsapp: 'WhatsApp रिमाइंडर कॉपी करा',
      openWhatsapp: 'WhatsApp उघडा',
      whatsappCopied: 'ग्राहक संदेश कॉपी झाला',
      whatsappTemplate:
        'नमस्कार {clientName}, GST कालावधी {period} साठी तुमचा अंदाजे रोख GST भरणा (PMT-06) {totalCash} आहे (अंतिम तारीख: {dueDate}). कृपया निधी तयार ठेवा आणि कळवा. - {firmName}',
    },
    tab4: {
      blockingTitle: 'ब्लॉकिंग तपासण्या (तयार नोंदवण्यापूर्वी सोडवा)',
      warningsTitle: 'इशारे',
      noBlocking: 'कोणत्याही ब्लॉकिंग त्रुटी नाहीत.',
      noWarnings: 'या कालावधीसाठी कोणताही इशारा नाही.',
      blockingBadge: 'ब्लॉकिंग',
      warningBadge: 'इशारा',
      markReadyTitle: 'पूर्व-फायलिंग मंजुरी',
      markReadyBody:
        'GST Saathi आपोआप GSTR-3B फाइल करत नाही किंवा थेट अपलोड करण्यायोग्य GSTR-3B JSON तयार करत नाही. सर्व तपासण्या पूर्ण झाल्यावर मॅन्युअल पोर्टल फायलिंगसाठी तयार म्हणून नोंदवा.',
      markReadyBlockedHint:
        'बंद आहे: प्रथम {diffs} प्रलंबित फरक आणि {blockers} ब्लॉकिंग त्रुटी सोडवा.',
      markReadyButton: 'फायलिंगसाठी तयार नोंदवा (मॅन्युअल)',
      markingReadyButton: 'अद्यतनित होत आहे...',
      markReadySuccess: 'फायलिंगसाठी तयार (मॅन्युअल) म्हणून नोंदवले.',
      markFiledButton: 'मॅन्युअल फाइल नोंदवा',
      alreadyReadyBadge: 'मॅन्युअल पोर्टल फायलिंगसाठी तयार',
      alreadyFiledBadge: 'मॅन्युअल फाइल झाले',
    },
  },
  portal: {
    pageTitle: 'मासिक GST कर सारांश',
    pageSubtitle: 'या महिन्यात तुमच्या दुकानाचा किती कर भरायचा आहे ते सोप्या भाषेत पहा.',
    languageLabel: 'भाषा',
    primaryCardTitle: 'किती कर भरायचा आहे',
    primaryCardSubtitle: 'बँक / GST चलनाद्वारे भरायची रोख रक्कम',
    periodLabel: 'महिना / कालावधी',
    totalCashToDepositLabel: 'एकूण रोख भरायची रक्कम',
    dueDateLabel: 'भरण्याची अंतिम तारीख: {date}',
    daysLeftText: '{days} दिवस शिल्लक',
    dueTodayText: 'आज अंतिम दिवस आहे',
    overdueDaysText: '{days} दिवस उशीर',
    splitHeading: 'सोपा हिशोब',
    grossTaxLabel: '1. तुमच्या विक्रीवरील एकूण कर',
    grossTaxHelp: 'विक्री बिले आणि रिव्हर्स-चार्ज बिलांवरील एकूण कर.',
    paidViaCreditsLabel: '2. खरेदी बिलाच्या क्रेडिटमधून भरले',
    paidViaCreditsHelp: 'तुमच्या मान्य खरेदी बिलांमधून आपोआप वजा झालेला कर.',
    cashToPayLabel: '3. चलनाद्वारे रोख भरायची रक्कम',
    cashToPayHelp: 'बँक / UPI / नेटबँकिंगद्वारे भरायची उर्वरित रक्कम.',
    rcmNote: 'यामध्ये रिव्हर्स-चार्ज बिलांचा {amount} अनिवार्य रोख कर समाविष्ट आहे.',
    pendingBillsWarningTitle: '{count} खरेदी बिले पुरवठादाराच्या पुष्टीसाठी प्रलंबित आहेत',
    pendingBillsWarningBody:
      'सुमारे {amount} चे बिल क्रेडिट सध्या थांबलेले आहे. फायलिंगपूर्वी तुमचे अकाउंटंट हे तपासत आहेत.',
    estimateDisclaimerTitle: 'फक्त अंदाज — ऑटो फायलिंग नाही',
    estimateDisclaimerBody:
      'दाखवलेले व्याज किंवा विलंब शुल्क फक्त अंदाज आहे. तुमचे अकाउंटंट सरकारी GST पोर्टलवर मॅन्युअल फाइल करतील तेव्हा अंतिम अचूक रक्कम ठरते.',
    statusLabel: 'स्थिती',
    statusPlain: {
      draft: 'अकाउंटंट तुमची बिले तपासत आहेत',
      imported: 'सरकारी पोर्टलशी जुळणी सुरू आहे',
      diff_review: 'अकाउंटंट बिलांमधील फरक तपासत आहेत',
      ready_to_file: 'पेमेंट आणि मॅन्युअल फायलिंगसाठी तयार',
      filed_manually: 'या महिन्याचे रिटर्न फाइल झाले आहे',
    },
    emptyTitle: 'कर सारांश अद्याप तयार नाही',
    emptyBody:
      'तुमच्या अकाउंटंटने या महिन्याचा कर सारांश अद्याप तयार केलेला नाही. कृपया थोड्या वेळाने पहा किंवा तुमच्या CA शी संपर्क साधा.',
  },
};

export const gstr3bDictionaries: Record<SupportedLanguage, Gstr3bTranslations> = {
  en: gstr3bEn,
  hi: gstr3bHi,
  mr: gstr3bMr,
};

export function getGstr3bDictionary(lang: SupportedLanguage): Gstr3bTranslations {
  return gstr3bDictionaries[lang] ?? gstr3bEn;
}

export function formatGstr3bMessage(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const val = params[key];
    return val === undefined || val === null ? `{${key}}` : String(val);
  });
}
