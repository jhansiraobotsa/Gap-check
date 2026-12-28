export type Mode = 'A' | 'B';
export type TopTab = 'A' | 'B' | 'scoreboard';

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

export interface LoadedSkill {
  id: AgentId;
  name: string;
  description: string;
  filePath: string;
  rawContent: string;
  body: string;
  agentName: string;
  mode: 'shared' | 'A' | 'B';
  model: string;
  displayModel: string;
  role: string;
}

export interface AgentCardState {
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

export interface OrchestratorOutput {
  mode: Mode;
  documentType: string;
  title: string;
  confidence?: 'high' | 'medium' | 'low';
  reason?: string;
  plan?: string[];
  oneLineSummary: string;
}

export interface GapFinderOutput {
  status: 'gap' | 'complete';
  afterStep?: number | null;
  beforeStep?: number | null;
  missingTitle?: string | null;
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
  afterStep?: number | null;
  beforeStep?: number | null;
  pairChecks: PairCheck[];
  missingTitle?: string | null;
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

export interface CoverageItem {
  id: number;
  topic: string;
  question: string;
  status: 'Answered' | 'Partly' | 'Missing';
  evidence: string;
  gapNote: string;
}

export interface AnswerAddition {
  id: number;
  topic: string;
  status: 'Partly' | 'Missing';
  question: string;
  paragraph: string;
}

export interface ModeAResult {
  verdict: 'gap' | 'disagree' | 'complete';
  title: string;
  steps: { number: number; text: string }[];
  gapAfterStep: number | null;
  gapFinder: GapFinderOutput;
  verifier: VerifierOutput;
  safetyChecker: SafetyCheckerOutput | null;
  fixer: FixerOutput | null;
}

export interface ModeBResult {
  persona: string;
  intent: string;
  answeredCount: number;
  partlyCount: number;
  missingCount: number;
  totalQuestions: number;
  items: CoverageItem[];
  additions: AnswerAddition[];
  faqJsonLd: Record<string, unknown> | null;
}

export interface CompletedRun {
  mode: Mode;
  totalAgentsRun: number;
  totalDurationMs: number;
  modelsUsed: string[];
  orchestrator: OrchestratorOutput;
  modeAResult?: ModeAResult;
  modeBResult?: ModeBResult;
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
  | { type: 'agent-update'; agent: AgentCardState }
  | ({ type: 'run-complete' } & CompletedRun)
  | { type: 'run-error'; code?: 'safety_blocked'; message: string };
