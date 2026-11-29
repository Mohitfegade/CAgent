import { getAllFeatures, type LocalizedText } from './registry';

export type NextActionUrgency = 'critical' | 'high' | 'medium' | 'low';

export interface NextActionClientSnapshot {
  clientId: string;
  clientName: string;
  billsToReview: number;
  documentsWaiting: number;
  unreconciledPeriods: number;
  openCases: number;
  rupeesAtRisk: number;
  expiringEwayCount?: number;
  expiredExtensibleEwayCount?: number;
  ewayMissingPartBCount?: number;
  gstr3bBlockersCount?: number;
  gstr3bPaymentPending?: boolean;
  gstr3bCashPaise?: number;
  salesCount?: number;
  gstr2bImported?: boolean;
}

export interface NextActionDeadlines {
  daysToGstr1: number;   // 11th
  daysToGstr2b: number;  // 14th
  daysToGstr3b: number;  // 20th
}

export interface NextActionItem {
  id: string;
  clientId: string;
  clientName: string;
  featureId: string;
  urgency: NextActionUrgency;
  score: number;
  title: LocalizedText;
  reason: LocalizedText;
  ctaLabel: LocalizedText;
  href: string;
  dueLabel?: string;
}

/**
 * Computes statutory days remaining to 11th (GSTR-1), 14th (GSTR-2B), and 20th (GSTR-3B)
 * from a reference Date in IST.
 */
export function getStatutoryCountdowns(now: Date = new Date()): NextActionDeadlines {
  const istMs = now.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth();
  const day = ist.getUTCDate();

  const daysUntil = (targetDay: number): number => {
    if (day <= targetDay) return targetDay - day;
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return daysInMonth - day + targetDay;
  };

  return {
    daysToGstr1: daysUntil(11),
    daysToGstr2b: daysUntil(14),
    daysToGstr3b: daysUntil(20),
  };
}

/**
 * Pure deterministic "Do this next" ranking engine across all clients.
 * Scores each actionable item by statutory proximity, financial risk, and blocking severity.
 */
