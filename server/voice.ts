import { GoogleGenAI } from '@google/genai';
import {
  MODEL_IDS,
  QUICK_GAP_CHECK_MODEL,
  VOICE_MODELS,
} from './config/models.ts';

let cachedAudioClient: GoogleGenAI | null = null;
let cachedTextClient: GoogleGenAI | null = null;

function getAudioClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedAudioClient) {
    // Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioClient;
}

function getTextClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedTextClient) {
    cachedTextClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTextClient;
}

function normalizeAudioMime(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase();
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/ogg' ||
    base === 'audio/wav' ||
    base === 'audio/mp3' ||
    base === 'audio/mpeg' ||
    base === 'audio/aac' ||
    base === 'audio/flac'
  ) {
    return base === 'audio/mpeg' ? 'audio/mp3' : base;
  }
  return 'audio/webm';
}

/**
 * Transcribes spoken procedure audio using gemini-3.5-transcribe, then formats
 * it cleanly into numbered steps if the transcript isn't already numbered.
 */
export async function transcribeProcedureAudio(params: {
  audioBase64: string;
  mimeType: string;
}): Promise<{ transcript: string; formattedSteps: string }> {
  const audioAi = getAudioClient();
  const cleanMime = normalizeAudioMime(params.mimeType);

  const transcription = await audioAi.interactions.create({
    model: VOICE_MODELS.transcribe,
    input: [
      {
        type: 'audio',
        data: params.audioBase64,
        mime_type: cleanMime,
      },
      {
        type: 'text',
        text: 'The user speaks English (en-IN or en-US) and is dictating procedure steps. Never auto-detect another language. Transcribe exactly what is said in English using Latin script only. If you hear silence or noise, output nothing.',
      },
    ],
    store: false,
  });

  const rawTranscript = (transcription.output_text ?? '').trim();
  if (!rawTranscript) {
    throw new Error('No speech was detected in the recording. Please try speaking again.');
  }

  // Convert spoken prose into clean numbered steps (1. ..., 2. ...) without adding any missing steps.
  const textAi = getTextClient();
  const formatted = await textAi.interactions.create({
    model: MODEL_IDS.HELIUM,
    system_instruction:
      'Format the spoken transcript into a clean procedure title (if stated) followed by numbered steps (1., 2., 3., ...). Keep ONLY the steps actually spoken—NEVER insert, guess, or add missing steps or safety warnings. Remove filler words like "um" or "uh". Return plain text only.',
    input: rawTranscript,
    generation_config: {
      thinking_level: 'minimal',
    },
    store: false,
  });

  const formattedSteps = (formatted.output_text ?? rawTranscript).trim();
  return {
    transcript: rawTranscript,
    formattedSteps,
  };
}

/**
 * Generates a single-speaker WAV warning clip using gemini-3.8-flash-lite-tts.
 */
export async function synthesizeWarningSpeech(text: string): Promise<{
  audioBase64: string;
  mimeType: string;
}> {
  const audioAi = getAudioClient();

  const interaction = await audioAi.interactions.create({
    model: VOICE_MODELS.tts,
    input: [
      {
        type: 'text',
        text,
        annotations: [
          {
            type: 'speech_metadata',
            style: 'Clear, calm, direct safety warning',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'en-US',
          voice: VOICE_MODELS.ttsVoice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Voice synthesis returned no audio data.');
  }

  return {
    audioBase64: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
  };
}

export interface QuickGapCheckResult {
  missing: boolean;
  what: string;
  spokenAlert: string;
}

/**
 * Fast single-call check used during Live dictation and typing:
 * checks strictly whether a critical step is missing BEFORE the latest step.
 */
export async function quickGapCheck(
  steps: string[],
): Promise<QuickGapCheckResult> {
  if (steps.length < 2) {
    return { missing: false, what: '', spokenAlert: '' };
  }

  const textAi = getTextClient();
  const numbered = steps.map((s, i) => `${i + 1}. ${s}`).join('\n');

  const interaction = await textAi.interactions.create({
    model: QUICK_GAP_CHECK_MODEL.model,
    system_instruction:
      'You check a live procedure as steps are added. Answer strictly: is a critical operational or safety step missing right BEFORE the very last step? Do NOT invent nitpicky or optional steps. Return JSON only. If missing=true, write spokenAlert as one very short urgent sentence (max 10 words, e.g., "Wait. You have not disconnected the battery."). If missing=false, set what and spokenAlert to empty strings.',
    input: `Steps so far:\n${numbered}`,
    generation_config: {
      thinking_level: QUICK_GAP_CHECK_MODEL.thinkingLevel,
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          missing: { type: 'boolean' },
          what: { type: 'string' },
          spokenAlert: { type: 'string' },
        },
        required: ['missing', 'what', 'spokenAlert'],
      },
    },
    store: false,
  });

  const raw = (interaction.output_text ?? '').trim();
  if (!raw) {
    return { missing: false, what: '', spokenAlert: '' };
  }
  const parsed = JSON.parse(raw) as Partial<QuickGapCheckResult>;
  return {
    missing: Boolean(parsed.missing),
    what: typeof parsed.what === 'string' ? parsed.what.trim() : '',
    spokenAlert:
      typeof parsed.spokenAlert === 'string' ? parsed.spokenAlert.trim() : '',
  };
}

