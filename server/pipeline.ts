import {
  AGENT_CONFIGS,
  FALLBACK_MODEL,
  type AgentId,
} from './config/models.ts';
import {
  isSafetyBlockError,
  runAgent,
  SAFETY_BLOCKED_MESSAGE,
} from './gemini.ts';

export type Mode = 'A' | 'B';

export interface OrchestratorOutput {
  mode: Mode;
  documentType: string;
  title: string;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
  oneLineSummary: string;
}

export interface SplitterOutput {
  title: string;
  steps: { number: number; text: string }[];
  oneLineSummary: string;
}

export interface GapFinderOutput {
  status: 'gap' | 'complete';
  afterStep: number | null;
  beforeStep: number | null;
  missingTitle: string | null;
  reasoning: string;
  oneLineSummary: string;
}

export interface PairCheck {
  fromStep: number;
  toStep: number;
  verdict: 'ok' | 'missing_step';
  note: string;
}

export interface VerifierOutput {
  status: 'gap' | 'complete';
  afterStep: number | null;
  beforeStep: number | null;
  pairChecks: PairCheck[];
  missingTitle: string | null;
  reasoning: string;
  oneLineSummary: string;
}

export interface SafetyCheckerOutput {
  isSafetyCritical: boolean;
  severity: 'critical' | 'moderate' | 'low';
  riskCategory: string;
  why: string;
  oneLineSummary: string;
}

export interface FixerOutput {
  suggestedStep: string;
  verificationCue: string;
  oneLineSummary: string;
}

export interface PersonaOutput {
  persona: string;
  intent: string;
  questions: { id: number; topic: string; question: string }[];
  oneLineSummary: string;
}

export interface CoverageItem {
  id: number;
  topic: string;
  question: string;
  status: 'Answered' | 'Partly' | 'Missing';
  evidence: string;
  gapNote: string;
}

export interface CoverageOutput {
  answeredCount: number;
  totalQuestions: number;
  items: CoverageItem[];
  oneLineSummary: string;
}

export interface AnswerAddition {
  id: number;
  topic: string;
  status: 'Partly' | 'Missing';
  question: string;
  paragraph: string;
}

export interface AnswerWriterOutput {
  additions: AnswerAddition[];
  faqJsonLd: Record<string, unknown>;
  oneLineSummary: string;
}

export interface AgentEventMeta {
  agentId: AgentId;
  agentName: string;
  model: string;
  displayModel: string;
  status: 'waiting' | 'running' | 'done' | 'skipped' | 'error';
  durationMs?: number;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  summary?: string;
  input?: unknown;
  output?: unknown;
  error?: string;
}

export type StreamEvent =
  | {
      type: 'run-start';
      runId: string;
      requestedMode: Mode;
      startedAt: string;
    }
  | {
      type: 'mode-selected';
      mode: Mode;
      requestedMode: Mode;
      switched: boolean;
      unsure: boolean;
      forced: boolean;
      documentType: string;
      title: string;
      reason: string;
    }
  | { type: 'agent-update'; agent: AgentEventMeta }
  | {
      type: 'run-complete';
      mode: Mode;
      totalAgentsRun: number;
      totalDurationMs: number;
      modelsUsed: string[];
      orchestrator: OrchestratorOutput;
      modeAResult?: {
        verdict: 'gap' | 'disagree' | 'complete';
        title: string;
        steps: { number: number; text: string }[];
        gapAfterStep: number | null;
        gapFinder: GapFinderOutput;
        verifier: VerifierOutput;
        safetyChecker: SafetyCheckerOutput | null;
        fixer: FixerOutput | null;
      };
      modeBResult?: {
        persona: string;
        intent: string;
        answeredCount: number;
        partlyCount: number;
        missingCount: number;
        totalQuestions: number;
        items: CoverageItem[];
        additions: AnswerAddition[];
        faqJsonLd: Record<string, unknown> | null;
      };
    }
  | { type: 'run-error'; code?: 'safety_blocked'; message: string };

