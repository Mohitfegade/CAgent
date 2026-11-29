'use client';

import React, { useState, useRef, useEffect, useCallback, useId, useMemo } from 'react';
import { useTranslation } from '@/lib/i18n/context';

export type SupportedVoiceLang = 'en' | 'hi' | 'mr';

export type VoiceRecorderState =
  | 'idle'
  | 'recording'
  | 'paused'
  | 'preview'
  | 'uploading'
  | 'success';

export interface VoiceNoteRecorderProps {
  /** Document ID to link the voice note to */
  documentId?: string;
  /** Active language code override ('en' | 'hi' | 'mr') */
  lang?: SupportedVoiceLang;
  /** Custom prompt text (defaults to localized "Tell us about this bill") */
  prompt?: string;
  /** Custom subtitle text */
  subtitle?: string;
  /** Primary upload handler called on save/submit */
  onUpload?: (audio: Blob | File, documentId: string) => Promise<void> | void;
  /** Alias for onUpload for convenience */
  onSave?: (audio: Blob | File, documentId: string) => Promise<void> | void;
  /** Optional callback fired when audio recording or file selection is discarded */
  onDiscard?: () => void;
  /** Maximum recording duration in seconds (defaults to 120 seconds = 2 minutes) */
  maxDurationSeconds?: number;
  /** Force file picker fallback mode (useful for testing or low-end Android browsers) */
  forceFallback?: boolean;
  /** Initial recorder state for deterministic testing */
  initialState?: VoiceRecorderState;
  /** Preloaded audio Blob or File for testing preview/upload states */
  initialAudio?: Blob | File | null;
  /** Additional CSS class names */
  className?: string;
}

export const MAX_RECORDING_DURATION_SECONDS = 120; // 2 minutes

export const VOICE_RECORDER_STRINGS: Record<
  SupportedVoiceLang,
  {
    prompt: string;
    subtitle: string;
    startRecording: string;
    stopRecording: string;
    pauseRecording: string;
    resumeRecording: string;
    discard: string;
    play: string;
    pause: string;
    saveAndAttach: string;
    uploading: string;
    saved: string;
    recordAnother: string;
    filePickerLabel: string;
    filePickerHelper: string;
    fallbackNotice: string;
    maxDurationNotice: string;
    micPermissionDenied: string;
    recordingIndicator: string;
    previewTitle: string;
    previewAudioAria: string;
    fileInputAria: string;
  }
