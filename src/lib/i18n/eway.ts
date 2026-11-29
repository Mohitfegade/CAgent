import type { SupportedLanguage } from './types';
import type { EwayStatus } from '@/lib/eway/types';

export interface EwayTranslations {
  languageName: {
    en: string;
    hi: string;
    mr: string;
  };
  statuses: Record<EwayStatus, string>;
  accountant: {
    pageTitle: string;
    pageSubtitle: string;
    backToClients: string;
    tabs: {
      needsEway: string;
      draftReady: string;
      generated: string;
      expiredCancelled: string;
    };
    metrics: {
      needsAction: string;
      readyToExport: string;
      activeOnRoad: string;
      expiringSoon: string;
    };
    toolbar: {
      searchPlaceholder: string;
      selectAll: string;
      selectedCount: string;
      exportBulkJson: string;
      exportHint: string;
      noExportableSelected: string;
    };
    table: {
      invoice: string;
      consignee: string;
      value: string;
      distanceMode: string;
      vehicle: string;
      status: string;
      validity: string;
      actions: string;
      emptyTitle: string;
      emptyBody: string;
      ewbNoLabel: string;
      validUntilLabel: string;
      noVehicle: string;
      kmUnit: string;
    };
    modes: {
      road: string;
      rail: string;
      air: string;
      ship: string;
      metro: string;
    };
    drawer: {
      title: string;
      close: string;
      partATitle: string;
      partBTitle: string;
      validationTitle: string;
      blockingCount: string;
      warningCount: string;
      allChecksPassed: string;
      blockingLabel: string;
      warningLabel: string;
      fromParty: string;
      toParty: string;
      docDetails: string;
      invoiceValue: string;
      mainHsn: string;
      transMode: string;
      distanceKm: string;
      vehicleNo: string;
      vehicleType: string;
      vehicleRegular: string;
      vehicleOdc: string;
      transporterName: string;
      transporterId: string;
      transDocNo: string;
      transDocDate: string;
      saveChanges: string;
      saving: string;
      savedNotice: string;
      markReady: string;
      markGenerated: string;
      extendValidity: string;
      cancelEwb: string;
      whatsappReminder: string;
      whatsappCopied: string;
      whatsappOpen: string;
    };
    markGeneratedDialog: {
      title: string;
      subtitle: string;
      ewbNumberLabel: string;
      ewbNumberPlaceholder: string;
      ewbNumberHint: string;
      generatedAtLabel: string;
      cancel: string;
      confirm: string;
      invalidEwbError: string;
    };
    extendDialog: {
      title: string;
      subtitle: string;
      windowNote: string;
      newDistanceLabel: string;
      newVehicleLabel: string;
      reasonLabel: string;
      cancel: string;
      confirm: string;
    };
    cancelDialog: {
      title: string;
      subtitle: string;
      reasonLabel: string;
      cancel: string;
      confirm: string;
    };
    validation: {
      missingUserGstin: string;
      missingToGstin: string;
      invalidFromPincode: string;
      invalidToPincode: string;
      missingDocNo: string;
      docTooOld: string;
      missingItems: string;
      distanceOutOfRange: string;
      missingVehicleOrTransporter: string;
      shortDistancePartBOptional: string;
      belowThresholdWarning: string;
      nearExpiryWarning: string;
    };
    whatsappTemplate: string;
  };
  portal: {
    pageTitle: string;
    pageSubtitle: string;
    languageLabel: string;
    pendingSectionTitle: string;
    pendingSectionSubtitle: string;
    activeSectionTitle: string;
    emptyPendingTitle: string;
    emptyPendingBody: string;
    selectConsignment: string;
    selectedBadge: string;
    billNumber: string;
    buyerName: string;
    destination: string;
    billAmount: string;
    currentStatus: string;
    formTitle: string;
    formSubtitle: string;
    vehicleNoLabel: string;
    vehicleNoPlaceholder: string;
    vehicleNoHint: string;
    modeLabel: string;
    modes: {
      road: string;
      rail: string;
      air: string;
      ship: string;
    };
    distanceLabel: string;
    distancePlaceholder: string;
    distanceHint: string;
    transporterNameLabel: string;
    transporterNamePlaceholder: string;
    transporterGstinLabel: string;
    transporterGstinPlaceholder: string;
    optionalShortDistanceNote: string;
    submitButton: string;
    submittingButton: string;
    successBanner: string;
    errorInvalidVehicle: string;
    errorInvalidDistance: string;
    errorSaveFailed: string;
    ewbPassNumber: string;
    validTill: string;
    noPassYet: string;
  };
}

