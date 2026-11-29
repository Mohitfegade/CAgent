"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";

export type TranscriptStatus = "completed" | "processing" | "pending" | "failed";

export type PlaybackRate = 1 | 1.25 | 1.5;

export interface VoiceNotePlayerProps {
  /** Source URL of the audio file to play */
  audioUrl: string;
  /** Optional audio MIME type (e.g. 'audio/mpeg', 'audio/webm') */
  mimeType?: string;
  /** Voice note title or descriptive label */
  title?: string;
  /** Formatted timestamp or date when recorded/uploaded */
  recordedAt?: string;
  /** Client or associate who uploaded the note */
  uploadedBy?: string;
  /** Pre-calculated duration in seconds (if known) */
  duration?: number;
  /** Transcription lifecycle status */
  status?: TranscriptStatus;
  /** Transcript text when completed */
  transcript?: string | null;
  /** Spoken language identifier (e.g. 'en', 'hi', 'mr', 'English', 'हिन्दी', 'मराठी') */
  language?: string;
  /** Additional container CSS classes */
  className?: string;
}

/**
 * Resolves raw language codes or names to clean localized display labels.
 */
export function formatLanguageLabel(lang?: string): string {
  if (!lang) return "";
  const lower = lang.toLowerCase().trim();
  if (lower === "en" || lower === "english") return "English";
  if (lower === "hi" || lower === "hindi" || lang === "हिन्दी") return "हिन्दी";
  if (lower === "mr" || lower === "marathi" || lang === "मराठी") return "मराठी";
  return lang;
}

/**
 * Formats duration in seconds to m:ss format.
 */
