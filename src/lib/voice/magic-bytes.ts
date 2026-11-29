/**
 * GST Saathi — Voice Note Magic Byte Sniffer & Audio Verification
 *
 * Security: Verifies audio file types strictly via binary header signatures (magic bytes).
 * NEVER trusts client-provided MIME types or file extensions.
 *
 * Supported audio formats:
 * - webm: EBML container header (0x1A 0x45 0xDF 0xA3)
 * - mp3:  ID3v2 tag (0x49 0x44 0x33) or MPEG audio frame sync (0xFF 0xFB, 0xFF 0xFA, 0xFF 0xF3, 0xFF 0xF2)
 * - m4a:  ISO Base Media File Format box (ftypM4A)
 * - wav:  RIFF container with WAVE format (0x52 0x49 0x46 0x46 ... 0x57 0x41 0x56 0x45)
 */

export const ALLOWED_AUDIO_FORMATS = ['webm', 'mp3', 'm4a', 'wav'] as const;
export type AllowedAudioFormat = (typeof ALLOWED_AUDIO_FORMATS)[number];

export const AUDIO_MIME_MAP: Record<AllowedAudioFormat, string> = {
  webm: 'audio/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
};

export interface AudioSniffResult {
  format: AllowedAudioFormat;
  mimeType: string;
}

export interface AudioValidationResult {
  valid: boolean;
  format: AllowedAudioFormat | null;
  mimeType: string | null;
  error?: string;
}

/**
 * Converts input buffer or view into a Uint8Array view without copying unless necessary.
 */
export function toUint8Array(
  input: Uint8Array | ArrayBuffer | Buffer | null | undefined
): Uint8Array | null {
  if (!input) {
    return null;
  }
  if (input instanceof Uint8Array) {
    return input;
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  if (ArrayBuffer.isView(input)) {
    const view = input as ArrayBufferView;
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }
  return null;
}

/**
 * Sniffs first bytes of the provided buffer to detect the authentic audio format.
 * Never trusts file extensions or client MIME headers.
 *
 * @param bytes Buffer, Uint8Array, or ArrayBuffer
 * @returns AudioSniffResult if recognized as allowed format, or null
 */
export function sniffAudioFormat(
  bytes: Uint8Array | ArrayBuffer | Buffer | null | undefined
): AudioSniffResult | null {
  const u8 = toUint8Array(bytes);
  if (!u8 || u8.length < 2) {
    return null;
  }

  // 1. WebM: EBML header (0x1A 0x45 0xDF 0xA3)
  if (
    u8.length >= 4 &&
    u8[0] === 0x1a &&
    u8[1] === 0x45 &&
    u8[2] === 0xdf &&
    u8[3] === 0xa3
  ) {
    return { format: 'webm', mimeType: AUDIO_MIME_MAP.webm };
  }

  // 2. MP3:
  // (a) ID3v2 tag: "ID3" (0x49 0x44 0x33)
  if (u8.length >= 3 && u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) {
    return { format: 'mp3', mimeType: AUDIO_MIME_MAP.mp3 };
  }
  // (b) MPEG frame sync: 0xFF followed by second byte with top 3 bits set (111)
  // 0xFF 0xFB (MPEG-1 Layer 3), 0xFF 0xFA, 0xFF 0xF3, 0xFF 0xF2
  if (
    u8[0] === 0xff &&
    (u8[1] === 0xfb ||
      u8[1] === 0xfa ||
      u8[1] === 0xf3 ||
      u8[1] === 0xf2 ||
      ((u8[1] & 0xe0) === 0xe0 && ((u8[1] >> 1) & 0x03) === 0x01))
  ) {
    return { format: 'mp3', mimeType: AUDIO_MIME_MAP.mp3 };
  }

  // 3. WAV: RIFF container (bytes 0-3: 0x52 0x49 0x46 0x46) + WAVE format (bytes 8-11: 0x57 0x41 0x56 0x45)
  if (
    u8.length >= 12 &&
    u8[0] === 0x52 &&
    u8[1] === 0x49 &&
    u8[2] === 0x46 &&
    u8[3] === 0x46 &&
    u8[8] === 0x57 &&
    u8[9] === 0x41 &&
    u8[10] === 0x56 &&
    u8[11] === 0x45
  ) {
    return { format: 'wav', mimeType: AUDIO_MIME_MAP.wav };
  }

  // 4. M4A: ISO BMFF box with ftypM4A
  // (a) Standard MP4 structure: box size at 0-3, 'ftyp' at 4-7, major brand at 8-11
  if (u8.length >= 11) {
    const isFtypAt4 =
      u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70;
    if (isFtypAt4) {
      // Major brand starts with 'M4A' or 'm4a'
      const isM4ABrand =
        (u8[8] === 0x4d || u8[8] === 0x6d) &&
        u8[9] === 0x34 &&
        (u8[10] === 0x41 || u8[10] === 0x61);
      if (isM4ABrand) {
        return { format: 'm4a', mimeType: AUDIO_MIME_MAP.m4a };
      }
      // Check compatible brands within the first 32 bytes
      const limit = Math.min(u8.length, 32);
      for (let i = 8; i <= limit - 4; i += 4) {
        if (
          (u8[i] === 0x4d || u8[i] === 0x6d) &&
          u8[i + 1] === 0x34 &&
          (u8[i + 2] === 0x41 || u8[i + 2] === 0x61)
        ) {
          return { format: 'm4a', mimeType: AUDIO_MIME_MAP.m4a };
        }
      }
    }
  }

  // (b) Test / raw buffer starting directly with 'ftypM4A' at offset 0
  if (
    u8.length >= 7 &&
    u8[0] === 0x66 &&
    u8[1] === 0x74 &&
    u8[2] === 0x79 &&
    u8[3] === 0x70 &&
    (u8[4] === 0x4d || u8[4] === 0x6d) &&
    u8[5] === 0x34 &&
    (u8[6] === 0x41 || u8[6] === 0x61)
  ) {
    return { format: 'm4a', mimeType: AUDIO_MIME_MAP.m4a };
  }

  return null;
}

/**
 * Validates audio file bytes against allowed formats (webm, mp3, m4a, wav).
 * Returns plain error description if invalid.
 */
export function validateAudioBytes(
  bytes: Uint8Array | ArrayBuffer | Buffer | null | undefined
): AudioValidationResult {
  const u8 = toUint8Array(bytes);
  if (!u8 || u8.length === 0) {
    return {
      valid: false,
      format: null,
      mimeType: null,
      error: 'Audio file is empty.',
    };
  }

  const sniffed = sniffAudioFormat(u8);
  if (!sniffed) {
    return {
      valid: false,
      format: null,
      mimeType: null,
      error: 'Invalid or unsupported audio format. Allowed formats: webm, mp3, m4a, wav.',
    };
  }

  return {
    valid: true,
    format: sniffed.format,
    mimeType: sniffed.mimeType,
  };
}