export const ewayEn: EwayTranslations = {
  languageName: {
    en: 'English',
    hi: 'हिन्दी',
    mr: 'मराठी',
  },
  statuses: {
    needs_eway: 'Needs E-Way Bill',
    draft: 'Draft',
    ready: 'Ready for Portal',
    generated: 'Generated',
    expired: 'Expired',
    cancelled: 'Cancelled',
  },
  accountant: {
    pageTitle: 'E-Way Bill Preparation & Tracking',
    pageSubtitle:
      'Review Part A & Part B, clear blocking checks, export NIC Bulk JSON, and record 12-digit EWB numbers.',
    backToClients: '← Back to clients',
    tabs: {
      needsEway: 'Needs E-Way Bill',
      draftReady: 'Draft / Ready',
      generated: 'Generated / Active',
      expiredCancelled: 'Expired / Cancelled',
    },
    metrics: {
      needsAction: 'Needs E-Way Bill',
      readyToExport: 'Draft / Ready',
      activeOnRoad: 'Generated / Active',
      expiringSoon: 'Expired / Cancelled',
    },
    toolbar: {
      searchPlaceholder: 'Search invoice no., party, vehicle, or EWB no...',
      selectAll: 'Select all',
      selectedCount: '{count} selected',
      exportBulkJson: 'Export Bulk JSON',
      exportHint: 'Downloads NIC bulk upload JSON for selected records without blocking errors.',
      noExportableSelected: 'Select at least one record without blocking errors to export.',
    },
    table: {
      invoice: 'Invoice',
      consignee: 'Consignee / Destination',
      value: 'Total Value',
      distanceMode: 'Distance & Mode',
      vehicle: 'Vehicle / Transporter',
      status: 'Status',
      validity: 'EWB / Validity',
      actions: 'Actions',
      emptyTitle: 'No E-Way Bill records in this queue',
      emptyBody: 'Switch tabs or adjust your search filter to view other consignments.',
      ewbNoLabel: 'EWB',
      validUntilLabel: 'Valid till',
      noVehicle: 'Pending Part B',
      kmUnit: 'km',
    },
    modes: {
      road: 'Road',
      rail: 'Rail',
      air: 'Air',
      ship: 'Ship',
      metro: 'Metro Rail',
    },
    drawer: {
      title: 'Part A & Part B Review',
      close: 'Close',
      partATitle: 'Part A — Consignment & Invoice Details',
      partBTitle: 'Part B — Transport & Vehicle Details',
      validationTitle: 'Pre-Portal Validation Checks',
      blockingCount: '{count} Blocking',
      warningCount: '{count} Warning',
      allChecksPassed: 'All blocking checks passed — ready for NIC Bulk JSON export.',
      blockingLabel: 'Blocking',
      warningLabel: 'Warning',
      fromParty: 'From (Consignor)',
      toParty: 'To (Consignee)',
      docDetails: 'Document',
      invoiceValue: 'Total Invoice Value',
      mainHsn: 'Main HSN',
      transMode: 'Transport Mode',
      distanceKm: 'Distance (km)',
      vehicleNo: 'Vehicle Number',
      vehicleType: 'Vehicle Type',
      vehicleRegular: 'Regular (200 km/day)',
      vehicleOdc: 'ODC — Over Dimensional (20 km/day)',
      transporterName: 'Transporter Name',
      transporterId: 'Transporter GSTIN / ID',
      transDocNo: 'LR / Transporter Doc No.',
      transDocDate: 'Transporter Doc Date',
      saveChanges: 'Save Part B Changes',
      saving: 'Saving...',
      savedNotice: 'Changes saved.',
      markReady: 'Mark Ready',
      markGenerated: 'Mark as Generated',
      extendValidity: 'Extend Validity',
      cancelEwb: 'Cancel EWB',
      whatsappReminder: 'WhatsApp Reminder',
      whatsappCopied: 'Reminder copied to clipboard',
      whatsappOpen: 'Open WhatsApp',
    },
    markGeneratedDialog: {
      title: 'Mark E-Way Bill as Generated',
      subtitle:
        'After uploading the JSON on ewaybillgst.gov.in, enter the 12-digit EWB number and generation time.',
      ewbNumberLabel: '12-Digit E-Way Bill Number',
      ewbNumberPlaceholder: 'e.g. 381001234567',
      ewbNumberHint: 'Must be exactly 12 digits.',
      generatedAtLabel: 'Generated Date & Time',
      cancel: 'Cancel',
      confirm: 'Save EWB Number',
      invalidEwbError: 'Please enter a valid 12-digit numeric E-Way Bill number.',
    },
    extendDialog: {
      title: 'Record E-Way Bill Extension',
      subtitle: 'Update remaining distance and vehicle details after extending on the portal.',
      windowNote:
        'Rule 138(10): Validity can be extended within {before} hours before and {after} hours after expiry.',
      newDistanceLabel: 'Remaining Distance (km)',
      newVehicleLabel: 'Vehicle Number',
      reasonLabel: 'Extension Reason',
      cancel: 'Cancel',
      confirm: 'Save Extension',
    },
    cancelDialog: {
      title: 'Cancel E-Way Bill Record',
      subtitle: 'Mark this E-Way Bill as cancelled in GST Saathi after cancelling on the portal.',
      reasonLabel: 'Cancellation Reason',
      cancel: 'Keep Active',
      confirm: 'Confirm Cancellation',
    },
    validation: {
      missingUserGstin: 'Supplier GSTIN (15 chars) is missing or invalid.',
      missingToGstin: 'Recipient GSTIN (or URP for unregistered) is required.',
      invalidFromPincode: 'Valid 6-digit origin pincode is required.',
      invalidToPincode: 'Valid 6-digit destination pincode is required.',
      missingDocNo: 'Invoice / document number is required.',
      docTooOld: 'Document date is older than {maxDays} days (blocked on NIC portal).',
      missingItems: 'At least one HSN line item is required in Part A.',
      distanceOutOfRange: 'Distance must be between 1 and {maxKm} km.',
      missingVehicleOrTransporter:
        'Vehicle number or Transporter ID is required for movement over {shortKm} km.',
      shortDistancePartBOptional:
        'Intra-state distance is within {shortKm} km — Part B vehicle details are optional.',
      belowThresholdWarning:
        'Invoice value is below the {threshold} threshold — E-Way Bill may be optional.',
      nearExpiryWarning: 'E-Way Bill expires soon — check if extension is needed.',
    },
    whatsappTemplate:
      'Namaste {party}, please share truck/vehicle number & distance for Bill {docNo} (₹{amount}) so we can prepare your E-Way Bill on GST Saathi.',
  },
  portal: {
    pageTitle: 'Goods Dispatch & Vehicle Details',
    pageSubtitle:
      'Pick a bill that needs transport details, enter your truck or tempo number, and send it to your accountant.',
    languageLabel: 'Language',
    pendingSectionTitle: 'Bills Waiting for Vehicle Details',
    pendingSectionSubtitle: 'Tap a bill below to fill in truck number and distance.',
    activeSectionTitle: 'Completed & Active Dispatch Passes',
    emptyPendingTitle: 'No bills waiting right now',
    emptyPendingBody: 'All your high-value bills already have vehicle details or passes.',
    selectConsignment: 'Tap to fill details',
    selectedBadge: 'Selected',
    billNumber: 'Bill No.',
    buyerName: 'Customer',
    destination: 'Delivery Place',
    billAmount: 'Bill Amount',
    currentStatus: 'Status',
    formTitle: 'Enter Transport Details',
    formSubtitle: 'Updating Bill {docNo} for {buyer}',
    vehicleNoLabel: 'Vehicle / Truck Number',
    vehicleNoPlaceholder: 'e.g. MH12AB1234',
    vehicleNoHint: 'Enter letters and numbers without spaces (e.g. MH12AB1234).',
    modeLabel: 'How are goods travelling?',
    modes: {
      road: 'Road (Truck / Tempo)',
      rail: 'Train (Rail)',
      air: 'Flight (Air)',
      ship: 'Ship',
    },
    distanceLabel: 'Approx. Distance (km)',
    distancePlaceholder: 'e.g. 145',
    distanceHint: 'Approximate road distance from your shop to the customer.',
    transporterNameLabel: 'Transport Company Name (Optional)',
    transporterNamePlaceholder: 'e.g. Om Logistics',
    transporterGstinLabel: 'Transport Company GST Number (Optional)',
    transporterGstinPlaceholder: 'Optional for short trips under {shortKm} km',
    optionalShortDistanceNote:
      'For same-state trips up to {shortKm} km, transport company details are optional.',
    submitButton: 'Send Details to Accountant',
    submittingButton: 'Saving...',
    successBanner: 'Vehicle details saved! Your accountant can now prepare the dispatch pass.',
    errorInvalidVehicle: 'Please enter a valid vehicle number (for example MH12AB1234).',
    errorInvalidDistance: 'Please enter distance between 1 and {maxKm} km.',
    errorSaveFailed: 'Could not save right now. Please try again.',
    ewbPassNumber: 'Pass No.',
    validTill: 'Valid till',
    noPassYet: 'Waiting for pass number',
  },
};