export function rankNextActions(
  clients: NextActionClientSnapshot[],
  options?: { now?: Date; limit?: number }
): NextActionItem[] {
  const now = options?.now ?? new Date();
  const deadlines = getStatutoryCountdowns(now);
  const actions: NextActionItem[] = [];

  for (const c of clients) {
    // 1. E-Way expiring within 6h or in 8h extension window (immediate operational urgency)
    if ((c.expiredExtensibleEwayCount ?? 0) > 0 || (c.expiringEwayCount ?? 0) > 0) {
      const count = (c.expiredExtensibleEwayCount ?? 0) + (c.expiringEwayCount ?? 0);
      actions.push({
        id: `eway-urgent-${c.clientId}`,
        clientId: c.clientId,
        clientName: c.clientName,
        featureId: 'eway-bill-prep',
        urgency: 'critical',
        score: 1000 + count * 40,
        title: {
          en: `Extend or dispatch ${count} urgent E-Way bill(s)`,
          hi: `${count} तत्काल ई-वे बिल बढ़ाएं या भेजें`,
          mr: `${count} तातडीचे ई-वे बिल वाढवा किंवा पाठवा`,
        },
        reason: {
          en: 'Expiring within 6 hours or inside 8-hour extension window',
          hi: '6 घंटे में समाप्त होने वाला या 8 घंटे की विस्तार सीमा में',
          mr: '६ तासांत संपणारे किंवा ८ तासांच्या मुदतवाढ वेळेत',
        },
        ctaLabel: { en: 'Open E-Way', hi: 'ई-वे खोलें', mr: 'ई-वे उघडा' },
        href: `/app/clients/${c.clientId}/eway`,
        dueLabel: 'Urgent (<6h)',
      });
    }

    // 2. GSTR-3B blockers or cash payment pending near the 20th
    if ((c.gstr3bBlockersCount ?? 0) > 0 || c.gstr3bPaymentPending) {
      const proximityBoost = Math.max(0, 20 - deadlines.daysToGstr3b) * 20;
      const blockers = c.gstr3bBlockersCount ?? 0;
      actions.push({
        id: `gstr3b-${c.clientId}`,
        clientId: c.clientId,
        clientName: c.clientName,
        featureId: 'gstr3b-prefiling',
        urgency: deadlines.daysToGstr3b <= 3 || blockers > 0 ? 'critical' : 'high',
        score: 750 + proximityBoost + blockers * 30,
        title: {
          en: blockers > 0
            ? `Resolve ${blockers} GSTR-3B pre-filing diff(s)`
            : 'Verify GSTR-3B & share PMT-06 challan',
          hi: blockers > 0
            ? `${blockers} GSTR-3B अंतर हल करें`
            : 'GSTR-3B जांचें और PMT-06 चालान भेजें',
          mr: blockers > 0
            ? `${blockers} GSTR-3B फरक सोडवा`
            : 'GSTR-3B तपासा आणि PMT-06 चलन पाठवा',
        },
        reason: {
          en: `GSTR-3B due in ${deadlines.daysToGstr3b} day(s) (20th)`,
          hi: `GSTR-3B अंतिम तिथि ${deadlines.daysToGstr3b} दिन में (20 तारीख)`,
          mr: `GSTR-3B अंतिम तारीख ${deadlines.daysToGstr3b} दिवसांत (२० तारीख)`,
        },
        ctaLabel: { en: 'Check GSTR-3B', hi: '3B जांचें', mr: '3B तपासा' },
        href: `/app/clients/${c.clientId}/gstr3b`,
        dueLabel: `${deadlines.daysToGstr3b}d to 20th`,
      });
    }

    // 3. Purchase bills needing human OCR review
    if (c.billsToReview > 0) {
      actions.push({
        id: `review-bills-${c.clientId}`,
        clientId: c.clientId,
        clientName: c.clientName,
        featureId: 'bill-review',
        urgency: c.billsToReview >= 5 ? 'high' : 'medium',
        score: 600 + c.billsToReview * 25,
        title: {
          en: `Review ${c.billsToReview} extracted purchase bill(s)`,
          hi: `${c.billsToReview} खरीद बिलों की OCR समीक्षा करें`,
          mr: `${c.billsToReview} खरेदी बिलांची OCR तपासणी करा`,
        },
        reason: {
          en: 'Required before ITC reconciliation and GSTR-3B Table 4',
          hi: 'ITC मिलान और GSTR-3B तालिका 4 से पहले जरूरी',
          mr: 'ITC जुळवणी आणि GSTR-3B तक्ता ४ पूर्वी आवश्यक',
        },
        ctaLabel: { en: 'Review Bills', hi: 'बिल जांचें', mr: 'बिले तपासा' },
        href: `/app/clients/${c.clientId}/bills`,
      });
    }

    // 4. Open supplier cases / ITC at risk
    if (c.openCases > 0 || c.rupeesAtRisk > 0) {
      const riskScore = Math.min(300, Math.floor(c.rupeesAtRisk / 1000));
      actions.push({
        id: `cases-${c.clientId}`,
        clientId: c.clientId,
        clientName: c.clientName,
        featureId: 'supplier-cases',
        urgency: c.rupeesAtRisk >= 10000 ? 'high' : 'medium',
        score: 500 + c.openCases * 30 + riskScore,
        title: {
          en: `Follow up ${c.openCases || 1} supplier ITC mismatch(es)`,
          hi: `${c.openCases || 1} सप्लायर ITC अंतर पर फॉलो-अप करें`,
          mr: `${c.openCases || 1} पुरवठादार ITC तफावतीवर पाठपुरावा करा`,
        },
        reason: {
          en: `₹${c.rupeesAtRisk.toLocaleString('en-IN')} ITC at risk before 14th/20th`,
          hi: `₹${c.rupeesAtRisk.toLocaleString('en-IN')} ITC जोखिम में`,
          mr: `₹${c.rupeesAtRisk.toLocaleString('en-IN')} ITC धोक्यात`,
        },
        ctaLabel: { en: 'Open Cases', hi: 'केस खोलें', mr: 'प्रकरणे उघडा' },
        href: `/app/clients/${c.clientId}/cases`,
      });
    }

    // 5. GSTR-2B import / Reconciliation pending
    if (c.unreconciledPeriods > 0) {
      const proximityBoost = Math.max(0, 14 - deadlines.daysToGstr2b) * 15;
      actions.push({
        id: `recon-${c.clientId}`,
        clientId: c.clientId,
        clientName: c.clientName,
        featureId: c.gstr2bImported ? 'itc-reconciliation' : 'gstr2b-import',
        urgency: deadlines.daysToGstr2b <= 2 ? 'high' : 'medium',
        score: 400 + proximityBoost + c.unreconciledPeriods * 20,
        title: c.gstr2bImported
          ? {
              en: 'Run 4-pass ITC reconciliation & IMS review',
              hi: '4-पास ITC मिलान और IMS समीक्षा चलाएं',
              mr: '४-पास ITC जुळवणी आणि IMS तपासणी चालवा',
            }
          : {
              en: 'Import GSTR-2B portal statement',
              hi: 'पोर्टल से GSTR-2B स्टेटमेंट इम्पोर्ट करें',
              mr: 'पोर्टलवरून GSTR-2B स्टेटमेंट इम्पोर्ट करा',
            },
        reason: {
          en: `GSTR-2B cycle (${deadlines.daysToGstr2b}d to 14th)`,
          hi: `GSTR-2B चक्र (14 तारीख में ${deadlines.daysToGstr2b} दिन)`,
          mr: `GSTR-2B चक्र (१४ तारखेला ${deadlines.daysToGstr2b} दिवस)`,
        },
        ctaLabel: c.gstr2bImported
          ? { en: 'Reconcile', hi: 'मिलान करें', mr: 'जुळवणी करा' }
          : { en: 'Import 2B', hi: '2B इम्पोर्ट', mr: '2B इम्पोर्ट' },
        href: c.gstr2bImported
          ? `/app/clients/${c.clientId}/reconciliation`
          : `/app/clients/${c.clientId}/gstr2b`,
      });
    }

    // 6. E-Way missing Part B
    if ((c.ewayMissingPartBCount ?? 0) > 0) {
      actions.push({
        id: `eway-partb-${c.clientId}`,
        clientId: c.clientId,
        clientName: c.clientName,
        featureId: 'eway-bill-prep',
        urgency: 'medium',
        score: 350 + (c.ewayMissingPartBCount ?? 0) * 15,
        title: {
          en: `Collect vehicle Part B for ${c.ewayMissingPartBCount} consignment(s)`,
          hi: `${c.ewayMissingPartBCount} शिपमेंट के लिए वाहन पार्ट B जोड़ें`,
          mr: `${c.ewayMissingPartBCount} मालासाठी गाडीचा भाग B भरा`,
        },
        reason: {
          en: 'Required before generating bulk E-Way JSON',
          hi: 'बल्क ई-वे JSON से पहले आवश्यक',
          mr: 'बल्क ई-वे JSON काढण्यापूर्वी आवश्यक',
        },
        ctaLabel: { en: 'Update Part B', hi: 'पार्ट B भरें', mr: 'भाग B भरा' },
        href: `/app/clients/${c.clientId}/eway`,
      });
    }

    // 7. Documents waiting OCR
    if (c.documentsWaiting > 0) {
      actions.push({
        id: `docs-waiting-${c.clientId}`,
        clientId: c.clientId,
        clientName: c.clientName,
        featureId: 'purchase-bills-upload',
        urgency: 'low',
        score: 200 + c.documentsWaiting * 10,
        title: {
          en: `Check ${c.documentsWaiting} document(s) in extraction queue`,
          hi: `OCR कतार में ${c.documentsWaiting} दस्तावेज़ जांचें`,
          mr: `OCR रांगेतील ${c.documentsWaiting} कागदपत्रे तपासा`,
        },
        reason: {
          en: 'Uploaded bills awaiting extraction completion',
          hi: 'अपलोड किए गए बिल OCR प्रक्रिया में हैं',
          mr: 'अपलोड केलेली बिले OCR प्रक्रियेत आहेत',
        },
        ctaLabel: { en: 'View Bills', hi: 'बिल देखें', mr: 'बिले पहा' },
        href: `/app/clients/${c.clientId}/bills`,
      });
    }
  }

  // Deterministic sort: highest score first, then clientName, then id
  actions.sort(
    (a, b) =>
      b.score - a.score ||
      a.clientName.localeCompare(b.clientName) ||
      a.id.localeCompare(b.id)
  );

  // Sanity guard: every featureId must exist in registry
  const validFeatureIds = new Set(getAllFeatures({ includeHidden: true }).map((f) => f.id));
  const filtered = actions.filter((a) => validFeatureIds.has(a.featureId));

  return options?.limit ? filtered.slice(0, options.limit) : filtered;
}

