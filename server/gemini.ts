import { GoogleGenAI } from '@google/genai';
import {
  AGENT_CONFIGS,
  FALLBACK_MODEL,
  type AgentId,
} from './config/models.ts';
import { getSkill } from './skills.ts';

let cachedClient: GoogleGenAI | null = null;

export const SAFETY_BLOCKED_MESSAGE =
  "This document was blocked by the model's safety filter. Try another document.";

export class SafetyBlockedError extends Error {
  readonly code = 'safety_blocked' as const;
  constructor(message: string = SAFETY_BLOCKED_MESSAGE) {
    super(message);
    this.name = 'SafetyBlockedError';
  }
}

export function isSafetyBlockError(err: unknown): boolean {
  if (err instanceof SafetyBlockedError) return true;
  const msg = formatError(err).toLowerCase();
  return (
    msg.includes('safety filter') ||
    msg.includes('safety_filter') ||
    msg.includes('prohibited_content') ||
    msg.includes('prohibited content') ||
    msg.includes('blocked by') ||
    msg.includes('content_filter') ||
    msg.includes('content filter') ||
    msg.includes('blocklist') ||
    msg.includes('input filter') ||
    msg.includes('unsafe content') ||
    msg.includes('policy violation') ||
    msg.includes('refused to answer') ||
    msg.includes('blocked due to safety') ||
    msg.includes('finish_reason: safety') ||
    msg.includes('stop_reason: safety')
  );
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export interface AgentCallResult<T> {
  data: T;
  model: string;
  displayModel: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  durationMs: number;
  rawOutput: string;
}

function safeParseJson<T>(raw: string): T {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Model returned empty JSON output.');
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim()) as T;
    }
    const braced = trimmed.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (braced?.[1]) {
      return JSON.parse(braced[1].trim()) as T;
    }
    throw new Error('Unable to parse JSON response from model.');
  }
}

async function invokeWithTimeout<T>(params: {
  model: string;
  systemInstruction: string;
  inputJson: string;
  schema: Record<string, unknown>;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  timeoutMs: number;
}): Promise<{ data: T; rawOutput: string }> {
  const ai = getClient();
  let timeoutId: NodeJS.Timeout | undefined;

  const callPromise = (async () => {
    const interaction = await ai.interactions.create({
      model: params.model,
      input: params.inputJson,
      system_instruction: params.systemInstruction,
      generation_config: {
        thinking_level: params.thinkingLevel,
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: params.schema,
      },
      store: false,
    });

    const rawMeta = JSON.stringify({
      status: (interaction as { status?: unknown }).status,
      error: (interaction as { error?: unknown }).error,
    }).toLowerCase();

    const text =
      interaction.output_text ??
      (interaction.steps ?? [])
        .filter((s) => s.type === 'model_output')
        .flatMap((s) =>
          (s.content ?? []).flatMap((c) =>
            c.type === 'text' && typeof c.text === 'string' ? [c.text] : [],
          ),
        )
        .join('') ??
      '';

    if (
      !text.trim() &&
      (rawMeta.includes('safety') ||
        rawMeta.includes('prohibited') ||
        rawMeta.includes('block') ||
        rawMeta.includes('filter') ||
        rawMeta.includes('policy'))
    ) {
      throw new SafetyBlockedError();
    }

    return {
      data: safeParseJson<T>(text),
      rawOutput: text,
    };
  })();

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Timed out after ${params.timeoutMs / 1000}s`));
    }, params.timeoutMs);
  });

  try {
    return await Promise.race([callPromise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function formatError(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

/**
 * Calls a Gemini 4 agent using its loaded SKILL.md body as system_instruction.
 * If the primary model fails or exceeds 30s, retries ONCE with gemini-4-hydrogen.
 */
export async function runAgent<T>(params: {
  agentId: AgentId;
  input: unknown;
  schema: Record<string, unknown>;
}): Promise<AgentCallResult<T>> {
  const config = AGENT_CONFIGS[params.agentId];
  const skill = getSkill(params.agentId);
  const inputJson = JSON.stringify(params.input, null, 2);
  const start = Date.now();

  try {
    const primary = await invokeWithTimeout<T>({
      model: config.model,
      systemInstruction: skill.body,
      inputJson,
      schema: params.schema,
      thinkingLevel: config.thinkingLevel,
      timeoutMs: FALLBACK_MODEL.timeoutMs,
    });

    return {
      data: primary.data,
      model: config.model,
      displayModel: config.displayModel,
      fallbackUsed: false,
      durationMs: Date.now() - start,
      rawOutput: primary.rawOutput,
    };
  } catch (primaryError) {
    if (isSafetyBlockError(primaryError)) {
      throw new SafetyBlockedError();
    }
    const reason = formatError(primaryError);

    // Retry once with fallback model (gemini-4-hydrogen)
    const fallbackStart = Date.now();
    try {
      const retry = await invokeWithTimeout<T>({
        model: FALLBACK_MODEL.model,
        systemInstruction: skill.body,
        inputJson,
        schema: params.schema,
        thinkingLevel: 'low',
        timeoutMs: FALLBACK_MODEL.timeoutMs,
      });

      return {
        data: retry.data,
        model: FALLBACK_MODEL.model,
        displayModel: FALLBACK_MODEL.displayModel,
        fallbackUsed: true,
        fallbackReason: reason,
        durationMs: Date.now() - start,
        rawOutput: retry.rawOutput,
      };
    } catch (fallbackError) {
      if (isSafetyBlockError(fallbackError)) {
        throw new SafetyBlockedError();
      }
      const retryDuration = Date.now() - fallbackStart;
      throw new Error(
        `${config.name} failed (${reason}); fallback ${FALLBACK_MODEL.displayModel} also failed after ${Math.round(retryDuration / 100) / 10}s (${formatError(fallbackError)}).`,
      );
    }
  }
}
