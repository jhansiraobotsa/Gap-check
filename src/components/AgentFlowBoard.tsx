import {
  AlertCircle,
  ArrowDown,
  CheckCircle2,
  Clock,
  Loader2,
  MinusCircle,
} from 'lucide-react';
import type { AgentCardState, AgentId, Mode } from '../types';

interface AgentFlowBoardProps {
  activeMode: Mode;
  agents: Record<AgentId, AgentCardState>;
  selectedAgentId: AgentId | null;
  onSelectAgent: (id: AgentId) => void;
  isRunning: boolean;
  elapsedMs: number;
  totalDurationMs?: number;
  totalAgentsRun?: number;
}

function formatDuration(ms?: number): string {
  if (ms == null) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function StatusLabel({ status }: { status: AgentCardState['status'] }) {
  switch (status) {
    case 'running':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A73E8] whitespace-nowrap shrink-0">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Running
        </span>
      );
    case 'done':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#137333] whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Done
        </span>
      );
    case 'skipped':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5F6368] whitespace-nowrap shrink-0">
          <MinusCircle className="w-3.5 h-3.5" />
          Skipped
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#C5221F] whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5" />
          Error
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5F6368] whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5" />
          Waiting
        </span>
      );
  }
}

function AgentCard({
  agent,
  selected,
  onClick,
}: {
  agent: AgentCardState;
  selected: boolean;
  onClick: () => void;
}) {
  const isRunning = agent.status === 'running';
  const isDone = agent.status === 'done';
  const isError = agent.status === 'error';
  const isSkipped = agent.status === 'skipped';

  const borderClass = selected
    ? 'border-[#1A73E8] ring-2 ring-[#1A73E8]/20'
    : isRunning
      ? 'border-[#1A73E8] animate-gc-pulse-ring'
      : isError
        ? 'border-[#EA4335]/70'
        : isDone
          ? 'border-[#34A853]/45 hover:border-[#1A73E8]/60'
          : 'border-[#DADCE0] hover:border-[#1A73E8]/50';

  const bgClass = isSkipped
    ? 'bg-[#F8F9FA] opacity-75'
    : isRunning
      ? 'bg-[#E8F0FE]/30'
      : 'bg-white';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full text-left rounded-xl border p-3.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] cursor-pointer shadow-[0_1px_2px_rgba(32,33,36,0.04)] hover:shadow-[0_4px_12px_rgba(32,33,36,0.08)] ${borderClass} ${bgClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-[#202124] truncate">
            {agent.agentName}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono text-[#5F6368]">
            <span className="truncate">{agent.displayModel}</span>
            {agent.fallbackUsed && (
              <span className="font-sans font-semibold text-[#A05A00] bg-[#FEF7E0] px-1.5 py-0.5 rounded text-[10px]">
                fallback
              </span>
            )}
          </div>
        </div>
        <StatusLabel status={agent.status} />
      </div>

      <p className="mt-2.5 text-[12.5px] leading-snug text-[#3C4043] line-clamp-2 min-h-[1.75rem]">
        {agent.summary ||
          (isRunning
            ? 'Analyzing document…'
            : isSkipped
              ? 'Not required for this run.'
              : 'Ready to run.')}
      </p>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[#5F6368] border-t border-[#F1F3F4] pt-2">
        <span className="font-mono tabular-nums">
          {formatDuration(agent.durationMs)}
        </span>
        <span className="text-[#1A73E8] font-medium opacity-80 group-hover:opacity-100 transition-opacity">
          Inspect
        </span>
      </div>
    </button>
  );
}

function VerticalArrow({ active }: { active?: boolean }) {
  return (
    <div className="flex justify-center py-1" aria-hidden="true">
      <ArrowDown
        className={`w-4 h-4 transition-colors duration-200 ${
          active ? 'text-[#1A73E8]' : 'text-[#BDC1C6]'
        }`}
      />
    </div>
  );
}

function ForkConnector({ active }: { active?: boolean }) {
  const stroke = active ? '#1A73E8' : '#BDC1C6';
  return (
    <div className="w-full h-7 flex items-center justify-center" aria-hidden="true">
      <svg
        viewBox="0 0 320 28"
        className="w-full max-w-[340px] h-7 overflow-visible"
        fill="none"
      >
        <path
          d="M160 0 V12 M80 12 H240 M80 12 V24 M240 12 V24"
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path d="M75 20 L80 26 L85 20" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M235 20 L240 26 L245 20" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function MergeConnector({ active }: { active?: boolean }) {
  const stroke = active ? '#1A73E8' : '#BDC1C6';
  return (
    <div className="w-full h-7 flex items-center justify-center" aria-hidden="true">
      <svg
        viewBox="0 0 320 28"
        className="w-full max-w-[340px] h-7 overflow-visible"
        fill="none"
      >
        <path
          d="M80 2 V14 M240 2 V14 M80 14 H240 M160 14 V24"
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path d="M155 20 L160 26 L165 20" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function AgentFlowBoard({
  activeMode,
  agents,
  selectedAgentId,
  onSelectAgent,
  isRunning,
  elapsedMs,
  totalDurationMs,
  totalAgentsRun,
}: AgentFlowBoardProps) {
  const orchestrator = agents.orchestrator;

  return (
    <section
      aria-label="Live Agent Board"
      className="rounded-2xl border border-[#DADCE0] bg-[#F8F9FA]/70 p-4 sm:p-5 h-full flex flex-col"
    >
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-[16px] font-semibold text-[#202124]">
            Live agent board
          </h2>
          <p className="text-[12.5px] text-[#5F6368]">
            {activeMode === 'A'
              ? 'Gap Finder and Verifier run independently in parallel'
              : 'Mode B pipeline for AI answer readiness (GEO & AEO)'}
          </p>
        </div>
        <span className="text-xs font-medium text-[#5F6368] whitespace-nowrap shrink-0">
          Click any card
        </span>
      </div>

      <div className="flex-1 flex flex-col justify-center">
        {/* Orchestrator at top */}
        <div className="max-w-[360px] w-full mx-auto">
          <AgentCard
            agent={orchestrator}
            selected={selectedAgentId === 'orchestrator'}
            onClick={() => onSelectAgent('orchestrator')}
          />
        </div>

        <VerticalArrow
          active={
            orchestrator.status === 'done' || orchestrator.status === 'running'
          }
        />

        {activeMode === 'A' ? (
          <>
            {/* Splitter */}
            <div className="max-w-[360px] w-full mx-auto">
              <AgentCard
                agent={agents.splitter}
                selected={selectedAgentId === 'splitter'}
                onClick={() => onSelectAgent('splitter')}
              />
            </div>

            {/* Parallel split into Gap Finder & Verifier */}
            <ForkConnector
              active={
                agents.splitter.status === 'done' ||
                agents['gap-finder'].status === 'running' ||
                agents.verifier.status === 'running'
              }
            />

            <div className="relative">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <AgentCard
                  agent={agents['gap-finder']}
                  selected={selectedAgentId === 'gap-finder'}
                  onClick={() => onSelectAgent('gap-finder')}
                />
                <AgentCard
                  agent={agents.verifier}
                  selected={selectedAgentId === 'verifier'}
                  onClick={() => onSelectAgent('verifier')}
                />
              </div>
              <div className="mt-1.5 text-center text-[11px] font-medium text-[#5F6368]">
                Parallel independent check — neither sees the other&apos;s answer
              </div>
            </div>

            {/* Parallel merge into Safety Checker & Fixer */}
            <MergeConnector
              active={
                agents['gap-finder'].status === 'done' &&
                agents.verifier.status === 'done'
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <AgentCard
                agent={agents['safety-checker']}
                selected={selectedAgentId === 'safety-checker'}
                onClick={() => onSelectAgent('safety-checker')}
              />
              <AgentCard
                agent={agents.fixer}
                selected={selectedAgentId === 'fixer'}
                onClick={() => onSelectAgent('fixer')}
              />
            </div>
          </>
        ) : (
          <>
            {/* Persona Agent */}
            <div className="max-w-[380px] w-full mx-auto">
              <AgentCard
                agent={agents.persona}
                selected={selectedAgentId === 'persona'}
                onClick={() => onSelectAgent('persona')}
              />
            </div>

            <VerticalArrow
              active={
                agents.persona.status === 'done' ||
                agents.coverage.status === 'running'
              }
            />

            {/* Coverage Agent */}
            <div className="max-w-[380px] w-full mx-auto">
              <AgentCard
                agent={agents.coverage}
                selected={selectedAgentId === 'coverage'}
                onClick={() => onSelectAgent('coverage')}
              />
            </div>

            <VerticalArrow
              active={
                agents.coverage.status === 'done' ||
                agents['answer-writer'].status === 'running'
              }
            />

            {/* Answer Writer */}
            <div className="max-w-[380px] w-full mx-auto">
              <AgentCard
                agent={agents['answer-writer']}
                selected={selectedAgentId === 'answer-writer'}
                onClick={() => onSelectAgent('answer-writer')}
              />
            </div>
          </>
        )}
      </div>

      {/* Total time footer at the bottom of the agent board */}
      <div className="mt-4 pt-3 border-t border-[#E8EAED] flex items-center justify-between gap-2 text-[13px] text-[#5F6368] tabular-nums">
        {isRunning ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-[#1A73E8]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Running… {(elapsedMs / 1000).toFixed(1)}s
          </span>
        ) : totalDurationMs != null ? (
          <span>
            <span className="font-semibold text-[#202124]">
              Total time: {(totalDurationMs / 1000).toFixed(1)}s
            </span>
            {totalAgentsRun != null && ` · ${totalAgentsRun} agents run`}
          </span>
        ) : (
          <span>Total time appears here after each run</span>
        )}
        <span className="text-[12px] text-[#80868B] whitespace-nowrap">
          Mode {activeMode}
        </span>
      </div>
    </section>
  );
}
