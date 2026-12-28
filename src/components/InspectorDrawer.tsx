import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AgentCardState, LoadedSkill } from '../types';

interface InspectorDrawerProps {
  agent: AgentCardState | null;
  skill: LoadedSkill | undefined;
  onClose: () => void;
}

type InspectorTab = 'skill' | 'input' | 'output';

export function InspectorDrawer({
  agent,
  skill,
  onClose,
}: InspectorDrawerProps) {
  const [tab, setTab] = useState<InspectorTab>('output');

  useEffect(() => {
    if (!agent) return;
    if (agent.output !== undefined) setTab('output');
    else if (agent.input !== undefined) setTab('input');
    else setTab('skill');
  }, [agent]);

  useEffect(() => {
    if (!agent) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [agent, onClose]);

  if (!agent) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#202124]/30 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${agent.agentName} inspector`}
    >
      <div
        className="w-full max-w-[560px] h-full bg-white shadow-2xl border-l border-[#DADCE0] flex flex-col animate-gc-drawer-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E8EAED] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-semibold text-[#202124]">
              {agent.agentName}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] font-mono text-[#5F6368]">
              <span>{agent.displayModel}</span>
              {agent.model !== agent.displayModel && (
                <span className="text-[#80868B]">({agent.model})</span>
              )}
              {agent.fallbackUsed && (
                <span className="font-sans font-semibold text-[#A05A00] bg-[#FEF7E0] px-1.5 py-0.5 rounded text-[11px]">
                  fallback
                </span>
              )}
              {agent.durationMs != null && (
                <span className="tabular-nums">
                  · {(agent.durationMs / 1000).toFixed(2)}s
                </span>
              )}
            </div>
            {agent.fallbackReason && (
              <p className="mt-1.5 text-[12px] text-[#A05A00]">
                Retried with fallback after: {agent.fallbackReason}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="p-2 rounded-lg text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-[#E8EAED] flex items-center gap-5">
          {(['skill', 'input', 'output'] as InspectorTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`pb-2.5 text-[13.5px] font-semibold capitalize border-b-2 transition-colors cursor-pointer ${
                tab === t
                  ? 'border-[#1A73E8] text-[#1A73E8]'
                  : 'border-transparent text-[#5F6368] hover:text-[#202124]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'skill' && (
            <div className="space-y-3">
              {skill ? (
                <>
                  <div className="text-[12px] font-mono text-[#5F6368]">
                    {skill.filePath}
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-[#202124] bg-[#F8F9FA] border border-[#E8EAED] rounded-xl p-4">
                    {skill.rawContent}
                  </pre>
                </>
              ) : (
                <p className="text-[14px] text-[#5F6368]">
                  Skill file could not be loaded yet.
                </p>
              )}
            </div>
          )}

          {tab === 'input' && (
            <div>
              {agent.input !== undefined ? (
                <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-[#202124] bg-[#F8F9FA] border border-[#E8EAED] rounded-xl p-4">
                  {JSON.stringify(agent.input, null, 2)}
                </pre>
              ) : (
                <p className="text-[14px] text-[#5F6368]">
                  No input recorded yet. Run a check to inspect what this agent
                  receives.
                </p>
              )}
            </div>
          )}

          {tab === 'output' && (
            <div>
              {agent.error && (
                <div className="mb-3 rounded-xl border border-[#EA4335]/40 bg-[#FCE8E6] p-3.5 text-[13.5px] text-[#C5221F]">
                  {agent.error}
                </div>
              )}
              {agent.output !== undefined ? (
                <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-[#202124] bg-[#F8F9FA] border border-[#E8EAED] rounded-xl p-4">
                  {JSON.stringify(agent.output, null, 2)}
                </pre>
              ) : (
                <p className="text-[14px] text-[#5F6368]">
                  {agent.status === 'skipped'
                    ? agent.summary || 'This agent was skipped for this run.'
                    : agent.status === 'running'
                      ? 'Waiting for live response…'
                      : 'No output yet. Run a check to inspect the live response.'}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