> = {
  en: {
    prompt: 'Tell us about this bill',
    subtitle:
      'Record a quick voice note explaining cash payments, vendor details, or any special instructions.',
    startRecording: 'Start recording',
    stopRecording: 'Stop recording',
    pauseRecording: 'Pause recording',
    resumeRecording: 'Resume recording',
    discard: 'Discard',
    play: 'Play',
    pause: 'Pause',
    saveAndAttach: 'Save voice note',
    uploading: 'Uploading voice note...',
    saved: 'Voice note saved and attached to bill',
    recordAnother: 'Record another note',
    filePickerLabel: 'Attach audio file',
    filePickerHelper: 'Select an audio file from your device (MP3, WAV, M4A, OGG)',
    fallbackNotice:
      'Audio recording is not supported in this browser or permission was denied. You can select an audio file instead.',
    maxDurationNotice: 'Maximum duration: 2 minutes',
    micPermissionDenied:
      'Microphone access was denied or is unavailable. Please select an audio file instead.',
    recordingIndicator: 'Recording voice note',
    previewTitle: 'Review recorded voice note',
    previewAudioAria: 'Recorded voice note preview player',
    fileInputAria: 'Upload audio recording file',
  },
  hi: {
    prompt: 'इस बिल के बारे में बताएं',
    subtitle:
      'नकद भुगतान, विक्रेता विवरण या किसी विशेष निर्देश को समझाने के लिए एक त्वरित वॉयस नोट रिकॉर्ड करें।',
    startRecording: 'रिकॉर्डिंग शुरू करें',
    stopRecording: 'रिकॉर्डिंग रोकें',
    pauseRecording: 'रिकॉर्डिंग रोकें',
    resumeRecording: 'रिकॉर्डिंग जारी रखें',
    discard: 'हटाएं',
    play: 'चलाएं',
    pause: 'रोकें',
    saveAndAttach: 'वॉयस नोट सहेजें',
    uploading: 'वॉयस नोट अपलोड हो रहा है...',
    saved: 'वॉयस नोट सहेजा गया और बिल से जोड़ा गया',
    recordAnother: 'एक और नोट रिकॉर्ड करें',
    filePickerLabel: 'ऑडियो फ़ाइल संलग्न करें',
    filePickerHelper: 'अपने डिवाइस से ऑडियो फ़ाइल चुनें (MP3, WAV, M4A, OGG)',
    fallbackNotice:
      'इस ब्राउज़र में ऑडियो रिकॉर्डिंग समर्थित नहीं है या अनुमति अस्वीकार कर दी गई थी। आप इसके बजाय एक ऑडियो फ़ाइल चुन सकते हैं।',
    maxDurationNotice: 'अधिकतम अवधि: 2 मिनट',
    micPermissionDenied:
      'माइक्रोफ़ोन अनुमति अस्वीकार कर दी गई थी। कृपया इसके बजाय एक ऑडियो फ़ाइल चुनें।',
    recordingIndicator: 'वॉयस नोट रिकॉर्ड हो रहा है',
    previewTitle: 'रिकॉर्ड किए गए वॉयस नोट की समीक्षा करें',
    previewAudioAria: 'वॉयस नोट प्रीव्यू प्लेयर',
    fileInputAria: 'ऑडियो रिकॉर्डिंग फ़ाइल अपलोड करें',
  },
  mr: {
    prompt: 'या बिलाबद्दल सांगा',
    subtitle:
      'रोख पेमेंट, व्यापारी तपशील किंवा कोणत्याही विशेष सूचना स्पष्ट करण्यासाठी एक लहान व्हॉइस नोट रेकॉर्ड करा.',
    startRecording: 'रेकॉर्डिंग सुरू करा',
    stopRecording: 'रेकॉर्डिंग थांबवा',
    pauseRecording: 'रेकॉर्डिंग थांबवा',
    resumeRecording: 'रेकॉर्डिंग चालू ठेवा',
    discard: 'हटवा',
    play: 'प्ले करा',
    pause: 'थांबवा',
    saveAndAttach: 'व्हॉइस नोट जतन करा',
    uploading: 'व्हॉइस नोट अपलोड होत आहे...',
    saved: 'व्हॉइस नोट जतन केली आणि बिलाशी जोडली',
    recordAnother: 'दुसरी नोट रेकॉर्ड करा',
    filePickerLabel: 'ऑडिओ फाइल जोडा',
    filePickerHelper: 'आपल्या डिव्हाइसवरून ऑडिओ फाइल निवडा (MP3, WAV, M4A, OGG)',
    fallbackNotice:
      'या ब्राउझरवर ऑडिओ रेकॉर्डिंग उपलब्ध नाही किंवा परवानगी नाकारली गेली आहे. आपण त्याऐवजी ऑडिओ फाइल निवडू शकता.',
    maxDurationNotice: 'कमाल मर्यादा: 2 मिनिटे',
    micPermissionDenied:
      'मायक्रोफोन परवानगी नाकारली गेली आहे. कृपया त्याऐवजी एक ऑडिओ फाइल निवडा.',
    recordingIndicator: 'व्हॉइस नोट रेकॉर्डिंग सुरू आहे',
    previewTitle: 'रेकॉर्ड केलेल्या व्हॉइस नोटचे पुनरावलोकन करा',
    previewAudioAria: 'व्हॉइस नोट पूर्वावलोकन प्लेअर',
    fileInputAria: 'ऑडिओ रेकॉर्डिंग फाइल अपलोड करा',
  },
};

/**
 * Formats a duration in seconds to "M:SS" string (e.g. 75 -> "1:15").
 */
export function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  const paddedSeconds = remainingSeconds < 10 ? `0${remainingSeconds}` : `${remainingSeconds}`;
  return `${minutes}:${paddedSeconds}`;
}

/**
 * Checks whether the browser environment supports audio recording via MediaRecorder.
 */
export function checkMediaRecorderSupport(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return Boolean(
    navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      typeof window.MediaRecorder !== 'undefined'
  );
}

