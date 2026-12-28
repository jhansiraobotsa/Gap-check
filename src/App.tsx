import {
  BookOpen,
  Check,
  Copy,
  Loader2,
  Radio,
  SearchCheck,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentFlowBoard } from './components/AgentFlowBoard';
import { InspectorDrawer } from './components/InspectorDrawer';
import { LiveModeCard, type QuickWarning } from './components/LiveModeCard';
import {
  ModeAResultView,
  type ProgressiveModeAResult,
} from './components/ModeAResult';
import { ModeBResultView } from './components/ModeBResult';
import { ScoreboardTab } from './components/ScoreboardTab';
import { SkillsDrawer } from './components/SkillsDrawer';
import { VoiceRecordButton } from './components/VoiceRecordButton';
import { useLiveProcedure } from './hooks/useLiveProcedure';
import { parseStepsFromText } from './utils/stepParser';
import {
  BUYER_INTENTS,
  BUYER_PERSONAS,
  SAMPLE_CHIPS,
  type SampleChip,
} from './data/samples';
import type {
  AgentCardState,
  AgentId,
  CompletedRun,
  FixerOutput,
  GapFinderOutput,
  LoadedSkill,
  Mode,
  SafetyCheckerOutput,
  StreamEvent,
  TopTab,
  VerifierOutput,
} from './types';
import { buildReportMarkdown } from './utils/report';

function createInitialAgents(skills?: LoadedSkill[]): Record<AgentId, AgentCardState> {
  const byId = new Map((skills ?? []).map((s) => [s.id, s]));
  const make = (
    id: AgentId,
    fallbackName: string,
    fallbackModel: string,
  ): AgentCardState => {
    const s = byId.get(id);
    return {
      agentId: id,
      agentName: s?.agentName ?? fallbackName,
      model: s?.model ?? fallbackModel,
      displayModel: s?.displayModel ?? fallbackModel,
      status: 'waiting',
    };
  };

  return {
    orchestrator: make('orchestrator', 'Orchestrator', 'gemini-4-neon'),
    splitter: make('splitter', 'Splitter', 'gemini-helium'),
    'gap-finder': make('gap-finder', 'Gap Finder', 'gemini-4-neon'),
    verifier: make('verifier', 'Verifier', 'gemini-4-neon'),
    'safety-checker': make('safety-checker', 'Safety Checker', 'gemini-helium'),
    fixer: make('fixer', 'Fixer', 'gemini-helium'),
    persona: make('persona', 'Persona Agent', 'gemini-helium'),
    coverage: make('coverage', 'Coverage Agent', 'gemini-4-neon'),
    'answer-writer': make('answer-writer', 'Answer Writer', 'gemini-helium'),
  };
}