export const ewayHi: EwayTranslations = {
  languageName: {
    en: 'English',
    hi: 'हिन्दी',
    mr: 'मराठी',
  },
  statuses: {
    needs_eway: 'ई-वे बिल जरूरी',
    draft: 'ड्राफ्ट',
    ready: 'पोर्टल के लिए तैयार',
    generated: 'बन गया (Active)',
    expired: 'समाप्त (Expired)',
    cancelled: 'रद्द (Cancelled)',
  },
  accountant: {
    pageTitle: 'ई-वे बिल तैयारी और ट्रैकिंग',
    pageSubtitle:
      'Part A और Part B जांचें, ब्लॉकिंग त्रुटियां ठीक करें, NIC Bulk JSON डाउनलोड करें और 12-अंकों का EWB नंबर दर्ज करें।',
    backToClients: '← क्लाइंट्स पर वापस जाएं',
    tabs: {
      needsEway: 'ई-वे बिल जरूरी',
      draftReady: 'ड्राफ्ट / तैयार',
      generated: 'बन गया / सक्रिय',
      expiredCancelled: 'समाप्त / रद्द',
    },
    metrics: {
      needsAction: 'ई-वे बिल जरूरी',
      readyToExport: 'ड्राफ्ट / तैयार',
      activeOnRoad: 'बन गया / सक्रिय',
      expiringSoon: 'समाप्त / रद्द',
    },
    toolbar: {
      searchPlaceholder: 'बिल नंबर, पार्टी, गाड़ी नंबर या EWB नंबर खोजें...',
      selectAll: 'सभी चुनें',
      selectedCount: '{count} चुने गए',
      exportBulkJson: 'Bulk JSON डाउनलोड करें',
      exportHint: 'बिना ब्लॉकिंग त्रुटि वाले चुने गए रिकॉर्ड्स की NIC JSON फाइल डाउनलोड करता है।',
      noExportableSelected: 'निर्यात के लिए कम से कम एक सही रिकॉर्ड चुनें।',
    },
    table: {
      invoice: 'बिल',
      consignee: 'ग्राहक / स्थान',
      value: 'कुल राशि',
      distanceMode: 'दूरी व माध्यम',
      vehicle: 'गाड़ी / ट्रांसपोर्टर',
      status: 'स्थिति',
      validity: 'EWB / वैधता',
      actions: 'कार्रवाई',
      emptyTitle: 'इस सूची में कोई ई-वे बिल रिकॉर्ड नहीं है',
      emptyBody: 'अन्य रिकॉर्ड देखने के लिए टैब बदलें या खोज साफ करें।',
      ewbNoLabel: 'EWB',
      validUntilLabel: 'वैधता',
      noVehicle: 'Part B बाकी',
      kmUnit: 'किमी',
    },
    modes: {
      road: 'सड़क (Road)',
      rail: 'रेल',
      air: 'हवाई',
      ship: 'जहाज',
      metro: 'मेट्रो रेल',
    },
    drawer: {
      title: 'Part A और Part B समीक्षा',
      close: 'बंद करें',
      partATitle: 'Part A — माल और बिल विवरण',
      partBTitle: 'Part B — परिवहन और गाड़ी विवरण',
      validationTitle: 'पोर्टल जांच परिणाम',
      blockingCount: '{count} ब्लॉकिंग',
      warningCount: '{count} चेतावनी',
      allChecksPassed: 'सभी जरूरी जांच पास — NIC Bulk JSON के लिए तैयार।',
      blockingLabel: 'ब्लॉकिंग',
      warningLabel: 'चेतावनी',
      fromParty: 'भेजने वाला (Consignor)',
      toParty: 'पाने वाला (Consignee)',
      docDetails: 'दस्तावेज़',
      invoiceValue: 'कुल बिल राशि',
      mainHsn: 'मुख्य HSN',
      transMode: 'परिवहन माध्यम',
      distanceKm: 'दूरी (किमी)',
      vehicleNo: 'गाड़ी नंबर',
      vehicleType: 'गाड़ी का प्रकार',
      vehicleRegular: 'सामान्य (200 किमी/दिन)',
      vehicleOdc: 'ODC — बड़ा माल (20 किमी/दिन)',
      transporterName: 'ट्रांसपोर्टर का नाम',
      transporterId: 'ट्रांसपोर्टर GSTIN / ID',
      transDocNo: 'LR / ट्रांसपोर्ट दस्तावेज़ नं.',
      transDocDate: 'दस्तावेज़ तिथि',
      saveChanges: 'Part B सहेजें',
      saving: 'सहेजा जा रहा है...',
      savedNotice: 'बदलाव सहेजे गए।',
      markReady: 'तैयार चिह्नित करें',
      markGenerated: 'EWB नंबर दर्ज करें',
      extendValidity: 'वैधता बढ़ाएं',
      cancelEwb: 'EWB रद्द करें',
      whatsappReminder: 'WhatsApp रिमाइंडर',
      whatsappCopied: 'संदेश कॉपी हो गया',
      whatsappOpen: 'WhatsApp खोलें',
    },
    markGeneratedDialog: {
      title: 'ई-वे बिल जनरेट दर्ज करें',
      subtitle:
        'ewaybillgst.gov.in पर JSON अपलोड करने के बाद 12-अंकों का EWB नंबर और समय दर्ज करें।',
      ewbNumberLabel: '12-अंकों का ई-वे बिल नंबर',
      ewbNumberPlaceholder: 'उदा. 381001234567',
      ewbNumberHint: 'ठीक 12 अंक होने चाहिए।',
      generatedAtLabel: 'जनरेट दिनांक व समय',
      cancel: 'रद्द करें',
      confirm: 'EWB नंबर सहेजें',
      invalidEwbError: 'कृपया सही 12-अंकों का ई-वे बिल नंबर दर्ज करें।',
    },
    extendDialog: {
      title: 'ई-वे बिल वैधता विस्तार दर्ज करें',
      subtitle: 'पोर्टल पर विस्तार के बाद बची दूरी और गाड़ी नंबर अपडेट करें।',
      windowNote:
        'नियम 138(10): समाप्ति से {before} घंटे पहले से {after} घंटे बाद तक वैधता बढ़ाई जा सकती है।',
      newDistanceLabel: 'बची हुई दूरी (किमी)',
      newVehicleLabel: 'गाड़ी नंबर',
      reasonLabel: 'विस्तार का कारण',
      cancel: 'रद्द करें',
      confirm: 'विस्तार सहेजें',
    },
    cancelDialog: {
      title: 'ई-वे बिल रिकॉर्ड रद्द करें',
      subtitle: 'पोर्टल पर रद्द करने के बाद GST Saathi में भी इसे रद्द के रूप में दर्ज करें।',
      reasonLabel: 'रद्द करने का कारण',
      cancel: 'सक्रिय रखें',
      confirm: 'रद्द करने की पुष्टि करें',
    },
    validation: {
      missingUserGstin: 'सप्लायर GSTIN (15 अक्षर) अधूरा या गलत है।',
      missingToGstin: 'प्राप्तकर्ता GSTIN (या अनरजिस्टर्ड के लिए URP) जरूरी है।',
      invalidFromPincode: 'भेजने का सही 6-अंकों का पिनकोड जरूरी है।',
      invalidToPincode: 'गंतव्य का सही 6-अंकों का पिनकोड जरूरी है।',
      missingDocNo: 'बिल / दस्तावेज़ नंबर जरूरी है।',
      docTooOld: 'बिल की तारीख {maxDays} दिन से पुरानी है (पोर्टल पर ब्लॉक)।',
      missingItems: 'Part A में कम से कम एक HSN आइटम जरूरी है।',
      distanceOutOfRange: 'दूरी 1 से {maxKm} किमी के बीच होनी चाहिए।',
      missingVehicleOrTransporter:
        '{shortKm} किमी से अधिक दूरी के लिए गाड़ी नंबर या ट्रांसपोर्टर ID जरूरी है।',
      shortDistancePartBOptional:
        'राज्य के भीतर {shortKm} किमी तक गाड़ी विवरण वैकल्पिक है।',
      belowThresholdWarning:
        'बिल राशि {threshold} सीमा से कम है — ई-वे बिल वैकल्पिक हो सकता है।',
      nearExpiryWarning: 'ई-वे बिल जल्द समाप्त होने वाला है — विस्तार की जांच करें।',
    },
    whatsappTemplate:
      'नमस्ते {party}, बिल {docNo} (₹{amount}) के लिए कृपया गाड़ी नंबर और दूरी भेजें ताकि हम GST Saathi पर ई-वे बिल तैयार कर सकें।',
  },
  portal: {
    pageTitle: 'माल भेजने और गाड़ी की जानकारी',
    pageSubtitle:
      'नीचे से बिल चुनें, ट्रक या टेम्पो नंबर डालें और अपने अकाउंटेंट को भेजें।',
    languageLabel: 'भाषा',
    pendingSectionTitle: 'गाड़ी नंबर के लिए रुके बिल',
    pendingSectionSubtitle: 'जानकारी भरने के लिए किसी भी बिल पर टैप करें।',
    activeSectionTitle: 'तैयार और सक्रिय पास',
    emptyPendingTitle: 'अभी कोई बिल बाकी नहीं है',
    emptyPendingBody: 'आपके सभी बड़े बिलों की गाड़ी जानकारी पहले ही दर्ज हो चुकी है।',
    selectConsignment: 'जानकारी भरें',
    selectedBadge: 'चुना गया',
    billNumber: 'बिल नं.',
    buyerName: 'ग्राहक',
    destination: 'डिलीवरी जगह',
    billAmount: 'बिल राशि',
    currentStatus: 'स्थिति',
    formTitle: 'गाड़ी और दूरी की जानकारी भरें',
    formSubtitle: 'बिल {docNo} ({buyer})',
    vehicleNoLabel: 'गाड़ी / ट्रक नंबर',
    vehicleNoPlaceholder: 'उदा. MH12AB1234',
    vehicleNoHint: 'बिना स्पेस के अक्षर और नंबर लिखें (जैसे MH12AB1234)।',
    modeLabel: 'माल किससे जा रहा है?',
    modes: {
      road: 'सड़क (ट्रक / टेम्पो)',
      rail: 'ट्रेन (रेल)',
      air: 'हवाई जहाज',
      ship: 'जहाज',
    },
    distanceLabel: 'अनुमानित दूरी (किमी)',
    distancePlaceholder: 'उदा. 145',
    distanceHint: 'आपकी दुकान से ग्राहक तक की अनुमानित दूरी।',
    transporterNameLabel: 'ट्रांसपोर्ट कंपनी का नाम (वैकल्पिक)',
    transporterNamePlaceholder: 'उदा. ओम लॉजिस्टिक्स',
    transporterGstinLabel: 'ट्रांसपोर्ट कंपनी का GST नंबर (वैकल्पिक)',
    transporterGstinPlaceholder: '{shortKm} किमी से कम दूरी पर जरूरी नहीं',
    optionalShortDistanceNote:
      'एक ही राज्य में {shortKm} किमी तक ट्रांसपोर्ट कंपनी की जानकारी वैकल्पिक है।',
    submitButton: 'अकाउंटेंट को जानकारी भेजें',
    submittingButton: 'सहेजा जा रहा है...',
    successBanner: 'गाड़ी की जानकारी सहेजी गई! अब आपके अकाउंटेंट पास तैयार कर सकते हैं।',
    errorInvalidVehicle: 'कृपया सही गाड़ी नंबर लिखें (उदाहरण MH12AB1234)।',
    errorInvalidDistance: 'कृपया 1 से {maxKm} किमी के बीच दूरी लिखें।',
    errorSaveFailed: 'अभी सहेजा नहीं जा सका। कृपया फिर से कोशिश करें।',
    ewbPassNumber: 'पास नं.',
    validTill: 'वैधता',
    noPassYet: 'पास नंबर प्रतीक्षित',
  },
};

