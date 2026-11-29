'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { findFeatureByRoute, type FeatureRole, type LocalizedText } from '@/lib/nav/registry';
import { logFeatureUsageAction } from '@/lib/nav/usage';
import { getNavStrings } from '@/lib/i18n/nav';
import { getTourStrings } from '@/lib/i18n/tour';
import type { TourProgressStatus } from '@/lib/tour/machine';
import type { SupportedLanguage } from '@/lib/i18n/types';

interface TourStep {
  title: LocalizedText;
  body: LocalizedText;
  targetHint: LocalizedText;
}

const ACCOUNTANT_TOUR_STEPS: TourStep[] = [
  {
    title: {
      en: '1. Monthly Workflow Sidebar',
      hi: '1. मासिक कार्यप्रवाह साइडबार',
      mr: '1. मासिक कार्यपद्धती साइडबार',
    },
    body: {
      en: 'Navigation follows your real GST month: Collect → Review → Reconcile → Prepare → Pay & File → Follow-up.',
      hi: 'मेनू आपके GST महीने के क्रम में है: संग्रह → समीक्षा → मिलान → तैयारी → भुगतान → फॉलो-अप।',
      mr: 'मेनू तुमच्या GST महिन्याच्या क्रमाने आहे: गोळा करा → तपासणी → जुळवणी → तयारी → कर भरणा → पाठपुरावा.',
    },
    targetHint: { en: 'Left Sidebar / Mobile Menu', hi: 'बायां साइडबार / मेनू', mr: 'डावा साइडबार / मेनू' },
  },
  {
    title: {
      en: '2. "Do This Next" Priority Card',
      hi: '2. "आगे यह करें" प्राथमिकता कार्ड',
      mr: '2. "पुढे हे करा" प्राधान्य कार्ड',
    },
    body: {
      en: 'Ranked daily actions across all clients based on the 11th, 14th, 20th deadlines, E-Way expiry, and ITC risk.',
      hi: '11, 14, 20 तारीख और ई-वे समाप्ति के अनुसार सबसे जरूरी काम सबसे ऊपर दिखते हैं।',
      mr: '११, १४, २० तारीख आणि ई-वे मुदतीनुसार सर्वात तातडीची कामे वर दिसतात.',
    },
    targetHint: { en: 'Cockpit Home (/app)', hi: 'कॉकपिट होम (/app)', mr: 'मुख्य डॅशबोर्ड (/app)' },
  },
  {
    title: {
      en: '3. Quick Jump with Ctrl/Cmd + K',
      hi: '3. Ctrl/Cmd + K से तुरंत खोजें',
      mr: '3. Ctrl/Cmd + K ने त्वरित शोधा',
    },
    body: {
      en: 'Jump straight to any feature, client GSTIN, invoice number, or supplier case in 1–2 keystrokes.',
      hi: 'किसी भी फीचर, क्लाइंट, बिल नंबर या केस पर सीधे पहुंचें।',
      mr: 'कोणतीही सुविधा, क्लायंट, बिल क्रमांक किंवा प्रकरणावर थेट जा.',
    },
    targetHint: { en: 'Top Search Bar', hi: 'शीर्ष खोज बटन', mr: 'वरचा शोध बटण' },
  },
  {
    title: {
      en: '4. Client Tabs & Pre-Filing Checks',
      hi: '4. क्लाइंट टैब व प्री-फाइल जांच',
      mr: '4. क्लायंट टॅब व प्री-फायलिंग तपासणी',
    },
    body: {
      en: 'Inside any client, switch cleanly across Bills, Outward Sales, GSTR-2B, Reconciliation, E-Way, and GSTR-3B.',
      hi: 'हर क्लाइंट में बिल, बिक्री, 2B, मिलान, ई-वे और GSTR-3B टैब क्रम से मिलते हैं।',
      mr: 'प्रत्येक क्लायंटमध्ये बिले, विक्री, 2B, जुळवणी, ई-वे आणि GSTR-3B टॅब क्रमाने मिळतात.',
    },
    targetHint: { en: 'Client Workspace Tabs', hi: 'क्लाइंट टैब बार', mr: 'क्लायंट टॅब बार' },
  },
  {
    title: {
      en: '5. Human-in-the-Loop Safety',
      hi: '5. सुरक्षित मानव-नियंत्रित फाइलिंग',
      mr: '5. सुरक्षित मानवी-नियंत्रित फायलिंग',
    },
    body: {
      en: 'GST Saathi never auto-files or uses AI for tax math. Review deterministic flags, export JSON/workings, and file on the portal.',
      hi: 'GST Saathi कभी ऑटो-फाइल नहीं करता। जांच के बाद कार्यपत्रक/JSON निर्यात कर पोर्टल पर फाइल करें।',
      mr: 'GST Saathi कधीही ऑटो-फाइल करत नाही. तपासणीनंतर वर्कशीट/JSON काढून पोर्टलवर फाइल करा.',
    },
    targetHint: { en: 'Help (?) anytime', hi: 'कभी भी (?) मदद खोलें', mr: 'केव्हाही (?) मदत उघडा' },
  },
];