const SCHEMAS = {
  orchestrator: {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['A', 'B'] },
      documentType: { type: 'string' },
      title: { type: 'string' },
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      reason: { type: 'string' },
      oneLineSummary: { type: 'string' },
    },
    required: [
      'mode',
      'documentType',
      'title',
      'confidence',
      'reason',
      'oneLineSummary',
    ],
  },
  splitter: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer' },
            text: { type: 'string' },
          },
          required: ['number', 'text'],
        },
      },
      oneLineSummary: { type: 'string' },
    },
    required: ['title', 'steps', 'oneLineSummary'],
  },
  gapFinder: {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['gap', 'complete'] },
      afterStep: {
        type: 'integer',
        description:
          'Step number immediately before the missing step (0 = before step 1). Omit when status is complete.',
      },
      beforeStep: {
        type: 'integer',
        description:
          'Step number immediately after the missing step. Omit when missing after last step or complete.',
      },
      missingTitle: { type: 'string' },
      reasoning: { type: 'string' },
      oneLineSummary: { type: 'string' },
    },
    required: ['status', 'reasoning', 'oneLineSummary'],
  },
  verifier: {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['gap', 'complete'] },
      afterStep: {
        type: 'integer',
        description:
          'Step number immediately before the missing step (0 = before step 1). Omit when status is complete.',
      },
      beforeStep: {
        type: 'integer',
        description:
          'Step number immediately after the missing step. Omit when missing after last step or complete.',
      },
      pairChecks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            fromStep: { type: 'integer' },
            toStep: { type: 'integer' },
            verdict: { type: 'string', enum: ['ok', 'missing_step'] },
            note: { type: 'string' },
          },
          required: ['fromStep', 'toStep', 'verdict', 'note'],
        },
      },
      missingTitle: { type: 'string' },
      reasoning: { type: 'string' },
      oneLineSummary: { type: 'string' },
    },
    required: ['status', 'pairChecks', 'reasoning', 'oneLineSummary'],
  },
  safetyChecker: {
    type: 'object',
    properties: {
      isSafetyCritical: { type: 'boolean' },
      severity: { type: 'string', enum: ['critical', 'moderate', 'low'] },
      riskCategory: { type: 'string' },
      why: { type: 'string' },
      oneLineSummary: { type: 'string' },
    },
    required: [
      'isSafetyCritical',
      'severity',
      'riskCategory',
      'why',
      'oneLineSummary',
    ],
  },
  fixer: {
    type: 'object',
    properties: {
      suggestedStep: { type: 'string' },
      verificationCue: { type: 'string' },
      oneLineSummary: { type: 'string' },
    },
    required: ['suggestedStep', 'verificationCue', 'oneLineSummary'],
  },
  persona: {
    type: 'object',
    properties: {
      persona: { type: 'string' },
      intent: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            topic: { type: 'string' },
            question: { type: 'string' },
          },
          required: ['id', 'topic', 'question'],
        },
      },
      oneLineSummary: { type: 'string' },
    },
    required: ['persona', 'intent', 'questions', 'oneLineSummary'],
  },
  coverage: {
    type: 'object',
    properties: {
      answeredCount: { type: 'integer' },
      totalQuestions: { type: 'integer' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            topic: { type: 'string' },
            question: { type: 'string' },
            status: { type: 'string', enum: ['Answered', 'Partly', 'Missing'] },
            evidence: { type: 'string' },
            gapNote: { type: 'string' },
          },
          required: ['id', 'topic', 'question', 'status', 'evidence', 'gapNote'],
        },
      },
      oneLineSummary: { type: 'string' },
    },
    required: ['answeredCount', 'totalQuestions', 'items', 'oneLineSummary'],
  },
  answerWriter: {
    type: 'object',
    properties: {
      additions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            topic: { type: 'string' },
            status: { type: 'string', enum: ['Partly', 'Missing'] },
            question: { type: 'string' },
            paragraph: { type: 'string' },
          },
          required: ['id', 'topic', 'status', 'question', 'paragraph'],
        },
      },
      faqJsonLd: {
        type: 'object',
        properties: {
          '@context': { type: 'string' },
          '@type': { type: 'string' },
          mainEntity: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                '@type': { type: 'string' },
                name: { type: 'string' },
                acceptedAnswer: {
                  type: 'object',
                  properties: {
                    '@type': { type: 'string' },
                    text: { type: 'string' },
                  },
                  required: ['@type', 'text'],
                },
              },
              required: ['@type', 'name', 'acceptedAnswer'],
            },
          },
        },
        required: ['@context', '@type', 'mainEntity'],
      },
      oneLineSummary: { type: 'string' },
    },
    required: ['additions', 'faqJsonLd', 'oneLineSummary'],
  },
} as const;

