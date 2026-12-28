import { BookOpen, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LoadedSkill } from '../types';

interface SkillsDrawerProps {
  open: boolean;
  skills: LoadedSkill[];
  onClose: () => void;
}

export function SkillsDrawer({ open, skills, onClose }: SkillsDrawerProps) {
  const [activeId, setActiveId] = useState<string>('orchestrator');

  useEffect(() => {
    if (open && skills.length > 0 && !skills.some((s) => s.id === activeId)) {
      setActiveId(skills[0].id);
    }
  }, [open, skills, activeId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeSkill = skills.find((s) => s.id === activeId) || skills[0];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#202124]/30 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Agent Skills"
    >
      <div
        className="w-full max-w-[820px] h-full bg-white shadow-2xl border-l border-[#DADCE0] flex flex-col animate-gc-drawer-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E8EAED] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#1A73E8]" />
            <div>
              <h2 className="text-[18px] font-semibold text-[#202124]">
                Agent skills
              </h2>
              <p className="text-[12.5px] text-[#5F6368]">
                Loaded from <code className="font-mono">skills/&lt;agent-name&gt;/SKILL.md</code> at server start
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close skills panel"
            className="p-2 rounded-lg text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 flex flex-col sm:flex-row min-h-0">
          {/* Skill list */}
          <nav
            aria-label="Skill files"
            className="sm:w-60 border-b sm:border-b-0 sm:border-r border-[#E8EAED] overflow-y-auto p-3 flex sm:flex-col gap-1 shrink-0"
          >
            {skills.map((skill) => {
              const selected = activeSkill?.id === skill.id;
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => setActiveId(skill.id)}
                  className={`text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer shrink-0 sm:w-full ${
                    selected
                      ? 'bg-[#E8F0FE] text-[#174EA6]'
                      : 'text-[#3C4043] hover:bg-[#F1F3F4]'
                  }`}
                >
                  <div className="text-[13.5px] font-semibold whitespace-nowrap">
                    {skill.agentName}
                  </div>
                  <div className="text-[11px] font-mono text-[#5F6368] whitespace-nowrap mt-0.5">
                    {skill.displayModel} ·{' '}
                    {skill.mode === 'shared'
                      ? 'Router'
                      : `Mode ${skill.mode}`}
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Skill file viewer */}
          <div className="flex-1 overflow-y-auto p-5">
            {activeSkill ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[13px] font-mono font-medium text-[#1A73E8]">
                    {activeSkill.filePath}
                  </span>
                  <span className="text-[12px] text-[#5F6368]">
                    {activeSkill.displayModel}
                  </span>
                </div>
                <p className="text-[14px] text-[#3C4043] leading-relaxed">
                  {activeSkill.description}
                </p>
                <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-[#202124] bg-[#F8F9FA] border border-[#E8EAED] rounded-xl p-4">
                  {activeSkill.rawContent}
                </pre>
              </div>
            ) : (
              <p className="text-[14px] text-[#5F6368]">
                No skill files found.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