const OWNER_TOUR_STEPS: TourStep[] = [
  {
    title: {
      en: '1. One Clear Action on Home',
      hi: '1. होम पर एक स्पष्ट कार्य',
      mr: '1. मुख्य पानावर एक सोपे काम',
    },
    body: {
      en: 'Your home screen always tells you the single most important thing to do today.',
      hi: 'होम स्क्रीन आपको हमेशा आज का सबसे जरूरी काम सरल भाषा में बताती है।',
      mr: 'मुख्य स्क्रीन तुम्हाला आजचे सर्वात महत्त्वाचे काम सोप्या भाषेत सांगते.',
    },
    targetHint: { en: 'Home', hi: 'होम', mr: 'मुख्य' },
  },
  {
    title: {
      en: '2. Send Bill Photos Easily',
      hi: '2. बिल की फ़ोटो आसानी से भेजें',
      mr: '2. बिलाचा फोटो सहज पाठवा',
    },
    body: {
      en: 'Tap Upload to snap a purchase bill photo so your accountant can claim your GST credit.',
      hi: 'अपलोड दबाएं और सप्लायर बिल की फ़ोटो भेजें।',
      mr: 'अपलोड दाबून सप्लायर बिलाचा फोटो पाठवा.',
    },
    targetHint: { en: 'Upload & My Bills', hi: 'अपलोड व मेरे बिल', mr: 'अपलोड व माझी बिले' },
  },
  {
    title: {
      en: '3. See "Kitna Tax Bharna Hai"',
      hi: '3. देखें "कितना टैक्स भरना है"',
      mr: '3. पहा "किती कर भरायचा आहे"',
    },
    body: {
      en: 'Check your monthly tax payable amount and due date countdown without confusing jargon.',
      hi: 'बिना कठिन शब्दों के इस महीने का कर और अंतिम तिथि देखें।',
      mr: 'अवघड शब्दांशिवाय या महिन्याचा कर आणि अंतिम तारीख पहा.',
    },
    targetHint: { en: 'To Pay Tab', hi: 'टैक्स भरें टैब', mr: 'कर भरा टॅब' },
  },
  {
    title: {
      en: '4. Enter Vehicle Number for Dispatch',
      hi: '4. माल भेजने के लिए गाड़ी नंबर डालें',
      mr: '4. मालासाठी गाडी क्रमांक भरा',
    },
    body: {
      en: 'Tap Transport to enter truck number and km distance for your E-Way bill.',
      hi: 'ई-वे बिल के लिए गाड़ी नंबर और किलोमीटर भरें।',
      mr: 'ई-वे बिलासाठी गाडी क्रमांक आणि अंतर भरा.',
    },
    targetHint: { en: 'Transport Tab', hi: 'गाड़ी टैब', mr: 'वाहतूक टॅब' },
  },
  {
    title: {
      en: '5. Switch Language Anytime',
      hi: '5. कभी भी भाषा बदलें',
      mr: '5. केव्हाही भाषा बदला',
    },
    body: {
      en: 'Use EN / हिंदी / मराठी buttons at the top whenever you prefer.',
      hi: 'ऊपर दिए गए EN / हिंदी / मराठी बटन से भाषा चुनें।',
      mr: 'वर दिलेल्या EN / हिंदी / मराठी बटणावरून भाषा निवडा.',
    },
    targetHint: { en: 'EN / हि / म', hi: 'EN / हि / म', mr: 'EN / हि / म' },
  },
];