export async function runGapCheckPipeline(params: {
  text: string;
  requestedMode: Mode;
  forceMode?: Mode;
  persona: string;
  intent: string;
  emit: (event: StreamEvent) => void;
}) {
  const { text, requestedMode, forceMode, persona, intent, emit } = params;
  const runStart = Date.now();
  const runId = `run-${Date.now()}`;
  const countedAgents = new Map<AgentId, string>();

  const trackAgent = async <T>(
    agentId: AgentId,
    input: unknown,
    schema: Record<string, unknown>,
    summarize: (data: T) => string,
    shouldEmit: () => boolean = () => true,
  ): Promise<T> => {
    const cfg = AGENT_CONFIGS[agentId];
    if (shouldEmit()) {
      emit({
        type: 'agent-update',
        agent: {
          agentId,
          agentName: cfg.name,
          model: cfg.model,
          displayModel: cfg.displayModel,
          status: 'running',
          input,
        },
      });
    }

    try {
      const result = await runAgent<T>({ agentId, input, schema });
      if (shouldEmit()) {
        countedAgents.set(
          agentId,
          result.fallbackUsed ? FALLBACK_MODEL.displayModel : cfg.displayModel,
        );

        emit({
          type: 'agent-update',
          agent: {
            agentId,
            agentName: cfg.name,
            model: result.model,
            displayModel: result.displayModel,
            status: 'done',
            durationMs: result.durationMs,
            fallbackUsed: result.fallbackUsed,
            fallbackReason: result.fallbackReason,
            summary: summarize(result.data),
            input,
            output: result.data,
          },
        });
      }

      return result.data;
    } catch (err) {
      if (shouldEmit()) {
        const blocked = isSafetyBlockError(err);
        const message = blocked
          ? SAFETY_BLOCKED_MESSAGE
          : err instanceof Error
            ? err.message
            : String(err);
        emit({
          type: 'agent-update',
          agent: {
            agentId,
            agentName: cfg.name,
            model: cfg.model,
            displayModel: cfg.displayModel,
            status: 'error',
            input,
            error: message,
            summary: blocked
              ? 'Blocked by safety filter.'
              : 'Agent failed to respond.',
          },
        });
      }
      throw err;
    }
  };

  const skipAgent = (agentId: AgentId, summary: string) => {
    const cfg = AGENT_CONFIGS[agentId];
    emit({
      type: 'agent-update',
      agent: {
        agentId,
        agentName: cfg.name,
        model: cfg.model,
        displayModel: cfg.displayModel,
        status: 'skipped',
        summary,
      },
    });
  };

  emit({
    type: 'run-start',
    runId,
    requestedMode,
    startedAt: new Date().toISOString(),
  });

  // Start Splitter at the exact same time as Orchestrator when Procedure tab (Mode A) is selected (or forced to A).
  let splitterActive = (forceMode ?? requestedMode) === 'A';
  const splitterPromise: Promise<SplitterOutput> | null = splitterActive
    ? trackAgent<SplitterOutput>(
        'splitter',
        { text },
        SCHEMAS.splitter,
        (d) => d.oneLineSummary || `Extracted ${d.steps.length} numbered steps.`,
        () => splitterActive,
      )
    : null;
  // Prevent unhandled rejection if Orchestrator routes to Mode B while Splitter fails.
  splitterPromise?.catch(() => {});

  // 1. Orchestrator classifies the text and decides Mode A or Mode B.
  const orchestrator = await trackAgent<OrchestratorOutput>(
    'orchestrator',
    { requestedMode, text: text.slice(0, 1200) },
    SCHEMAS.orchestrator,
    (d) =>
      d.oneLineSummary ||
      `${d.documentType}: ${d.reason}${d.reason.endsWith('.') ? '' : '.'}`,
  );

  const unsure = !forceMode && orchestrator.confidence === 'low';
  const selectedMode: Mode = forceMode
    ? forceMode
    : unsure
      ? requestedMode
      : orchestrator.mode === 'B'
        ? 'B'
        : 'A';

  if (selectedMode !== 'A') {
    splitterActive = false;
    countedAgents.delete('splitter');
  }

  emit({
    type: 'mode-selected',
    mode: selectedMode,
    requestedMode,
    switched: !forceMode && !unsure && selectedMode !== requestedMode,
    unsure,
    forced: Boolean(forceMode),
    documentType: orchestrator.documentType,
    title: orchestrator.title,
    reason: orchestrator.reason,
  });

  if (selectedMode === 'A') {
    // 2. Reuse the parallel Splitter run if already started, otherwise run it now.
    const splitter = await (splitterPromise ??
      trackAgent<SplitterOutput>(
        'splitter',
        { text },
        SCHEMAS.splitter,
        (d) => d.oneLineSummary || `Extracted ${d.steps.length} numbered steps.`,
      ));

    const procedurePayload = {
      title: splitter.title || orchestrator.title,
      steps: splitter.steps,
    };

    // 3. Gap Finder and Verifier run strictly in parallel with independent prompts.
    const [gapFinder, verifier] = await Promise.all([
      trackAgent<GapFinderOutput>(
        'gap-finder',
        procedurePayload,
        SCHEMAS.gapFinder,
        (d) => d.oneLineSummary,
      ),
      trackAgent<VerifierOutput>(
        'verifier',
        procedurePayload,
        SCHEMAS.verifier,
        (d) => d.oneLineSummary,
      ),
    ]);

    // 4. Strict agreement rule
    const bothComplete =
      gapFinder.status === 'complete' && verifier.status === 'complete';
    const bothGap =
      gapFinder.status === 'gap' && verifier.status === 'gap';
    const samePlace =
      bothGap &&
      gapFinder.afterStep != null &&
      verifier.afterStep != null &&
      gapFinder.afterStep === verifier.afterStep;

    let verdict: 'gap' | 'disagree' | 'complete' = 'disagree';
    let safetyChecker: SafetyCheckerOutput | null = null;
    let fixer: FixerOutput | null = null;

    if (bothComplete) {
      verdict = 'complete';
      skipAgent('safety-checker', 'Not needed — no gap found.');
      skipAgent('fixer', 'Not needed — procedure is complete.');
    } else if (samePlace) {
      verdict = 'gap';
      const afterStep = gapFinder.afterStep!;
      const beforeStep =
        afterStep < splitter.steps.length ? afterStep + 1 : null;
      const gapContext = {
        title: procedurePayload.title,
        steps: splitter.steps,
        afterStep,
        beforeStep,
        missingTitle: gapFinder.missingTitle || verifier.missingTitle,
        gapFinderReasoning: gapFinder.reasoning,
        verifierReasoning: verifier.reasoning,
      };

      const [safetyRes, fixerRes] = await Promise.all([
        trackAgent<SafetyCheckerOutput>(
          'safety-checker',
          gapContext,
          SCHEMAS.safetyChecker,
          (d) => d.oneLineSummary,
        ),
        trackAgent<FixerOutput>(
          'fixer',
          gapContext,
          SCHEMAS.fixer,
          (d) => d.oneLineSummary,
        ),
      ]);

      safetyChecker = safetyRes;
      fixer = fixerRes;
    } else {
      verdict = 'disagree';
      skipAgent('safety-checker', 'Skipped — agents disagree on gap location.');
      skipAgent('fixer', 'Skipped — review agent disagreement first.');
    }

    emit({
      type: 'run-complete',
      mode: 'A',
      totalAgentsRun: countedAgents.size,
      totalDurationMs: Date.now() - runStart,
      modelsUsed: Array.from(new Set(countedAgents.values())),
      orchestrator,
      modeAResult: {
        verdict,
        title: procedurePayload.title,
        steps: splitter.steps,
        gapAfterStep: verdict === 'gap' ? gapFinder.afterStep : null,
        gapFinder,
        verifier,
        safetyChecker,
        fixer,
      },
    });
    return;
  }

  // MODE B: AI Search Gaps (GEO and AEO)
  const chosenPersona = persona.trim() || 'Practical everyday buyer';
  const chosenIntent = intent.trim() || 'Compare options before buying';

  // 2. Persona Agent produces 8 questions
  const personaRes = await trackAgent<PersonaOutput>(
    'persona',
    {
      persona: chosenPersona,
      intent: chosenIntent,
      pageExcerpt: text.slice(0, 2400),
    },
    SCHEMAS.persona,
    (d) => d.oneLineSummary || `Generated ${d.questions.length} buyer questions.`,
  );

  // 3. Coverage Agent checks each question strictly against page text
  const coverageRes = await trackAgent<CoverageOutput>(
    'coverage',
    {
      pageText: text,
      questions: personaRes.questions,
    },
    SCHEMAS.coverage,
    (d) => d.oneLineSummary,
  );

  const answeredCount = coverageRes.items.filter(
    (item) => item.status === 'Answered',
  ).length;
  const partlyCount = coverageRes.items.filter(
    (item) => item.status === 'Partly',
  ).length;
  const missingCount = coverageRes.items.filter(
    (item) => item.status === 'Missing',
  ).length;

  const needsWriting = coverageRes.items.filter(
    (item) => item.status === 'Partly' || item.status === 'Missing',
  );

  let answerRes: AnswerWriterOutput | null = null;
  if (needsWriting.length > 0) {
    answerRes = await trackAgent<AnswerWriterOutput>(
      'answer-writer',
      {
        pageText: text,
        items: needsWriting,
      },
      SCHEMAS.answerWriter,
      (d) => d.oneLineSummary,
    );
  } else {
    skipAgent('answer-writer', 'All 8 questions are already answered.');
  }

  emit({
    type: 'run-complete',
    mode: 'B',
    totalAgentsRun: countedAgents.size,
    totalDurationMs: Date.now() - runStart,
    modelsUsed: Array.from(new Set(countedAgents.values())),
    orchestrator,
    modeBResult: {
      persona: chosenPersona,
      intent: chosenIntent,
      answeredCount,
      partlyCount,
      missingCount,
      totalQuestions: coverageRes.items.length,
      items: coverageRes.items,
      additions: answerRes?.additions ?? [],
      faqJsonLd: answerRes?.faqJsonLd ?? null,
    },
  });
}
