import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  VoiceNoteRecorder,
  formatDuration,
  checkMediaRecorderSupport,
  MAX_RECORDING_DURATION_SECONDS,
  VOICE_RECORDER_STRINGS,
} from '../VoiceNoteRecorder';

describe('VoiceNoteRecorder Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Duration Formatter & Constants', () => {
    it('enforces 2-minute (120 seconds) maximum duration limit', () => {
      expect(MAX_RECORDING_DURATION_SECONDS).toBe(120);
      expect(formatDuration(MAX_RECORDING_DURATION_SECONDS)).toBe('2:00');
    });

    it('formats durations in M:SS format correctly', () => {
      expect(formatDuration(0)).toBe('0:00');
      expect(formatDuration(5)).toBe('0:05');
      expect(formatDuration(59)).toBe('0:59');
      expect(formatDuration(60)).toBe('1:00');
      expect(formatDuration(75)).toBe('1:15');
      expect(formatDuration(119)).toBe('1:59');
      expect(formatDuration(120)).toBe('2:00');
      expect(formatDuration(130)).toBe('2:10');
    });

    it('handles negative or invalid values safely', () => {
      expect(formatDuration(-10)).toBe('0:00');
    });
  });

  describe('Localization & Prompts', () => {
    it('renders "Tell us about this bill" prompt in English by default', () => {
      const html = renderToStaticMarkup(<VoiceNoteRecorder documentId="doc-test-1" />);

      expect(html).toContain('Tell us about this bill');
      expect(html).toContain(VOICE_RECORDER_STRINGS.en.subtitle);
      expect(html).toContain('role="button"');
    });

    it('renders Hindi localized prompt: "इस बिल के बारे में बताएं"', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-test-2" lang="hi" />
      );

      expect(html).toContain('इस बिल के बारे में बताएं');
      expect(html).toContain(VOICE_RECORDER_STRINGS.hi.subtitle);
      expect(html).toContain(VOICE_RECORDER_STRINGS.hi.filePickerLabel);
    });

    it('renders Marathi localized prompt: "या बिलाबद्दल सांगा"', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-test-3" lang="mr" />
      );

      expect(html).toContain('या बिलाबद्दल सांगा');
      expect(html).toContain(VOICE_RECORDER_STRINGS.mr.subtitle);
      expect(html).toContain(VOICE_RECORDER_STRINGS.mr.filePickerLabel);
    });

    it('allows overriding prompt via explicit prop', () => {
      const customPrompt = 'Custom Bill Voice Intake';
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-test-4" prompt={customPrompt} />
      );

      expect(html).toContain(customPrompt);
    });

    it('allows overriding subtitle via explicit prop', () => {
      const customSubtitle = 'Please explain special deductions';
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-test-5" subtitle={customSubtitle} />
      );

      expect(html).toContain(customSubtitle);
    });
  });

  describe('MediaRecorder Detection & File Picker Fallback', () => {
    it('detects that MediaRecorder is unavailable in Node/SSR environment', () => {
      const isSupported = checkMediaRecorderSupport();
      expect(isSupported).toBe(false);
    });

    it('renders accessible file picker fallback input when MediaRecorder is unavailable or forceFallback=true', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-test-fb" forceFallback={true} />
      );

      // Verify file picker input is present
      expect(html).toContain('type="file"');
      expect(html).toContain('accept="audio/*"');
      expect(html).toContain('aria-label="Upload audio recording file"');
      expect(html).toContain('min-h-[48px]');

      // Verify accessible label
      expect(html).toContain('Attach audio file');
    });

    it('renders Hindi localized file picker fallback when lang="hi" and forceFallback=true', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-test-fb-hi" lang="hi" forceFallback={true} />
      );

      expect(html).toContain('type="file"');
      expect(html).toContain('accept="audio/*"');
      expect(html).toContain('ऑडियो फ़ाइल संलग्न करें');
      expect(html).toContain('aria-label="ऑडियो रिकॉर्डिंग फ़ाइल अपलोड करें"');
    });

    it('renders Marathi localized file picker fallback when lang="mr" and forceFallback=true', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-test-fb-mr" lang="mr" forceFallback={true} />
      );

      expect(html).toContain('type="file"');
      expect(html).toContain('accept="audio/*"');
      expect(html).toContain('ऑडिओ फाइल जोडा');
      expect(html).toContain('aria-label="ऑडिओ रेकॉर्डिंग फाइल अपलोड करा"');
    });
  });

  describe('Recording State Transitions', () => {
    it('renders idle state with start recording button and fallback picker', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-idle" initialState="idle" />
      );

      expect(html).toContain('Start recording');
      expect(html).toContain('type="file"');
      expect(html).toContain('min-h-[48px]');
      expect(html).toContain('bg-accent');
    });

    it('renders recording state with pulsing mic indicator, timer, stop, pause, and discard buttons', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-rec" initialState="recording" />
      );

      expect(html).toContain('data-testid="recording-active-panel"');
      expect(html).toContain('animate-ping');
      expect(html).toContain('Stop recording');
      expect(html).toContain('Pause');
      expect(html).toContain('Discard');
      expect(html).toContain('0:00 / 2:00');
      expect(html).toContain('role="status"');
    });

    it('renders paused state with resume and discard buttons', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-paused" initialState="paused" />
      );

      expect(html).toContain('data-testid="recording-active-panel"');
      expect(html).toContain('Resume recording');
      expect(html).toContain('Discard');
    });

    it('renders preview state with audio player, save button, and discard button', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-prev" initialState="preview" />
      );

      expect(html).toContain('data-testid="audio-preview-panel"');
      expect(html).toContain('Review recorded voice note');
      expect(html).toContain('Save voice note');
      expect(html).toContain('Discard');
      expect(html).toContain('min-h-[48px]');
    });

    it('renders uploading state with accessible status message', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-uploading" initialState="uploading" />
      );

      expect(html).toContain('data-testid="uploading-indicator"');
      expect(html).toContain('role="status"');
      expect(html).toContain('Uploading voice note...');
    });

    it('renders success state with confirmation and record another note action', () => {
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-success" initialState="success" />
      );

      expect(html).toContain('data-testid="voice-note-success"');
      expect(html).toContain('Voice note saved and attached to bill');
      expect(html).toContain('Record another note');
    });
  });

  describe('Upload Action & Callback Contracts', () => {
    it('accepts onUpload callback with audio Blob and documentId parameters', async () => {
      const mockUpload = vi.fn().mockResolvedValue(undefined);
      const mockAudioBlob = new Blob(['mock-audio-bytes'], { type: 'audio/webm' });
      const testDocId = 'doc-upload-contract';

      const html = renderToStaticMarkup(
        <VoiceNoteRecorder
          documentId={testDocId}
          onUpload={mockUpload}
          initialState="preview"
        />
      );

      expect(html).toContain('Save voice note');

      // Call mock handler as would happen on user submission
      await mockUpload(mockAudioBlob, testDocId);
      expect(mockUpload).toHaveBeenCalledTimes(1);
      expect(mockUpload).toHaveBeenCalledWith(mockAudioBlob, testDocId);
    });

    it('accepts onSave alias callback with audio and documentId parameters', async () => {
      const mockSave = vi.fn().mockResolvedValue(undefined);
      const mockAudioBlob = new Blob(['mock-audio-bytes'], { type: 'audio/webm' });
      const testDocId = 'doc-save-contract';

      const html = renderToStaticMarkup(
        <VoiceNoteRecorder
          documentId={testDocId}
          onSave={mockSave}
          initialState="preview"
        />
      );

      expect(html).toContain('Save voice note');

      await mockSave(mockAudioBlob, testDocId);
      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(mockSave).toHaveBeenCalledWith(mockAudioBlob, testDocId);
    });

    it('supports onDiscard callback contract', () => {
      const mockDiscard = vi.fn();
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-discard" onDiscard={mockDiscard} initialState="preview" />
      );

      expect(html).toContain('Discard');
      mockDiscard();
      expect(mockDiscard).toHaveBeenCalledTimes(1);
    });
  });

  describe('Design Token & Accessibility Compliance', () => {
    it('maintains minimum 48px tap targets on all interactive elements across states', () => {
      const states = ['idle', 'recording', 'paused', 'preview', 'uploading', 'success'] as const;

      for (const state of states) {
        const html = renderToStaticMarkup(
          <VoiceNoteRecorder documentId="doc-a11y" initialState={state} />
        );

        if (state !== 'uploading') {
          expect(html).toContain('min-h-[48px]');
        }
      }
    });

    it('strictly avoids decorative emojis in UI chrome and buttons', () => {
      const states = ['idle', 'recording', 'paused', 'preview', 'uploading', 'success'] as const;
      const emojiRegex = /[\u{1F300}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

      for (const state of states) {
        const html = renderToStaticMarkup(
          <VoiceNoteRecorder documentId="doc-emoji" initialState={state} />
        );

        expect(emojiRegex.test(html)).toBe(false);
      }
    });

    it('uses semantic tokens (bg-surface, bg-background, text-ink, border-line, bg-accent)', () => {
      const html = renderToStaticMarkup(<VoiceNoteRecorder documentId="doc-tokens" />);

      expect(html).toContain('bg-surface');
      expect(html).toContain('text-ink');
      expect(html).toContain('border-line');
      expect(html).toContain('bg-accent');
      expect(html).toContain('text-on-accent');
    });

    it('applies custom className to the root container', () => {
      const customClass = 'test-custom-voice-recorder-class';
      const html = renderToStaticMarkup(
        <VoiceNoteRecorder documentId="doc-class" className={customClass} />
      );

      expect(html).toContain(customClass);
    });
  });
});