export const ewayMr: EwayTranslations = {
  languageName: {
    en: 'English',
    hi: 'हिन्दी',
    mr: 'मराठी',
  },
  statuses: {
    needs_eway: 'ई-वे बिल आवश्यक',
    draft: 'मसुदा (Draft)',
    ready: 'पोर्टलसाठी तयार',
    generated: 'तयार झाले (Active)',
    expired: 'मुदत संपली',
    cancelled: 'रद्द केले',
  },
  accountant: {
    pageTitle: 'ई-वे बिल तयारी आणि ट्रॅकिंग',
    pageSubtitle:
      'Part A आणि Part B तपासा, ब्लॉकिंग त्रुटी दूर करा, NIC Bulk JSON डाउनलोड करा आणि १२-अंकी EWB क्रमांक नोंदवा.',
    backToClients: '← ग्राहकांकडे परत जा',
    tabs: {
      needsEway: 'ई-वे बिल आवश्यक',
      draftReady: 'मसुदा / तयार',
      generated: 'तयार / सक्रिय',
      expiredCancelled: 'मुदत संपली / रद्द',
    },
    metrics: {
      needsAction: 'ई-वे बिल आवश्यक',
      readyToExport: 'मसुदा / तयार',
      activeOnRoad: 'तयार / सक्रिय',
      expiringSoon: 'मुदत संपली / रद्द',
    },
    toolbar: {
      searchPlaceholder: 'बिल क्र., पार्टी, गाडी क्र. किंवा EWB क्र. शोधा...',
      selectAll: 'सर्व निवडा',
      selectedCount: '{count} निवडले',
      exportBulkJson: 'Bulk JSON डाउनलोड करा',
      exportHint: 'ब्लॉकिंग त्रुटी नसलेल्या निवडलेल्या बिलांची NIC JSON फाईल डाउनलोड करते.',
      noExportableSelected: 'निर्यातीसाठी किमान एक वैध नोंद निवडा.',
    },
    table: {
      invoice: 'बिल',
      consignee: 'ग्राहक / ठिकाण',
      value: 'एकूण रक्कम',
      distanceMode: 'अंतर व माध्यम',
      vehicle: 'गाडी / ट्रान्सपोर्टर',
      status: 'स्थिती',
      validity: 'EWB / वैधता',
      actions: 'कृती',
      emptyTitle: 'या यादीत कोणतीही ई-वे बिल नोंद नाही',
      emptyBody: 'इतर नोंदी पाहण्यासाठी टॅब बदला किंवा शोध बदला.',
      ewbNoLabel: 'EWB',
      validUntilLabel: 'वैधता',
      noVehicle: 'Part B बाकी',
      kmUnit: 'किमी',
    },
    modes: {
      road: 'रस्ता (Road)',
      rail: 'रेल्वे',
      air: 'हवाई',
      ship: 'जहाज',
      metro: 'मेट्रो रेल',
    },
    drawer: {
      title: 'Part A आणि Part B तपासणी',
      close: 'बंद करा',
      partATitle: 'Part A — माल आणि बिल तपशील',
      partBTitle: 'Part B — वाहतूक आणि गाडी तपशील',
      validationTitle: 'पोर्टल पूर्व-तपासणी',
      blockingCount: '{count} ब्लॉकिंग',
      warningCount: '{count} सूचना',
      allChecksPassed: 'सर्व आवश्यक तपासण्या पूर्ण — NIC Bulk JSON साठी तयार.',
      blockingLabel: 'ब्लॉकिंग',
      warningLabel: 'सूचना',
      fromParty: 'पाठवणारा (Consignor)',
      toParty: 'घेणारा (Consignee)',
      docDetails: 'दस्तऐवज',
      invoiceValue: 'एकूण बिल रक्कम',
      mainHsn: 'मुख्य HSN',
      transMode: 'वाहतूक माध्यम',
      distanceKm: 'अंतर (किमी)',
      vehicleNo: 'गाडी क्रमांक',
      vehicleType: 'गाडीचा प्रकार',
      vehicleRegular: 'सामान्य (200 किमी/दिवस)',
      vehicleOdc: 'ODC — मोठा माल (20 किमी/दिवस)',
      transporterName: 'ट्रान्सपोर्टरचे नाव',
      transporterId: 'ट्रान्सपोर्टर GSTIN / ID',
      transDocNo: 'LR / वाहतूक दस्तऐवज क्र.',
      transDocDate: 'दस्तऐवज दिनांक',
      saveChanges: 'Part B जतन करा',
      saving: 'जतन होत आहे...',
      savedNotice: 'बदल जतन केले.',
      markReady: 'तयार म्हणून नोंदवा',
      markGenerated: 'EWB क्रमांक नोंदवा',
      extendValidity: 'मुदत वाढवा',
      cancelEwb: 'EWB रद्द करा',
      whatsappReminder: 'WhatsApp रिमाइंडर',
      whatsappCopied: 'संदेश कॉपी झाला',
      whatsappOpen: 'WhatsApp उघडा',
    },
    markGeneratedDialog: {
      title: 'ई-वे बिल तयार झाल्याची नोंद करा',
      subtitle:
        'ewaybillgst.gov.in वर JSON अपलोड केल्यानंतर १२-अंकी EWB क्रमांक आणि वेळ नोंदवा.',
      ewbNumberLabel: '१२-अंकी ई-वे बिल क्रमांक',
      ewbNumberPlaceholder: 'उदा. 381001234567',
      ewbNumberHint: 'अचूक १२ अंक असणे आवश्यक आहे.',
      generatedAtLabel: 'तयार दिनांक व वेळ',
      cancel: 'रद्द करा',
      confirm: 'EWB क्रमांक जतन करा',
      invalidEwbError: 'कृपया वैध १२-अंकी ई-वे बिल क्रमांक प्रविष्ट करा.',
    },
    extendDialog: {
      title: 'ई-वे बिल मुदतवाढ नोंदवा',
      subtitle: 'पोर्टलवर मुदतवाढ केल्यानंतर उर्वरित अंतर आणि गाडी क्रमांक अद्यतनित करा.',
      windowNote:
        'नियम 138(10): मुदत संपण्यापूर्वी {before} तास ते नंतर {after} तासांपर्यंत मुदत वाढवता येते.',
      newDistanceLabel: 'उर्वरित अंतर (किमी)',
      newVehicleLabel: 'गाडी क्रमांक',
      reasonLabel: 'मुदतवाढीचे कारण',
      cancel: 'रद्द करा',
      confirm: 'मुदतवाढ जतन करा',
    },
    cancelDialog: {
      title: 'ई-वे बिल नोंद रद्द करा',
      subtitle: 'पोर्टलवर रद्द केल्यानंतर GST Saathi मध्येही रद्द म्हणून नोंदवा.',
      reasonLabel: 'रद्द करण्याचे कारण',
      cancel: 'सक्रिय ठेवा',
      confirm: 'रद्द करण्याची पुष्टी करा',
    },
    validation: {
      missingUserGstin: 'पुरवठादार GSTIN (15 अक्षरे) गहाळ किंवा अवैध आहे.',
      missingToGstin: 'प्राप्तकर्ता GSTIN (किंवा नोंदणी नसल्यास URP) आवश्यक आहे.',
      invalidFromPincode: 'मूळ ठिकाणाचा वैध ६-अंकी पिनकोड आवश्यक आहे.',
      invalidToPincode: 'गंतव्य ठिकाणाचा वैध ६-अंकी पिनकोड आवश्यक आहे.',
      missingDocNo: 'बिल / दस्तऐवज क्रमांक आवश्यक आहे.',
      docTooOld: 'बिलाची तारीख {maxDays} दिवसांपेक्षा जुनी आहे (पोर्टलवर ब्लॉक).',
      missingItems: 'Part A मध्ये किमान एक HSN आयटम आवश्यक आहे.',
      distanceOutOfRange: 'अंतर 1 ते {maxKm} किमी दरम्यान असावे.',
      missingVehicleOrTransporter:
        '{shortKm} किमी पेक्षा जास्त अंतरासाठी गाडी क्रमांक किंवा ट्रान्सपोर्टर ID आवश्यक आहे.',
      shortDistancePartBOptional:
        'राज्यांतर्गत {shortKm} किमी पर्यंत गाडी तपशील ऐच्छिक आहे.',
      belowThresholdWarning:
        'बिल रक्कम {threshold} मर्यादेपेक्षा कमी आहे — ई-वे बिल ऐच्छिक असू शकते.',
      nearExpiryWarning: 'ई-वे बिलाची मुदत लवकरच संपणार आहे — मुदतवाढ तपासा.',
    },
    whatsappTemplate:
      'नमस्कार {party}, बिल {docNo} (₹{amount}) साठी कृपया गाडी क्रमांक आणि अंतर पाठवा जेणेकरून आम्ही GST Saathi वर ई-वे बिल तयार करू शकू.',
  },
  portal: {
    pageTitle: 'माल पाठवणे आणि गाडीचा तपशील',
    pageSubtitle:
      'खालील यादीतून बिल निवडा, ट्रक किंवा टेम्पो क्रमांक भरा आणि तुमच्या अकाउंटंटला पाठवा.',
    languageLabel: 'भाषा',
    pendingSectionTitle: 'गाडी क्रमांकाची वाट पाहणारी बिले',
    pendingSectionSubtitle: 'तपशील भरण्यासाठी कोणत्याही बिलावर टॅप करा.',
    activeSectionTitle: 'पूर्ण आणि सक्रिय डिस्पॅच पास',
    emptyPendingTitle: 'सध्या कोणतेही बिल प्रलंबित नाही',
    emptyPendingBody: 'तुमच्या सर्व मोठ्या बिलांचे गाडी तपशील आधीच भरले आहेत.',
    selectConsignment: 'तपशील भरा',
    selectedBadge: 'निवडलेले',
    billNumber: 'बिल क्र.',
    buyerName: 'ग्राहक',
    destination: 'डिलिव्हरी ठिकाण',
    billAmount: 'बिल रक्कम',
    currentStatus: 'स्थिती',
    formTitle: 'वाहतूक तपशील भरा',
    formSubtitle: 'बिल {docNo} ({buyer})',
    vehicleNoLabel: 'गाडी / ट्रक क्रमांक',
    vehicleNoPlaceholder: 'उदा. MH12AB1234',
    vehicleNoHint: 'स्पेस न देता अक्षरे आणि अंक लिहा (उदा. MH12AB1234).',
    modeLabel: 'माल कसा पाठवला जात आहे?',
    modes: {
      road: 'रस्ता (ट्रक / टेम्पो)',
      rail: 'रेल्वे',
      air: 'विमान',
      ship: 'जहाज',
    },
    distanceLabel: 'अंदाजे अंतर (किमी)',
    distancePlaceholder: 'उदा. 145',
    distanceHint: 'तुमच्या दुकानापासून ग्राहकापर्यंतचे अंदाजे अंतर.',
    transporterNameLabel: 'ट्रान्सपोर्ट कंपनीचे नाव (ऐच्छिक)',
    transporterNamePlaceholder: 'उदा. ओम लॉजिस्टिक्स',
    transporterGstinLabel: 'ट्रान्सपोर्ट कंपनीचा GST क्रमांक (ऐच्छिक)',
    transporterGstinPlaceholder: '{shortKm} किमी पेक्षा कमी अंतरासाठी ऐच्छिक',
    optionalShortDistanceNote:
      'एकाच राज्यात {shortKm} किमी पर्यंत ट्रान्सपोर्ट कंपनीचा तपशील ऐच्छिक आहे.',
    submitButton: 'अकाउंटंटला तपशील पाठवा',
    submittingButton: 'जतन होत आहे...',
    successBanner: 'गाडीचा तपशील जतन झाला! आता तुमचे अकाउंटंट पास तयार करू शकतात.',
    errorInvalidVehicle: 'कृपया वैध गाडी क्रमांक लिहा (उदा. MH12AB1234).',
    errorInvalidDistance: 'कृपया 1 ते {maxKm} किमी दरम्यान अंतर लिहा.',
    errorSaveFailed: 'सध्या जतन करता आले नाही. कृपया पुन्हा प्रयत्न करा.',
    ewbPassNumber: 'पास क्र.',
    validTill: 'वैधता',
    noPassYet: 'पास क्रमांक प्रतीक्षेत',
  },
};

export const ewayDictionaries: Record<SupportedLanguage, EwayTranslations> = {
  en: ewayEn,
  hi: ewayHi,
  mr: ewayMr,
};

export function getEwayDictionary(lang: SupportedLanguage): EwayTranslations {
  return ewayDictionaries[lang] ?? ewayEn;
}

export function formatEwayMessage(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const val = params[key];
    return val !== undefined && val !== null ? String(val) : `{${key}}`;
  });
}
