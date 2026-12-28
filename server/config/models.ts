/**
 * Single source of truth for all Gemini 4 model IDs and agent assignments.
 *
 * Note: The Gemini Interactions API expects `gemini-helium` as the API model ID
 * for Gemini 4 Helium, `gemini-4-neon` for Gemini 4 Neon, and `gemini-4-hydrogen`
 * for the fallback model.
 */

export type AgentId =
  | 'orchestrator'
  | 'splitter'
  | 'gap-finder'
  | 'verifier'
  | 'safety-checker'
  | 'fixer'
  | 'persona'
  | 'coverage'
  | 'answer-writer';

export interface AgentModelConfig {
  id: AgentId;
  name: string;
  mode: 'shared' | 'A' | 'B';
  role: string;
  /** Exact model ID passed to `@google/genai` `ai.interactions.create`. */
  model: string;
  /** Human-readable model label shown on the live agent board. */
  displayModel: string;
  /** Optional thinking level tuned for speed vs reasoning depth. */
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
}

export const MODEL_IDS = {
  NEON: 'gemini-4-neon',
  HELIUM: 'gemini-helium',
  HYDROGEN: 'gemini-4-hydrogen',
  TRANSCRIBE: 'gemini-3.5-transcribe',
  TTS: 'gemini-3.8-flash-lite-tts',
  LIVE: 'gemini-4-live',
} as const;

export const VOICE_MODELS = {
  transcribe: MODEL_IDS.TRANSCRIBE,
  tts: MODEL_IDS.TTS,
  ttsVoice: 'Kore',
  live: MODEL_IDS.LIVE,
  transcriptionLanguages: ['en-IN', 'en-US'],
} as const;

export const MODEL_LABELS: Record<string, string> = {
  [MODEL_IDS.NEON]: 'gemini-4-neon',
  [MODEL_IDS.HELIUM]: 'gemini-helium',
  [MODEL_IDS.HYDROGEN]: 'gemini-4-hydrogen',
  [MODEL_IDS.TRANSCRIBE]: 'gemini-3.5-transcribe',
  [MODEL_IDS.TTS]: 'gemini-3.8-flash-lite-tts',
  [MODEL_IDS.LIVE]: 'gemini-4-live',
};

export const FALLBACK_MODEL = {
  model: MODEL_IDS.HYDROGEN,
  displayModel: MODEL_LABELS[MODEL_IDS.HYDROGEN],
  timeoutMs: 30_000,
} as const;

export const QUICK_GAP_CHECK_MODEL = {
  model: MODEL_IDS.NEON,
  displayModel: MODEL_LABELS[MODEL_IDS.NEON],
  thinkingLevel: 'low',
} as const;

export const AGENT_CONFIGS: Record<AgentId, AgentModelConfig> = {
  orchestrator: {
    id: 'orchestrator',
    name: 'Orchestrator',
    mode: 'shared',
    role: 'Classifies input, selects mode, coordinates agents, merges findings.',
    model: MODEL_IDS.NEON,
    displayModel: MODEL_LABELS[MODEL_IDS.NEON],
    thinkingLevel: 'low',
  },
  splitter: {
    id: 'splitter',
    name: 'Splitter',
    mode: 'A',
    role: 'Extracts clean, numbered procedural steps.',
    model: MODEL_IDS.HELIUM,
    displayModel: MODEL_LABELS[MODEL_IDS.HELIUM],
    thinkingLevel: 'minimal',
  },
  'gap-finder': {
    id: 'gap-finder',
    name: 'Gap Finder',
    mode: 'A',
    role: 'Reads the full procedure holistically to locate a missing step.',
    model: MODEL_IDS.NEON,
    displayModel: MODEL_LABELS[MODEL_IDS.NEON],
    thinkingLevel: 'medium',
  },
  verifier: {
    id: 'verifier',
    name: 'Verifier',
    mode: 'A',
    role: 'Independently checks every neighbouring pair of steps one by one.',
    model: MODEL_IDS.NEON,
    displayModel: MODEL_LABELS[MODEL_IDS.NEON],
    thinkingLevel: 'low',
  },
  'safety-checker': {
    id: 'safety-checker',
    name: 'Safety Checker',
    mode: 'A',
    role: 'Assesses whether the missing step is safety-critical and why.',
    model: MODEL_IDS.HELIUM,
    displayModel: MODEL_LABELS[MODEL_IDS.HELIUM],
    thinkingLevel: 'minimal',
  },
  fixer: {
    id: 'fixer',
    name: 'Fixer',
    mode: 'A',
    role: 'Drafts the missing step in clear imperative style.',
    model: MODEL_IDS.HELIUM,
    displayModel: MODEL_LABELS[MODEL_IDS.HELIUM],
    thinkingLevel: 'minimal',
  },
  persona: {
    id: 'persona',
    name: 'Persona Agent',
    mode: 'B',
    role: 'Generates 8 realistic questions the buyer asks an AI assistant.',
    model: MODEL_IDS.HELIUM,
    displayModel: MODEL_LABELS[MODEL_IDS.HELIUM],
    thinkingLevel: 'low',
  },
  coverage: {
    id: 'coverage',
    name: 'Coverage Agent',
    mode: 'B',
    role: 'Grades each question Answered, Partly, or Missing with verbatim evidence.',
    model: MODEL_IDS.NEON,
    displayModel: MODEL_LABELS[MODEL_IDS.NEON],
    thinkingLevel: 'medium',
  },
  'answer-writer': {
    id: 'answer-writer',
    name: 'Answer Writer',
    mode: 'B',
    role: 'Writes answer-ready copy with [placeholders] and FAQPage JSON-LD.',
    model: MODEL_IDS.HELIUM,
    displayModel: MODEL_LABELS[MODEL_IDS.HELIUM],
    thinkingLevel: 'low',
  },
};

export const AGENT_ORDER: AgentId[] = [
  'orchestrator',
  'splitter',
  'gap-finder',
  'verifier',
  'safety-checker',
  'fixer',
  'persona',
  'coverage',
  'answer-writer',
];