interface HelpAndTourDrawerProps {
  role: FeatureRole;
  lang: SupportedLanguage;
  helpOpen: boolean;
  onCloseHelp: () => void;
  tourOpen: boolean;
  onStartTour: () => void;
  onCloseTour: () => void;
  onShowChecklist?: () => void;
  tourStatus?: TourProgressStatus;
  hasWhatsNew?: boolean;
  onStartWhatsNew?: () => void;
  onStartTourAtFeature?: (featureId: string) => void;
  useExternalTour?: boolean;
}

export function HelpAndTourDrawer({
  role,
  lang,
  helpOpen,
  onCloseHelp,
  tourOpen,
  onStartTour,
  onCloseTour,
  onShowChecklist,
  tourStatus = 'not_started',
  hasWhatsNew = false,
  onStartWhatsNew,
  onStartTourAtFeature,
  useExternalTour = false,
}: HelpAndTourDrawerProps) {
  const pathname = usePathname();
  const strings = getNavStrings(lang);
  const tourStrings = getTourStrings(lang);
  const feature = findFeatureByRoute(pathname ?? '/app');
  const [tourStep, setTourStep] = useState(0);
  const closeHelpBtnRef = useRef<HTMLButtonElement>(null);
  const tourNextBtnRef = useRef<HTMLButtonElement>(null);

  const steps = role === 'owner' ? OWNER_TOUR_STEPS : ACCOUNTANT_TOUR_STEPS;
  const primaryTourLabel =
    tourStatus === 'in_progress' || tourStatus === 'skipped'
      ? tourStrings.resumeTourLabel
      : tourStatus === 'completed'
        ? tourStrings.replayTourLabel
        : tourStrings.takeTheTour;

  useEffect(() => {
    if (helpOpen) {
      if (feature) {
        void logFeatureUsageAction({ featureId: feature.id, event: 'help_open' });
      }
      setTimeout(() => closeHelpBtnRef.current?.focus(), 20);
    }
  }, [helpOpen, feature]);

  useEffect(() => {
    if (tourOpen) {
      const timer = setTimeout(() => tourNextBtnRef.current?.focus(), 20);
      return () => clearTimeout(timer);
    }
  }, [tourOpen]);

  const handleCloseTour = () => {
    setTourStep(0);
    onCloseTour();
  };

  const currentStep = steps[tourStep] ?? steps[0];

  return (
    <>
      {/* "?" Contextual Help Drawer */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-ink/40"
          role="dialog"
          aria-modal="true"
          aria-label={strings.helpTitle}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseHelp();
          }}
        >
          <div className="w-full max-w-md bg-background border-l border-line h-full p-6 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <h2 className="text-lg font-bold text-ink">{strings.helpTitle}</h2>
                <button
                  ref={closeHelpBtnRef}
                  type="button"
                  onClick={onCloseHelp}
                  className="min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-medium text-ink hover:bg-background"
                >
                  {strings.closeLabel}
                </button>
              </div>

              {feature ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
                    <div className="text-base font-semibold text-ink">
                      {feature.labels[lang]}
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                        {strings.whatItDoesLabel}
                      </div>
                      <p className="text-sm text-ink mt-0.5">{feature.whatItDoes[lang]}</p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                        {strings.whenToUseLabel}
                      </div>
                      <p className="text-sm text-ink mt-0.5">{feature.whenToUse[lang]}</p>
                    </div>
                  </div>

                  {feature.prerequisites.length > 0 && (
                    <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                        {strings.prerequisitesLabel}
                      </div>
                      <ul className="space-y-2">
                        {feature.prerequisites.map((req) => (
                          <li key={req.id} className="text-sm text-ink flex items-center justify-between gap-2">
                            <span>{req.label[lang]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted">
                  GST Saathi workspace guidance is ready.
                </p>
              )}

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onCloseHelp();
                    onStartTour();
                  }}
                  className="w-full min-h-12 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover transition-colors"
                >
                  {primaryTourLabel}
                </button>

                {hasWhatsNew && onStartWhatsNew && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseHelp();
                      onStartWhatsNew();
                    }}
                    className="w-full min-h-12 rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-warning/20 transition-colors flex items-center justify-center gap-2"
                  >
                    <span className="rounded-full bg-warning text-ink px-2 py-0.5 text-[11px] font-bold">
                      {tourStrings.whatsNewBadge}
                    </span>
                    <span>{tourStrings.whatsNewCta}</span>
                  </button>
                )}

                {feature && onStartTourAtFeature && feature.rolesAllowed.includes(role) && feature.status !== 'hidden' && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseHelp();
                      onStartTourAtFeature(feature.id);
                    }}
                    className="w-full min-h-12 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-accent hover:border-accent transition-colors"
                  >
                    {tourStrings.showMeThisFeature}
                  </button>
                )}

                {feature && role !== 'owner' && feature.status !== 'hidden' && (
                  <Link
                    href={`/app/features/${encodeURIComponent(feature.id)}?from=tour&step=${encodeURIComponent(feature.id)}`}
                    onClick={onCloseHelp}
                    className="w-full min-h-12 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-background transition-colors inline-flex items-center justify-center"
                  >
                    {tourStrings.readInDetail} →
                  </Link>
                )}

                {onShowChecklist && role !== 'owner' && (
                  <button
                    type="button"
                    onClick={() => {
                      onShowChecklist();
                      onCloseHelp();
                    }}
                    className="w-full min-h-12 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-background transition-colors"
                  >
                    {strings.showChecklist}
                  </button>
                )}

                {role !== 'owner' && (
                  <Link
                    href="/app/features"
                    onClick={onCloseHelp}
                    className="w-full min-h-12 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-background transition-colors inline-flex items-center justify-center"
                  >
                    {strings.allFeaturesTitle} →
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Legacy 5-Step Product Tour fallback (only when external InteractiveAppTour is not mounted) */}
      {!useExternalTour && tourOpen && currentStep && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={currentStep.title[lang]}
          onKeyDown={(e) => {
            if (e.key === 'Escape') handleCloseTour();
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-line bg-background p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>
                {strings.tourStepOf
                  .replace('{step}', String(tourStep + 1))
                  .replace('{total}', String(steps.length))}
              </span>
              <span className="rounded-full bg-surface border border-line px-2.5 py-0.5 text-ink">
                {currentStep.targetHint[lang]}
              </span>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-bold text-ink">{currentStep.title[lang]}</h3>
              <p className="text-sm text-muted leading-relaxed">{currentStep.body[lang]}</p>
            </div>

            {/* Progress dots */}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {steps.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-2 rounded-full transition-all ${
                    idx === tourStep ? 'w-6 bg-accent' : 'w-2 bg-line'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleCloseTour}
                className="min-h-12 px-3 rounded-lg text-sm font-medium text-muted hover:text-ink"
              >
                {strings.tourSkip}
              </button>

              <div className="flex items-center gap-2">
                {tourStep > 0 && (
                  <button
                    type="button"
                    onClick={() => setTourStep((s) => Math.max(0, s - 1))}
                    className="min-h-12 px-4 rounded-lg border border-line bg-surface text-sm font-medium text-ink hover:bg-background"
                  >
                    {strings.tourBack}
                  </button>
                )}
                <button
                  ref={tourNextBtnRef}
                  type="button"
                  onClick={() => {
                    if (tourStep + 1 < steps.length) {
                      setTourStep((s) => s + 1);
                    } else {
                      handleCloseTour();
                    }
                  }}
                  className="min-h-12 px-5 rounded-lg bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover"
                >
                  {tourStep + 1 < steps.length ? strings.tourNext : strings.tourFinish}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