export default function App() {
  const [topTab, setTopTab] = useState<TopTab>('A');
  const [activeMode, setActiveMode] = useState<Mode>('A');
  const [text, setText] = useState<string>('');
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [persona, setPersona] = useState<string>(BUYER_PERSONAS[0]);
  const [intent, setIntent] = useState<string>(BUYER_INTENTS[0]);

  const [skills, setSkills] = useState<LoadedSkill[]>([]);
  const [skillsOpen, setSkillsOpen] = useState(false);

  const [agents, setAgents] = useState<Record<AgentId, AgentCardState>>(() =>
    createInitialAgents(),
  );
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedDocMessage, setBlockedDocMessage] = useState<string | null>(null);
  const [routingNotice, setRoutingNotice] = useState<{
    kind: 'switched' | 'unsure';
    message: string;
    undoMode?: Mode;
  } | null>(null);
  const [completedRun, setCompletedRun] = useState<CompletedRun | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  // On-the-fly typing quick-check state (Procedure tab)
  const [typingSteps, setTypingSteps] = useState<string[]>([]);
  const [typingWarnings, setTypingWarnings] = useState<QuickWarning[]>([]);
  const [isTypingChecking, setIsTypingChecking] = useState(false);
  // Amber "possible gap" warnings carried over until the full agent team confirms or rejects them
  const [pendingQuickWarnings, setPendingQuickWarnings] = useState<QuickWarning[]>([]);
  const [pendingQuickSteps, setPendingQuickSteps] = useState<string[]>([]);
  const liveWarningsRef = useRef<QuickWarning[]>([]);
  const liveStepsRef = useRef<string[]>([]);
  const lastTypingSigRef = useRef<string>('');
  const typingSeqRef = useRef(0);

  const resultsRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hasScrolledRef = useRef(false);

  useEffect(() => {
    if (!isRunning) return;
    const started = Date.now();
    setElapsedMs(0);
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - started);
    }, 100);
    return () => window.clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    let active = true;
    fetch('/api/skills')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load skills'))))
      .then((data: { skills: LoadedSkill[] }) => {
        if (!active || !Array.isArray(data.skills)) return;
        setSkills(data.skills);
        setAgents((prev) => {
          const next = { ...prev };
          for (const skill of data.skills) {
            const cur = next[skill.id];
            if (cur && cur.status === 'waiting') {
              next[skill.id] = {
                ...cur,
                agentName: skill.agentName,
                model: skill.model,
                displayModel: skill.displayModel,
              };
            }
          }
          return next;
        });
      })
      .catch(() => {
        // Skills list will retry when drawer opens if needed
      });
    return () => {
      active = false;
    };
  }, []);

  const handleTabChange = (tab: TopTab) => {
    setTopTab(tab);
    if (tab === 'A' || tab === 'B') {
      setActiveMode(tab);
      setRoutingNotice(null);
    }
  };

  const handleChipClick = (chip: SampleChip) => {
    setText(chip.text);
    setActiveSampleId(chip.id);
    setActiveMode(chip.mode);
    setTopTab(chip.mode);
    if (chip.persona) setPersona(chip.persona);
    if (chip.intent) setIntent(chip.intent);
    setErrorMsg(null);
    setBlockedDocMessage(null);
    setRoutingNotice(null);
    setPendingQuickWarnings([]);
    setPendingQuickSteps([]);
  };

  const handleClear = () => {
    setText('');
    setActiveSampleId(null);
    setErrorMsg(null);
    setBlockedDocMessage(null);
    setRoutingNotice(null);
    setCompletedRun(null);
    setTypingSteps([]);
    setTypingWarnings([]);
    setPendingQuickWarnings([]);
    setPendingQuickSteps([]);
    lastTypingSigRef.current = '';
    live.clearLiveState();
    setAgents(createInitialAgents(skills));
  };

  const handleCheck = useCallback(async (
    forceMode?: Mode,
    overrideText?: string,
    carriedWarnings?: QuickWarning[],
    carriedSteps?: string[],
  ) => {
    const trimmed = (overrideText ?? text).trim();
    if (trimmed.length < 15) {
      setErrorMsg('Paste a procedure or product page (at least 15 characters) or click a sample chip above.');
      return;
    }

    const fromSampleChip = overrideText === undefined && activeSampleId !== null;
    const requested = forceMode ?? activeMode;
    const warningsToKeep =
      fromSampleChip || requested !== 'A'
        ? []
        : carriedWarnings ?? typingWarnings;
    const stepsToKeep =
      fromSampleChip || requested !== 'A'
        ? []
        : carriedSteps ?? typingSteps;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsRunning(true);
    setErrorMsg(null);
    setBlockedDocMessage(null);
    setRoutingNotice(null);
    setCompletedRun(null);
    setPendingQuickWarnings(warningsToKeep);
    setPendingQuickSteps(stepsToKeep);
    setTypingWarnings([]);
    setTypingSteps([]);
    setAgents(createInitialAgents(skills));
    setActiveMode(requested);
    setTopTab(requested);
    hasScrolledRef.current = false;

    try {
      const response = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          requestedMode: requested,
          ...(forceMode ? { forceMode } : {}),
          persona,
          intent,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawTerminalEvent = false;

      const processChunk = (chunk: string) => {
        const line = chunk
          .split(/\r?\n/)
          .find((l) => l.startsWith('data: '));
        if (!line) return;

        const event = JSON.parse(line.slice(6)) as StreamEvent;

        if (event.type === 'mode-selected') {
          setActiveMode(event.mode);
          setTopTab(event.mode);
          if (event.mode !== 'A') {
            setPendingQuickWarnings([]);
            setPendingQuickSteps([]);
          }
          if (event.unsure) {
            setRoutingNotice({
              kind: 'unsure',
              message: `Not sure what kind of document this is. Checked as a ${
                event.mode === 'A' ? 'procedure' : 'product page'
              }.`,
            });
          } else if (event.switched && !fromSampleChip) {
            const label =
              event.mode === 'B' ? 'product page' : 'procedure';
            const modeName =
              event.mode === 'B' ? 'AI Search Gaps' : 'Procedure Gaps';
            setRoutingNotice({
              kind: 'switched',
              message: `This looks like a ${label}. Routed to ${modeName}.`,
              undoMode: event.requestedMode,
            });
          }
        } else if (event.type === 'agent-update') {
          setAgents((prev) => ({
            ...prev,
            [event.agent.agentId]: event.agent,
          }));
          if (
            event.agent.agentId === 'splitter' &&
            event.agent.status === 'done' &&
            !hasScrolledRef.current
          ) {
            hasScrolledRef.current = true;
            setTimeout(() => {
              resultsRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            }, 80);
          }
        } else if (event.type === 'run-complete') {
          sawTerminalEvent = true;
          setPendingQuickWarnings([]);
          setPendingQuickSteps([]);
          setCompletedRun({
            mode: event.mode,
            totalAgentsRun: event.totalAgentsRun,
            totalDurationMs: event.totalDurationMs,
            modelsUsed: event.modelsUsed,
            orchestrator: event.orchestrator,
            modeAResult: event.modeAResult,
            modeBResult: event.modeBResult,
          });
          if (!hasScrolledRef.current) {
            hasScrolledRef.current = true;
            setTimeout(() => {
              resultsRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            }, 120);
          }
        } else if (event.type === 'run-error') {
          sawTerminalEvent = true;
          setPendingQuickWarnings([]);
          setPendingQuickSteps([]);
          const lower = event.message.toLowerCase();
          if (
            event.code === 'safety_blocked' ||
            lower.includes('safety filter') ||
            lower.includes('blocked by') ||
            lower.includes('prohibited_content')
          ) {
            setBlockedDocMessage(
              "This document was blocked by the model's safety filter. Try another document.",
            );
            setErrorMsg(null);
          } else {
            setErrorMsg(event.message);
          }
          if (!hasScrolledRef.current) {
            hasScrolledRef.current = true;
            setTimeout(() => {
              resultsRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            }, 80);
          }
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split(/\r?\n\r?\n/);
        buffer = chunks.pop() ?? '';
        for (const chunk of chunks) {
          processChunk(chunk);
        }
      }

      if (buffer.trim()) {
        processChunk(buffer);
      }

      if (!sawTerminalEvent) {
        setErrorMsg('The live stream ended before finishing. Please try clicking Check again.');
        setAgents((prev) => {
          const next = { ...prev };
          (Object.keys(next) as AgentId[]).forEach((id) => {
            if (next[id].status === 'running') {
              next[id] = {
                ...next[id],
                status: 'error',
                summary: 'Connection closed before agent finished.',
              };
            }
          });
          return next;
        });
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg(
          err instanceof Error ? err.message : 'Something went wrong while running the agents.',
        );
      }
    } finally {
      setIsRunning(false);
    }
  }, [text, activeMode, activeSampleId, persona, intent, skills, typingWarnings, typingSteps]);

  const live = useLiveProcedure({
    onTranscriptStepsUpdate: (formatted) => {
      setText(formatted);
      setActiveSampleId(null);
      setErrorMsg(null);
    },
    onStopComplete: (finalText) => {
      setText(finalText);
      setActiveSampleId(null);
      void handleCheck(
        undefined,
        finalText,
        liveWarningsRef.current,
        liveStepsRef.current,
      );
    },
    onError: (msg) => {
      setErrorMsg(msg);
    },
  });
  liveWarningsRef.current = live.liveWarnings;
  liveStepsRef.current = live.liveSteps;

  // On-the-fly quick gap check while typing on the Procedure tab (1s pause debounce).
  useEffect(() => {
    if (
      activeMode !== 'A' ||
      live.isLive ||
      live.isConnecting ||
      isRunning ||
      completedRun !== null ||
      activeSampleId !== null
    ) {
      return;
    }

    const steps = parseStepsFromText(text);
    if (steps.length < 2) {
      setTypingSteps(steps);
      setTypingWarnings([]);
      lastTypingSigRef.current = '';
      return;
    }

    const sig = steps.join('\n---\n');
    if (sig === lastTypingSigRef.current) return;

    const timer = window.setTimeout(async () => {
      lastTypingSigRef.current = sig;
      setTypingSteps(steps);
      const seq = ++typingSeqRef.current;
      const beforeStepNumber = steps.length;
      setIsTypingChecking(true);

      try {
        const res = await fetch('/api/quick-gap-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ steps }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          missing?: boolean;
          what?: string;
          spokenAlert?: string;
        };
        if (seq !== typingSeqRef.current) return;
        if (data.missing && (data.what || data.spokenAlert)) {
          setTypingWarnings((prev) => [
            ...prev.filter((w) => w.beforeStepNumber !== beforeStepNumber),
            {
              beforeStepNumber,
              what: data.what || data.spokenAlert || '',
              spokenAlert: data.spokenAlert || data.what || '',
            },
          ]);
        } else {
          setTypingWarnings((prev) =>
            prev.filter((w) => w.beforeStepNumber !== beforeStepNumber),
          );
        }
      } catch {
        // Non-fatal quick check while typing
      } finally {
        if (seq === typingSeqRef.current) {
          setIsTypingChecking(false);
        }
      }
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [
    text,
    activeMode,
    live.isLive,
    live.isConnecting,
    isRunning,
    completedRun,
    activeSampleId,
  ]);

  const handleCopyReport = async () => {
    if (!completedRun) return;
    await navigator.clipboard.writeText(buildReportMarkdown(completedRun));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const selectedAgent = selectedAgentId ? agents[selectedAgentId] : null;
  const selectedSkill = selectedAgentId
    ? skills.find((s) => s.id === selectedAgentId)
    : undefined;

  // Build progressive Mode A view directly from live agent states as each finishes.
  const liveModeAResult: ProgressiveModeAResult | null = (() => {
    if (completedRun?.mode === 'A' && completedRun.modeAResult) {
      return completedRun.modeAResult;
    }
    if (activeMode !== 'A') return null;
    const splitterOut = agents.splitter.output as
      | { title?: string; steps?: { number: number; text: string }[] }
      | undefined;
    if (
      agents.splitter.status !== 'done' ||
      !splitterOut?.steps ||
      splitterOut.steps.length === 0
    ) {
      return null;
    }

    const gapFinderOut =
      agents['gap-finder'].status === 'done'
        ? (agents['gap-finder'].output as GapFinderOutput | undefined) ?? null
        : null;
    const verifierOut =
      agents.verifier.status === 'done'
        ? (agents.verifier.output as VerifierOutput | undefined) ?? null
        : null;
    const safetyOut =
      agents['safety-checker'].status === 'done'
        ? (agents['safety-checker'].output as SafetyCheckerOutput | undefined) ??
          null
        : null;
    const fixerOut =
      agents.fixer.status === 'done'
        ? (agents.fixer.output as FixerOutput | undefined) ?? null
        : null;

    let verdict: ProgressiveModeAResult['verdict'] = 'pending';
    let gapAfterStep: number | null = null;

    if (gapFinderOut && verifierOut) {
      const bothComplete =
        gapFinderOut.status === 'complete' && verifierOut.status === 'complete';
      const bothGap =
        gapFinderOut.status === 'gap' && verifierOut.status === 'gap';
      const samePlace =
        bothGap &&
        gapFinderOut.afterStep != null &&
        verifierOut.afterStep != null &&
        gapFinderOut.afterStep === verifierOut.afterStep;

      if (bothComplete) {
        verdict = 'complete';
      } else if (samePlace) {
        verdict = 'gap';
        gapAfterStep = gapFinderOut.afterStep ?? null;
      } else {
        verdict = 'disagree';
      }
    }

    return {
      verdict,
      title: splitterOut.title || 'Procedure',
      steps: splitterOut.steps,
      gapAfterStep,
      gapFinder: gapFinderOut,
      verifier: verifierOut,
      safetyChecker: safetyOut,
      fixer: fixerOut,
      isCheckingSafety: agents['safety-checker'].status === 'running',
      isDraftingFix: agents.fixer.status === 'running',
    };
  })();

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#202124]">
      {/* Top Bar — 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E8EAED]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand wordmark */}
          <span className="text-[19px] font-bold font-display tracking-tight text-[#202124] whitespace-nowrap shrink-0">
            GapCheck Agents
          </span>

          {/* Zone 2: Mode + Scoreboard tabs */}
          <nav
            aria-label="Workspace tabs"
            className="flex items-center gap-1 sm:gap-2 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => handleTabChange('A')}
              className={`px-3 py-2 rounded-lg text-[13.5px] sm:text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                topTab === 'A'
                  ? 'bg-[#E8F0FE] text-[#1A73E8]'
                  : 'text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]'
              }`}
            >
              Procedure Gaps
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('B')}
              className={`px-3 py-2 rounded-lg text-[13.5px] sm:text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                topTab === 'B'
                  ? 'bg-[#E8F0FE] text-[#1A73E8]'
                  : 'text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]'
              }`}
            >
              AI Search Gaps
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('scoreboard')}
              className={`px-3 py-2 rounded-lg text-[13.5px] sm:text-[14px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                topTab === 'scoreboard'
                  ? 'bg-[#E8F0FE] text-[#1A73E8]'
                  : 'text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]'
              }`}
            >
              Scoreboard
            </button>
          </nav>

          {/* Zone 3: Skills button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setSkillsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DADCE0] bg-white text-[13.5px] font-medium text-[#202124] hover:border-[#1A73E8] hover:text-[#1A73E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span className="hidden sm:inline">Skills</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-7 sm:py-9">
        {topTab === 'scoreboard' ? (
          <ScoreboardTab />
        ) : (
          <div className="space-y-8">
            {/* Hero headline & sample chips */}
            <section className="space-y-4">
              <div className="max-w-3xl">
                <h1 className="text-[clamp(1.9rem,3.6vw,2.75rem)] font-bold tracking-tight leading-[1.15] text-[#202124] [text-wrap:balance]">
                  Find what is missing, before it costs you.
                </h1>
                <p className="mt-2.5 text-[15.5px] sm:text-[16.5px] font-medium text-[#202124]">
                  Two agents check independently. An alarm is raised only when
                  they agree.
                </p>
                <p className="mt-1.5 text-[15.5px] sm:text-[16px] leading-relaxed text-[#5F6368]">
                  A team of Gemini 4 agents checks procedures for skipped steps
                  and product pages for unanswered buyer questions.
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                role="group"
                aria-label="Load a sample document"
              >
                {SAMPLE_CHIPS.map((chip) => {
                  const selected = activeSampleId === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => handleChipClick(chip)}
                      className={`px-3.5 py-2 rounded-full text-[13.5px] font-medium border transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                        selected
                          ? 'bg-[#E8F0FE] border-[#1A73E8] text-[#174EA6]'
                          : 'bg-white border-[#DADCE0] text-[#3C4043] hover:border-[#1A73E8]/60 hover:bg-[#F8F9FA]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Main 2-column workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left: Input panel */}
              <section className="lg:col-span-5 flex flex-col rounded-2xl border border-[#DADCE0] bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(32,33,36,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <label
                    htmlFor="document-input"
                    className="text-[16px] font-semibold text-[#202124]"
                  >
                    {activeMode === 'A'
                      ? 'Paste a procedure'
                      : 'Paste a product or brand page'}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeMode === 'A' && (
                      <>
                        {live.isLive ? (
                          <div className="inline-flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FCE8E6] text-[#C5221F] text-xs font-semibold">
                              <span className="w-2 h-2 rounded-full bg-[#EA4335] animate-pulse" />
                              Live
                            </span>
                            <button
                              type="button"
                              onClick={live.stopLive}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold border border-[#EA4335] bg-[#EA4335] text-white hover:bg-[#C5221F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Square className="w-3.5 h-3.5 fill-current" />
                              Stop
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isRunning || live.isConnecting}
                            onClick={() => {
                              setErrorMsg(null);
                              setCompletedRun(null);
                              setTypingWarnings([]);
                              setPendingQuickWarnings([]);
                              setPendingQuickSteps([]);
                              setActiveSampleId(null);
                              void live.startLive();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border border-[#1A73E8]/50 bg-[#E8F0FE]/70 text-[#174EA6] hover:bg-[#E8F0FE] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            {live.isConnecting ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Connecting…
                              </>
                            ) : (
                              <>
                                <Radio className="w-3.5 h-3.5" />
                                Go live
                              </>
                            )}
                          </button>
                        )}

                        {!live.isLive && !live.isConnecting && (
                          <VoiceRecordButton
                            disabled={isRunning}
                            onError={setErrorMsg}
                            onTranscribed={(formattedSteps) => {
                              setText(formattedSteps);
                              setActiveSampleId(null);
                              setErrorMsg(null);
                              void handleCheck(undefined, formattedSteps);
                            }}
                          />
                        )}
                      </>
                    )}
                    {text && !live.isLive && (
                      <button
                        type="button"
                        onClick={handleClear}
                        className="text-[12.5px] font-medium text-[#5F6368] hover:text-[#202124] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  id="document-input"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (activeSampleId) setActiveSampleId(null);
                  }}
                  placeholder={
                    activeMode === 'A'
                      ? 'Paste a work instruction, lab protocol, SOP, or repair guide…'
                      : 'Paste product page copy, specifications, and highlights…'
                  }
                  className="flex-1 min-h-[260px] w-full rounded-xl border border-[#DADCE0] bg-[#F8F9FA]/70 p-4 text-[15px] leading-relaxed text-[#202124] placeholder:text-[#80868B] focus:bg-white focus:border-[#1A73E8] focus:ring-2 focus:ring-[#1A73E8]/15 focus:outline-none transition-all resize-y"
                />

                {activeMode === 'B' && (
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 animate-gc-fade-up">
                    <div>
                      <label
                        htmlFor="persona-select"
                        className="block text-[12.5px] font-medium text-[#5F6368] mb-1.5"
                      >
                        Buyer persona
                      </label>
                      <select
                        id="persona-select"
                        value={persona}
                        onChange={(e) => setPersona(e.target.value)}
                        className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2.5 text-[14px] text-[#202124] focus:border-[#1A73E8] focus:ring-2 focus:ring-[#1A73E8]/15 focus:outline-none"
                      >
                        {BUYER_PERSONAS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="intent-select"
                        className="block text-[12.5px] font-medium text-[#5F6368] mb-1.5"
                      >
                        Buyer intent
                      </label>
                      <select
                        id="intent-select"
                        value={intent}
                        onChange={(e) => setIntent(e.target.value)}
                        className="w-full rounded-xl border border-[#DADCE0] bg-white px-3 py-2.5 text-[14px] text-[#202124] focus:border-[#1A73E8] focus:ring-2 focus:ring-[#1A73E8]/15 focus:outline-none"
                      >
                        {BUYER_INTENTS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-[#EA4335]/40 bg-[#FCE8E6] px-4 py-3 text-[13.5px] text-[#C5221F]"
                  >
                    {errorMsg}
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between gap-4">
                  <span className="text-[12.5px] text-[#5F6368] tabular-nums">
                    {text.trim().length} characters
                  </span>

                  <button
                    type="button"
                    onClick={() => handleCheck()}
                    disabled={isRunning}
                    className="inline-flex items-center justify-center gap-2 min-w-[168px] h-12 px-7 rounded-xl bg-[#1A73E8] text-white text-[16px] font-semibold hover:bg-[#1557B0] active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed transition-all shadow-[0_2px_6px_rgba(26,115,232,0.28)] cursor-pointer"
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Checking…
                      </>
                    ) : (
                      <>
                        <SearchCheck className="w-5 h-5" />
                        Check
                      </>
                    )}
                  </button>
                </div>
              </section>

              {/* Right: Live Agent Board */}
              <div className="lg:col-span-7">
                <AgentFlowBoard
                  activeMode={activeMode}
                  agents={agents}
                  selectedAgentId={selectedAgentId}
                  onSelectAgent={setSelectedAgentId}
                  isRunning={isRunning}
                  elapsedMs={elapsedMs}
                  totalDurationMs={completedRun?.totalDurationMs}
                  totalAgentsRun={completedRun?.totalAgentsRun}
                />
              </div>
            </div>

            {/* Live dictation / 1-second typing quick gap check */}
            {activeMode === 'A' &&
              !liveModeAResult &&
              (live.isLive ||
                live.isCheckingQuick ||
                typingWarnings.length > 0 ||
                pendingQuickWarnings.length > 0 ||
                isTypingChecking) && (
                <LiveModeCard
                  isLive={live.isLive}
                  isCheckingQuick={
                    live.isLive
                      ? live.isCheckingQuick
                      : isRunning
                        ? false
                        : isTypingChecking
                  }
                  micLevel={live.micLevel}
                  isVoiceActive={live.isVoiceActive}
                  steps={
                    live.isLive
                      ? live.liveSteps
                      : pendingQuickWarnings.length > 0
                        ? pendingQuickSteps
                        : typingSteps
                  }
                  currentDraft={live.isLive ? live.liveDraft : undefined}
                  warnings={
                    live.isLive
                      ? live.liveWarnings
                      : pendingQuickWarnings.length > 0
                        ? pendingQuickWarnings
                        : typingWarnings
                  }
                  sourceLabel={
                    live.isLive
                      ? 'Live transcript & gap check'
                      : pendingQuickWarnings.length > 0
                        ? 'Possible gap — confirming with full agent team'
                        : 'Quick check while typing'
                  }
                />
              )}

            {/* Results section — streams Mode A live as soon as Splitter finishes */}
            {(blockedDocMessage ||
              routingNotice ||
              liveModeAResult ||
              (completedRun?.mode === 'B' && completedRun.modeBResult)) && (
              <section
                ref={resultsRef}
                aria-label="GapCheck results"
                className="pt-2 space-y-4 scroll-mt-20"
              >
                {blockedDocMessage && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-[#F9AB00]/65 bg-[#FEF7E0] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-gc-fade-up"
                  >
                    <div className="flex items-start gap-3">
                      <ShieldAlert className="w-6 h-6 text-[#B06000] shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-[17px] font-semibold text-[#7A4B00]">
                          Document blocked by safety filter
                        </h3>
                        <p className="mt-1 text-[14.5px] text-[#5F4100]">
                          {blockedDocMessage}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleClear();
                        document.getElementById('document-input')?.focus();
                      }}
                      className="inline-flex items-center justify-center px-4 py-2 rounded-xl border border-[#F9AB00]/70 bg-white text-[13.5px] font-semibold text-[#7A4B00] hover:bg-[#FFFDF5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Try another document
                    </button>
                  </div>
                )}

                {/* Small blue routing notice above the result */}
                {routingNotice && (
                  <div
                    role="status"
                    className="rounded-xl border border-[#1A73E8]/30 bg-[#E8F0FE]/75 px-4 py-2.5 text-[13.5px] text-[#174EA6] flex flex-wrap items-center justify-between gap-3 animate-gc-fade-up"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span>{routingNotice.message}</span>
                      {routingNotice.kind === 'switched' &&
                        routingNotice.undoMode && (
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => handleCheck(routingNotice.undoMode)}
                            className="font-semibold underline underline-offset-2 text-[#1A73E8] hover:text-[#1557B0] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            Undo
                          </button>
                        )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setRoutingNotice(null)}
                      className="p-1 rounded hover:bg-[#1A73E8]/10 cursor-pointer"
                      aria-label="Dismiss notice"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {(liveModeAResult ||
                  (completedRun?.mode === 'B' && completedRun.modeBResult)) && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-[22px] font-bold text-[#202124]">
                          {liveModeAResult
                            ? 'Procedure gap report'
                            : 'AI search readiness report'}
                        </h2>
                        <p className="text-[13.5px] text-[#5F6368]">
                          {completedRun
                            ? completedRun.orchestrator.documentType
                            : 'Live results — updating as agents finish'}
                        </p>
                      </div>
                      {completedRun && (
                        <button
                          type="button"
                          onClick={handleCopyReport}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#DADCE0] bg-white text-[14px] font-medium text-[#202124] hover:border-[#1A73E8] hover:text-[#1A73E8] transition-colors cursor-pointer shrink-0"
                        >
                          {copiedReport ? (
                            <>
                              <Check className="w-4 h-4 text-[#137333]" />
                              Copied report
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              Copy report
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {liveModeAResult && (
                      <ModeAResultView
                        result={liveModeAResult}
                        provisionalWarnings={pendingQuickWarnings}
                      />
                    )}

                    {completedRun?.mode === 'B' && completedRun.modeBResult && (
                      <ModeBResultView result={completedRun.modeBResult} />
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* Quiet bottom summary line */}
      <footer className="border-t border-[#E8EAED] bg-[#F8F9FA]/70 mt-10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3.5 text-[13px] text-[#5F6368] space-y-1.5 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isRunning ? (
              <span>
                Running agents…{' '}
                <span className="font-semibold text-[#1A73E8]">
                  {(elapsedMs / 1000).toFixed(1)}s
                </span>
              </span>
            ) : completedRun ? (
              <span>
                <span className="font-semibold text-[#202124]">
                  Total time: {(completedRun.totalDurationMs / 1000).toFixed(1)}s
                </span>{' '}
                · {completedRun.totalAgentsRun} agents run · Models:{' '}
                {completedRun.modelsUsed.join(', ')}
              </span>
            ) : (
              <span>
                Ready — all results come from live Gemini 4 agent calls
              </span>
            )}
            <span>GapCheck Agents</span>
          </div>
          <p className="text-[12.5px] text-[#5F6368]">
            Measured on MissingStep, a benchmark of 200 real procedures.
          </p>
        </div>
      </footer>

      {/* Slide-over drawers */}
      <InspectorDrawer
        agent={selectedAgent}
        skill={selectedSkill}
        onClose={() => setSelectedAgentId(null)}
      />
      <SkillsDrawer
        open={skillsOpen}
        skills={skills}
        onClose={() => setSkillsOpen(false)}
      />
    </div>
  );
}