export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return "0:00";
  }
  const rounded = Math.floor(totalSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function VoiceNotePlayer({
  audioUrl,
  mimeType = "audio/mpeg",
  title = "Client Voice Note",
  recordedAt,
  uploadedBy,
  duration: initialDuration = 0,
  status = "completed",
  transcript,
  language,
  className = "",
}: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [loadedDuration, setLoadedDuration] = useState<number | null>(null);
  const duration = loadedDuration ?? initialDuration;
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          // Playback failed or was blocked by browser policy
          setIsPlaying(false);
        });
    }
  }, [isPlaying]);

  const handleTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(audio.currentTime);
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setLoadedDuration(audio.duration);
    }
  }, []);

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const handleSeek = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const targetTime = parseFloat(e.target.value);
      setCurrentTime(targetTime);
      if (audioRef.current) {
        audioRef.current.currentTime = targetTime;
      }
    },
    []
  );

  const handleSpeedChange = useCallback((rate: PlaybackRate) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, []);

  const handleVolumeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newVol = parseFloat(e.target.value);
      setVolume(newVol);
      setIsMuted(newVol === 0);
      if (audioRef.current) {
        audioRef.current.volume = newVol;
        audioRef.current.muted = newVol === 0;
      }
    },
    []
  );

  const toggleMute = useCallback(() => {
    if (!audioRef.current) return;
    if (isMuted) {
      audioRef.current.muted = false;
      audioRef.current.volume = volume > 0 ? volume : 1;
      setIsMuted(false);
      if (volume === 0) setVolume(1);
    } else {
      audioRef.current.muted = true;
      setIsMuted(true);
    }
  }, [isMuted, volume]);

  const languageLabel = formatLanguageLabel(language);
  const isPendingOrProcessing = status === "pending" || status === "processing";
  const isFailed = status === "failed";

  return (
    <section
      aria-label={title}
      className={`w-full max-w-3xl rounded-xl border border-border bg-card p-4 sm:p-6 shadow-xs space-y-5 text-foreground ${className}`.trim()}
    >
      {/* Hidden HTML5 Audio Element for native streaming and media control */}
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        aria-label={title}
      >
        <source src={audioUrl} type={mimeType} />
        Your browser does not support the audio element.
      </audio>

      {/* Header: Title and Metadata */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h3 className="text-base sm:text-lg font-semibold text-foreground tracking-tight">
            {title}
          </h3>
          {(recordedAt || uploadedBy) && (
            <p className="text-xs text-muted mt-0.5">
              {uploadedBy ? `Uploaded by ${uploadedBy}` : ""}
              {uploadedBy && recordedAt ? " • " : ""}
              {recordedAt ? recordedAt : ""}
            </p>
          )}
        </div>

        {languageLabel && (
          <div className="self-start sm:self-center">
            <span
              className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-surface text-foreground border border-border"
              role="status"
              aria-label={`Language: ${languageLabel}`}
            >
              {languageLabel}
            </span>
          </div>
        )}
      </div>

      {/* Audio Player Controls */}
      <div className="rounded-lg border border-border bg-surface p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Play/Pause Button - min-h-[48px] min-w-[48px] touch target */}
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause audio" : "Play audio"}
            className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-lg bg-accent text-on-accent hover:bg-accent-hover transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            {isPlaying ? (
              <svg
                aria-hidden="true"
                className="w-5 h-5 fill-current"
                viewBox="0 0 24 24"
              >
                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                className="w-5 h-5 fill-current ml-0.5"
                viewBox="0 0 24 24"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>

          {/* Time Display */}
          <div className="text-xs font-mono text-muted tabular-nums">
            <span>{formatDuration(currentTime)}</span>
            <span className="mx-1">/</span>
            <span>{formatDuration(duration)}</span>
          </div>

          {/* Playback Speed Controls */}
          <div
            className="inline-flex items-center rounded-md border border-border bg-card p-0.5"
            role="group"
            aria-label="Playback speed"
          >
            {([1, 1.25, 1.5] as const).map((rate) => {
              const active = playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => handleSpeedChange(rate)}
                  aria-pressed={active}
                  aria-label={`Playback speed ${rate}x`}
                  className={`min-h-[36px] px-2.5 rounded text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? "bg-accent text-on-accent font-semibold"
                      : "text-muted hover:text-foreground hover:bg-surface"
                  }`}
                >
                  {rate}x
                </button>
              );
            })}
          </div>

          {/* Volume Control */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? "Unmute audio" : "Mute audio"}
              className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-lg text-muted hover:text-foreground hover:bg-card transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isMuted || volume === 0 ? (
                <svg
                  aria-hidden="true"
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                  />
                </svg>
              ) : (
                <svg
                  aria-hidden="true"
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                  />
                </svg>
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              aria-label="Volume slider"
              className="w-16 sm:w-20 h-2 bg-border rounded-lg appearance-none cursor-pointer accent-accent"
            />
          </div>
        </div>

        {/* Audio Progress Bar / Scrub Slider */}
        <div className="pt-1">
          <input
            type="range"
            min={0}
            max={duration > 0 ? duration : 100}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            aria-label="Audio playback progress"
            className="w-full h-2 bg-border rounded-lg appearance-none cursor-pointer accent-accent"
          />
        </div>
      </div>

      {/* Dedicated Transcript Card */}
      <div
        className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4"
        data-testid="transcript-card"
      >
        {/* Transcript Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <svg
              aria-hidden="true"
              className="w-4 h-4 text-muted"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 100-6 3 3 0 000 6z"
              />
            </svg>
            <h4 className="text-sm font-semibold text-foreground uppercase tracking-wider">
              Transcript
            </h4>
          </div>

          <div className="flex items-center gap-2">
            {/* Warning badge: Not verified */}
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300"
            >
              <span
                className="w-1.5 h-1.5 rounded-full bg-amber-500"
                aria-hidden="true"
              />
              Not verified
            </span>
          </div>
        </div>

        {/* Statutory / Audit Banner */}
        <div
          role="note"
          aria-label="Statutory audit notice"
          className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 sm:p-4 text-xs text-amber-900"
        >
          <div className="flex items-start gap-2.5">
            <svg
              aria-hidden="true"
              className="w-4 h-4 text-amber-800 flex-shrink-0 mt-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <div className="space-y-1">
              <p className="font-semibold text-amber-950">
                Voice notes are notes for humans, never used for tax math.
              </p>
              <p className="text-amber-800 leading-relaxed">
                Transcripts are untrusted reference text and must never be used
                to override GSTINs or statutory invoice amounts without
                supporting documentary evidence.
              </p>
            </div>
          </div>
        </div>

        {/* Transcript Body depending on status */}
        {isPendingOrProcessing ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-border bg-surface p-6 text-center space-y-2"
          >
            <div className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-border text-muted animate-spin mx-auto">
              <svg
                className="w-4 h-4 text-muted"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
            </div>
            <p className="text-sm font-medium text-foreground">
              Transcribing audio...
            </p>
            <p className="text-xs text-muted">
              Audio processing in progress. Transcript will be available once
              speech recognition finishes.
            </p>
          </div>
        ) : isFailed ? (
          <div
            role="alert"
            className="rounded-lg border border-border bg-surface p-4 text-center space-y-1"
          >
            <p className="text-sm font-medium text-foreground">
              Transcription unavailable; please listen to audio
            </p>
            <p className="text-xs text-muted">
              Automated transcription encountered an issue or could not process
              this audio recording. Review the voice note by listening directly
              to the audio player above.
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-surface p-4 text-sm sm:text-base text-foreground leading-relaxed whitespace-pre-wrap select-text">
            {transcript && transcript.trim().length > 0 ? (
              transcript
            ) : (
              <span className="text-muted italic">
                No speech detected in this voice note.
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default VoiceNotePlayer;