export interface OwnerPortalNextActionInput {
  clientId: string;
  pendingEwayPartBCount: number;
  taxPayablePaise: number;
  daysToGstr3b: number;
  unapprovedBillsCount: number;
}

/**
 * Computes the single plain-language primary action card for the Shop Owner Portal (`/portal`).
 */
export function getOwnerPrimaryNextAction(
  input: OwnerPortalNextActionInput
): NextActionItem {
  const q = `?client=${encodeURIComponent(input.clientId)}`;

  if (input.pendingEwayPartBCount > 0) {
    return {
      id: `owner-eway-${input.clientId}`,
      clientId: input.clientId,
      clientName: '',
      featureId: 'portal-eway',
      urgency: 'high',
      score: 900,
      title: {
        en: `Add vehicle number for ${input.pendingEwayPartBCount} dispatch`,
        hi: `${input.pendingEwayPartBCount} गाड़ी का नंबर दर्ज करें`,
        mr: `${input.pendingEwayPartBCount} मालासाठी गाडी क्रमांक भरा`,
      },
      reason: {
        en: 'Your accountant prepared the bill. Add truck number & km to dispatch.',
        hi: 'आपके सीए ने बिल तैयार कर दिया है। भेजने के लिए गाड़ी नंबर और दूरी डालें।',
        mr: 'तुमच्या सीए ने बिल तयार केले आहे. माल पाठवण्यासाठी गाडी क्रमांक व अंतर भरा.',
      },
      ctaLabel: { en: 'Enter Vehicle Details', hi: 'गाड़ी विवरण भरें', mr: 'गाडी तपशील भरा' },
      href: `/portal/eway${q}`,
    };
  }

  if (input.taxPayablePaise > 0 && input.daysToGstr3b <= 10) {
    const rupees = Math.round(input.taxPayablePaise / 100).toLocaleString('en-IN');
    return {
      id: `owner-tax-${input.clientId}`,
      clientId: input.clientId,
      clientName: '',
      featureId: 'portal-tax-summary',
      urgency: input.daysToGstr3b <= 3 ? 'critical' : 'high',
      score: 800,
      title: {
        en: `Tax to pay this month: ₹${rupees}`,
        hi: `इस महीने भरना है: ₹${rupees} टैक्स`,
        mr: `या महिन्यात भरायचा कर: ₹${rupees}`,
      },
      reason: {
        en: `Due in ${input.daysToGstr3b} day(s) (20th). Check your simple summary.`,
        hi: `${input.daysToGstr3b} दिन में अंतिम तिथि (20 तारीख)। सरल विवरण देखें।`,
        mr: `${input.daysToGstr3b} दिवसांत अंतिम तारीख (२० तारीख). सोपा हिशोब पहा.`,
      },
      ctaLabel: { en: 'View Tax to Pay', hi: 'टैक्स देखें', mr: 'कर पहा' },
      href: `/portal/tax-summary${q}`,
    };
  }

  return {
    id: `owner-upload-${input.clientId}`,
    clientId: input.clientId,
    clientName: '',
    featureId: 'portal-bills',
    urgency: 'medium',
    score: 500,
    title: {
      en: 'Send a new purchase bill photo',
      hi: 'नए खरीद बिल की फ़ोटो भेजें',
      mr: 'नवीन खरेदी बिलाचा फोटो पाठवा',
    },
    reason: {
      en:
        input.unapprovedBillsCount > 0
          ? `${input.unapprovedBillsCount} bill(s) are being checked by your accountant.`
          : 'Snap any supplier bill so your accountant can claim your GST credit.',
      hi:
        input.unapprovedBillsCount > 0
          ? `${input.unapprovedBillsCount} बिल की जांच आपके सीए द्वारा जारी है।`
          : 'जीएसटी क्रेडिट पाने के लिए सप्लायर बिल की फ़ोटो भेजें।',
      mr:
        input.unapprovedBillsCount > 0
          ? `${input.unapprovedBillsCount} बिले तुमचे सीए तपासत आहेत.`
          : 'GST क्रेडिट मिळवण्यासाठी बिलाचा फोटो पाठवा.',
    },
    ctaLabel: { en: 'Upload Bill Photo', hi: 'बिल फ़ोटो भेजें', mr: 'बिल फोटो पाठवा' },
    href: `/portal/bills${q}`,
  };
}