/**
 * VoiceNoteRecorder Component
 *
 * Provides voice note recording for client shop owners to explain bills (e.g. cash payments,
 * supplier context, discounts).
 *
 * Features:
 * - Localized prompt in English, Hindi, and Marathi.
 * - Primary recording via navigator.mediaDevices.getUserMedia + MediaRecorder.
 * - Auto-stops at 120 seconds (2 minutes).
 * - Full controls: start, pause, resume, stop, discard, preview audio playback.
 * - Robust fallback to accessible `<input type="file" accept="audio/*" />` when MediaRecorder
 *   is unavailable, unsupported, or microphone permission is denied.
 * - Strict design tokens: light-theme only, min 48px tap targets, zero hardcoded hex codes.
 */
export function VoiceNoteRecorder({
  documentId = 'doc-voice-note',
  lang: langProp,
  prompt: promptProp,
  subtitle: subtitleProp,
  onUpload,
  onSave,
  onDiscard,
  maxDurationSeconds = MAX_RECORDING_DURATION_SECONDS,
  forceFallback = false,
  initialState = 'idle',
  initialAudio = null,
  className = '',
}: VoiceNoteRecorderProps): React.JSX.Element {
  // Context translation hook (falls back to 'en' cleanly if outside provider)
  const i18n = useTranslation();

  // Resolve active language: prop override > context lang > default 'en'
  const activeLang: SupportedVoiceLang =
    langProp || (['en', 'hi', 'mr'].includes(i18n.lang) ? (i18n.lang as SupportedVoiceLang) : 'en');

  const strings = VOICE_RECORDER_STRINGS[activeLang] || VOICE_RECORDER_STRINGS.en;

  // Resolved prompt and subtitle
  const resolvedPrompt = promptProp || strings.prompt;
  const resolvedSubtitle = subtitleProp || strings.subtitle;

  // Component state
  const [recorderState, setRecorderState] = useState<VoiceRecorderState>(initialState);
  const [recordedAudio, setRecordedAudio] = useState<Blob | File | null>(initialAudio);
  const [durationSeconds, setDurationSeconds] = useState<number>(0);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState<boolean>(true);

  // References
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fileInputId = useId();
  const timerLabelId = useId();

  // Detect MediaRecorder support on mount in browser
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsSupported(checkMediaRecorderSupport());
  }, []);

  // Create preview URL using useMemo and revoke on unmount or audio change
  const previewUrl = useMemo(() => {
    if (
      !recordedAudio ||
      typeof window === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return null;
    }
    try {
      return URL.createObjectURL(recordedAudio);
    } catch {
      return null;
    }
  }, [recordedAudio]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Cleanup active media stream and timers on unmount
  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Stop recording helper
  const handleStopRecording = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    setRecorderState('preview');
  }, []);

  // Timer effect for auto-stop at maxDurationSeconds (120 seconds)
  useEffect(() => {
    if (recorderState === 'recording') {
      timerIntervalRef.current = setInterval(() => {
        setDurationSeconds((prev) => {
          const next = prev + 1;
          if (next >= maxDurationSeconds) {
            handleStopRecording();
            return maxDurationSeconds;
          }
          return next;
        });
      }, 1000);
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    };
  }, [recorderState, maxDurationSeconds, handleStopRecording]);

  // Start recording action
  const handleStartRecording = async () => {
    setPermissionError(null);
    setUploadError(null);
    audioChunksRef.current = [];
    setDurationSeconds(0);

    if (!checkMediaRecorderSupport() || forceFallback) {
      setPermissionError(strings.fallbackNotice);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      // Determine supported audio mimeType
      let mimeType = 'audio/webm';
      if (typeof MediaRecorder.isTypeSupported === 'function') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
          mimeType = 'audio/ogg';
        }
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        setRecordedAudio(audioBlob);
      };

      recorder.start(250); // Collect data every 250ms
      setRecorderState('recording');
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? strings.micPermissionDenied
          : strings.fallbackNotice;
      setPermissionError(errorMsg);
    }
  };

  // Pause recording action
  const handlePauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      setRecorderState('paused');
    }
  };

  // Resume recording action
  const handleResumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      setRecorderState('recording');
    }
  };

  // Discard action
  const handleDiscard = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    audioChunksRef.current = [];
    setRecordedAudio(null);
    setDurationSeconds(0);
    setUploadError(null);
    setPermissionError(null);
    setRecorderState('idle');

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (onDiscard) {
      onDiscard();
    }
  };

  // Handle file picker selection fallback
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPermissionError(null);
    setUploadError(null);
    const files = e.target.files;
    if (!files || files.length === 0) {
      return;
    }

    const file = files[0];
    setRecordedAudio(file);
    setRecorderState('preview');
  };

  // Save/Upload action
  const handleSubmitVoiceNote = async () => {
    if (!recordedAudio) return;

    setRecorderState('uploading');
    setUploadError(null);

    const uploadHandler = onUpload || onSave;

    try {
      if (uploadHandler) {
        await uploadHandler(recordedAudio, documentId);
      }
      setRecorderState('success');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to save voice note. Please try again.';
      setUploadError(msg);
      setRecorderState('preview');
    }
  };

  // Whether fallback file picker should be displayed
  const isFallbackRequired = forceFallback || !isSupported || Boolean(permissionError);

  return (
    <div
      className={`rounded-xl border border-line bg-surface p-4 sm:p-5 text-ink space-y-4 ${className}`}
      data-testid="voice-note-recorder"
    >
      {/* Header Prompt */}
      <div>
        <h3 className="text-base sm:text-lg font-bold text-ink tracking-tight">
          {resolvedPrompt}
        </h3>
        <p className="text-xs sm:text-sm text-muted mt-1 leading-relaxed">
          {resolvedSubtitle}
        </p>
      </div>

      {/* Permission / Unsupported Warning Banner */}
      {permissionError && (
        <div
          role="alert"
          className="rounded-lg border border-line bg-background p-3 text-sm text-ink space-y-1"
        >
          <div className="font-semibold text-ink">{permissionError}</div>
          <p className="text-xs text-muted">{strings.fallbackNotice}</p>
        </div>
      )}

      {/* Upload Error Banner */}
      {uploadError && (
        <div
          role="alert"
          className="rounded-lg border border-line bg-background p-3 text-sm text-ink font-semibold"
        >
          {uploadError}
        </div>
      )}

      {/* State: IDLE */}
      {recorderState === 'idle' && (
        <div className="space-y-4">
          {!isFallbackRequired ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {/* Primary: Start Recording Button */}
              <button
                type="button"
                onClick={handleStartRecording}
                role="button"
                aria-label={strings.startRecording}
                className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-5 py-3 rounded-lg bg-accent text-on-accent hover:bg-accent-hover font-semibold text-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {/* Microphone Icon */}
                <svg
                  className="w-5 h-5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="22" />
                </svg>
                <span>{strings.startRecording}</span>
              </button>

              <span className="text-xs text-muted text-center sm:text-left">
                {strings.maxDurationNotice}
              </span>
            </div>
          ) : null}

          {/* Accessible File Picker Fallback or Alternate Intake */}
          <div className="pt-2 border-t border-line space-y-2">
            <label
              htmlFor={fileInputId}
              className="block text-xs font-semibold text-muted uppercase tracking-wider"
            >
              {strings.filePickerLabel}
            </label>
            <input
              id={fileInputId}
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleFileChange}
              aria-label={strings.fileInputAria}
              className="block w-full min-h-[48px] text-sm text-ink file:mr-3 file:py-3 file:px-4 file:rounded-lg file:border file:border-line file:bg-background file:text-ink file:font-semibold hover:file:bg-surface file:cursor-pointer cursor-pointer border border-line rounded-lg p-2 bg-background focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            <p className="text-xs text-muted">{strings.filePickerHelper}</p>
          </div>
        </div>
      )}

      {/* State: RECORDING or PAUSED */}
      {(recorderState === 'recording' || recorderState === 'paused') && (
        <div
          className="rounded-lg border border-line bg-background p-4 space-y-4"
          data-testid="recording-active-panel"
        >
          {/* Header indicator and timer */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              {/* Pulsing indicator when recording active */}
              {recorderState === 'recording' ? (
                <span
                  className="relative flex h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                >
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-accent" />
                </span>
              ) : (
                <span
                  className="inline-flex rounded-full h-3.5 w-3.5 bg-muted"
                  aria-hidden="true"
                />
              )}
              <span
                id={timerLabelId}
                role="status"
                aria-live="polite"
                className="text-sm font-semibold text-ink"
              >
                {recorderState === 'recording'
                  ? strings.recordingIndicator
                  : strings.pauseRecording}
              </span>
            </div>

            {/* Visual Timer Display */}
            <div
              className="font-mono text-base font-bold text-ink"
              aria-labelledby={timerLabelId}
            >
              {formatDuration(durationSeconds)} / {formatDuration(maxDurationSeconds)}
            </div>
          </div>

          {/* Interactive Recording Controls (min 48px tap targets) */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {/* Stop Recording Button */}
            <button
              type="button"
              onClick={handleStopRecording}
              role="button"
              aria-label={strings.stopRecording}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-lg bg-accent text-on-accent hover:bg-accent-hover font-semibold text-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              <span>{strings.stopRecording}</span>
            </button>

            {/* Pause or Resume Button */}
            {recorderState === 'recording' ? (
              <button
                type="button"
                onClick={handlePauseRecording}
                role="button"
                aria-label={strings.pauseRecording}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-surface hover:bg-background text-ink font-semibold text-sm transition-colors cursor-pointer"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
                <span>{strings.pause}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResumeRecording}
                role="button"
                aria-label={strings.resumeRecording}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-surface hover:bg-background text-ink font-semibold text-sm transition-colors cursor-pointer"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
                <span>{strings.resumeRecording}</span>
              </button>
            )}

            {/* Discard Button */}
            <button
              type="button"
              onClick={handleDiscard}
              role="button"
              aria-label={strings.discard}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-surface hover:bg-background text-muted hover:text-ink font-semibold text-sm transition-colors cursor-pointer"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              </svg>
              <span>{strings.discard}</span>
            </button>
          </div>
        </div>
      )}

      {/* State: PREVIEW */}
      {recorderState === 'preview' && (
        <div
          className="rounded-lg border border-line bg-background p-4 space-y-4"
          data-testid="audio-preview-panel"
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h4 className="text-sm font-bold text-ink">{strings.previewTitle}</h4>
            {recordedAudio && 'name' in recordedAudio && (
              <span className="text-xs text-muted truncate max-w-[200px]">
                {(recordedAudio as File).name}
              </span>
            )}
          </div>

          {/* Audio player element */}
          {previewUrl ? (
            <div className="space-y-2">
              <audio
                ref={audioPlayerRef}
                src={previewUrl}
                controls
                className="w-full min-h-[48px]"
                aria-label={strings.previewAudioAria}
              />
            </div>
          ) : (
            <div className="p-3 border border-line rounded-lg text-xs text-muted">
              {strings.previewAudioAria}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-line">
            {/* Discard / Re-record button */}
            <button
              type="button"
              onClick={handleDiscard}
              role="button"
              aria-label={strings.discard}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2.5 rounded-lg border border-line bg-surface hover:bg-background text-ink font-semibold text-sm transition-colors cursor-pointer"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              </svg>
              <span>{strings.discard}</span>
            </button>

            {/* Save & Attach Button */}
            <button
              type="button"
              onClick={handleSubmitVoiceNote}
              role="button"
              aria-label={strings.saveAndAttach}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-2.5 rounded-lg bg-accent text-on-accent hover:bg-accent-hover font-bold text-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{strings.saveAndAttach}</span>
            </button>
          </div>
        </div>
      )}

      {/* State: UPLOADING */}
      {recorderState === 'uploading' && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-3 p-6 rounded-lg border border-line bg-background text-sm font-semibold text-ink"
          data-testid="uploading-indicator"
        >
          <span className="relative flex h-4 w-4">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
            <span className="relative inline-flex rounded-full h-4 w-4 bg-accent" />
          </span>
          <span>{strings.uploading}</span>
        </div>
      )}

      {/* State: SUCCESS */}
      {recorderState === 'success' && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-line bg-background p-4 space-y-3"
          data-testid="voice-note-success"
        >
          <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
            <svg
              className="w-5 h-5 text-accent shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{strings.saved}</span>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleDiscard}
              role="button"
              aria-label={strings.recordAnother}
              className="inline-flex items-center justify-center min-h-[48px] px-4 py-2 rounded-lg border border-line bg-surface hover:bg-background text-sm font-semibold text-ink transition-colors cursor-pointer"
            >
              {strings.recordAnother}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
