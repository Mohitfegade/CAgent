import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  VoiceNotePlayer,
  formatDuration,
  formatLanguageLabel,
} from "../VoiceNotePlayer";

describe("components/voice/VoiceNotePlayer", () => {
  const sampleAudioUrl = "https://cdn.gstsaathi.in/audio/sample-intake-note.mp3";

  it("renders audio player with HTML5 audio element and source URL", () => {
    const html = renderToStaticMarkup(
      <VoiceNotePlayer
        audioUrl={sampleAudioUrl}
        title="Invoice 104 clarification note"
        recordedAt="17 Nov 2026, 11:30 AM"
        uploadedBy="Ramesh Kirana"
      />
    );

    // Audio element and source URL assertions
    expect(html).toContain("<audio");
    expect(html).toContain(`src="${sampleAudioUrl}"`);
    expect(html).toContain('type="audio/mpeg"');

    // Title and uploader metadata
    expect(html).toContain("Invoice 104 clarification note");
    expect(html).toContain("Uploaded by Ramesh Kirana");
    expect(html).toContain("17 Nov 2026, 11:30 AM");

    // Play/Pause button with 48px touch target
    expect(html).toContain('aria-label="Play audio"');
    expect(html).toContain("min-h-[48px]");
    expect(html).toContain("min-w-[48px]");

    // Playback speed options
    expect(html).toContain("1x");
    expect(html).toContain("1.25x");
    expect(html).toContain("1.5x");
    expect(html).toContain('aria-label="Playback speed"');

    // Progress and volume controls
    expect(html).toContain('aria-label="Audio playback progress"');
    expect(html).toContain('aria-label="Volume slider"');
    expect(html).toContain('aria-label="Mute audio"');
  });

  it("prominently displays 'Not verified' warning badge with amber styling", () => {
    const html = renderToStaticMarkup(
      <VoiceNotePlayer
        audioUrl={sampleAudioUrl}
        status="completed"
        transcript="Supplier agreed to revise taxable value in next GSTR-1."
      />
    );

    // Visible warning badge
    expect(html).toContain("Not verified");
    expect(html).toContain("bg-amber-100");
    expect(html).toContain("text-amber-800");
    expect(html).toContain("border-amber-300");
    expect(html).toContain('role="status"');
  });

  it("renders statutory audit banner with exact human-notes copy", () => {
    const html = renderToStaticMarkup(
      <VoiceNotePlayer
        audioUrl={sampleAudioUrl}
        status="completed"
        transcript="Received 20 boxes on 12 Nov, bill is pending."
      />
    );

    // Mandatory human-notes statutory disclaimer
    expect(html).toContain(
      "Voice notes are notes for humans, never used for tax math."
    );
    expect(html).toContain(
      "Transcripts are untrusted reference text and must never be used to override GSTINs or statutory invoice amounts without supporting documentary evidence."
    );
    expect(html).toContain('role="note"');
    expect(html).toContain('aria-label="Statutory audit notice"');
    expect(html).toContain("border-amber-300");
    expect(html).toContain("bg-amber-50");
  });

  it("renders clean loading state when transcript status is 'pending' or 'processing'", () => {
    const pendingHtml = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} status="pending" />
    );

    expect(pendingHtml).toContain("Transcribing audio...");
    expect(pendingHtml).toContain("Audio processing in progress");
    expect(pendingHtml).not.toContain("Transcription unavailable");

    const processingHtml = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} status="processing" />
    );

    expect(processingHtml).toContain("Transcribing audio...");
    expect(processingHtml).toContain("Audio processing in progress");
  });

  it("renders plain notice when transcript status is 'failed'", () => {
    const html = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} status="failed" />
    );

    expect(html).toContain(
      "Transcription unavailable; please listen to audio"
    );
    expect(html).not.toContain("Transcribing audio...");
    expect(html).toContain('role="alert"');
  });

  it("renders transcript text cleanly when status is 'completed'", () => {
    const sampleText =
      "Please check bill number 402 from Laxmi Trading. CGST and SGST mismatch of 180 rupees.";

    const html = renderToStaticMarkup(
      <VoiceNotePlayer
        audioUrl={sampleAudioUrl}
        status="completed"
        transcript={sampleText}
      />
    );

    expect(html).toContain(sampleText);
    expect(html).not.toContain("Transcribing audio...");
    expect(html).not.toContain("Transcription unavailable");
  });

  it("renders fallback message if completed transcript is empty", () => {
    const html = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} status="completed" transcript="" />
    );

    expect(html).toContain("No speech detected in this voice note.");
  });

  it("displays language tag correctly for English, हिन्दी, and मराठी", () => {
    const enHtml = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} language="en" />
    );
    expect(enHtml).toContain("English");
    expect(enHtml).toContain('aria-label="Language: English"');

    const hiHtml = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} language="hi" />
    );
    expect(hiHtml).toContain("हिन्दी");
    expect(hiHtml).toContain('aria-label="Language: हिन्दी"');

    const mrHtml = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} language="mr" />
    );
    expect(mrHtml).toContain("मराठी");
    expect(mrHtml).toContain('aria-label="Language: मराठी"');

    const marathiDirectHtml = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} language="मराठी" />
    );
    expect(marathiDirectHtml).toContain("मराठी");

    const hindiDirectHtml = renderToStaticMarkup(
      <VoiceNotePlayer audioUrl={sampleAudioUrl} language="हिन्दी" />
    );
    expect(hindiDirectHtml).toContain("हिन्दी");
  });

  describe("utility helpers", () => {
    it("formatDuration formats seconds accurately", () => {
      expect(formatDuration(0)).toBe("0:00");
      expect(formatDuration(45)).toBe("0:45");
      expect(formatDuration(65)).toBe("1:05");
      expect(formatDuration(125)).toBe("2:05");
      expect(formatDuration(-5)).toBe("0:00");
      expect(formatDuration(NaN)).toBe("0:00");
    });

    it("formatLanguageLabel resolves standard locale tags to human labels", () => {
      expect(formatLanguageLabel("en")).toBe("English");
      expect(formatLanguageLabel("ENGLISH")).toBe("English");
      expect(formatLanguageLabel("hi")).toBe("हिन्दी");
      expect(formatLanguageLabel("HINDI")).toBe("हिन्दी");
      expect(formatLanguageLabel("mr")).toBe("मराठी");
      expect(formatLanguageLabel("MARATHI")).toBe("मराठी");
      expect(formatLanguageLabel("हिन्दी")).toBe("हिन्दी");
      expect(formatLanguageLabel("मराठी")).toBe("मराठी");
      expect(formatLanguageLabel("")).toBe("");
      expect(formatLanguageLabel(undefined)).toBe("");
    });
  });
});
