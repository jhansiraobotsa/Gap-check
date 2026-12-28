/**
 * Extracts ordered procedure steps from typed or dictated text.
 * Supports numbered items ("1. ...", "2) ...") or newline-separated steps.
 */
export function parseStepsFromText(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Match explicit numbered markers anywhere in the text (e.g. "1. Power off. 2. Remove cover.")
  const numberedRegex = /(?:^|[\s\n])(\d+)[.)]\s+/g;
  const matches: { index: number; len: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = numberedRegex.exec(trimmed)) !== null) {
    matches.push({ index: m.index, len: m[0].length });
  }

  if (matches.length >= 1) {
    const steps: string[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index + matches[i].len;
      const end = i + 1 < matches.length ? matches[i + 1].index : trimmed.length;
      const step = trimmed.slice(start, end).trim();
      if (step.length >= 3) {
        steps.push(step);
      }
    }
    return steps;
  }

  // Fallback: split by newlines or clear sentence breaks
  const byLines = trimmed
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 4);
  if (byLines.length >= 2) {
    return byLines;
  }

  return trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
}

export function formatStepsNumbered(steps: string[]): string {
  return steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
}

/**
 * Downsample Float32 audio samples to 16-bit signed PCM (little-endian) base64
 * for Gemini Live API 16kHz audio input.
 */
export function float32ToPcm16Base64(input: Float32Array, inputSampleRate: number): string {
  const targetRate = 16000;
  let samples: Float32Array;

  if (inputSampleRate === targetRate) {
    samples = input;
  } else {
    const ratio = inputSampleRate / targetRate;
    const newLength = Math.max(1, Math.round(input.length / ratio));
    samples = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const idx = Math.min(input.length - 1, Math.round(i * ratio));
      samples[i] = input[idx];
    }
  }

  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Decode base64 24kHz 16-bit signed LE PCM chunk into a Float32 AudioBuffer.
 */
export function decodePcm24kToBuffer(
  ctx: AudioContext,
  base64: string,
): AudioBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }

  const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
  audioBuffer.getChannelData(0).set(float32);
  return audioBuffer;
}
