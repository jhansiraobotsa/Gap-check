import { AlertTriangle, Loader2, Mic } from 'lucide-react';

export interface QuickWarning {
  /** Insert the warning card immediately BEFORE this 1-based step number. */
  beforeStepNumber: number;
  what: string;
  spokenAlert: string;
  /** True only once the full agent team confirms the gap; amber "possible gap" until then. */
  confirmed?: boolean;
}

interface LiveModeCardProps {
  isLive: boolean;
  isCheckingQuick: boolean;
  micLevel?: number;
  isVoiceActive?: boolean;
  steps: string[];
  currentDraft?: string;
  warnings: QuickWarning[];
  sourceLabel?: string;
}

export function LiveModeCard({
  isLive,
  isCheckingQuick,
  micLevel = 0,
  isVoiceActive = false,
  steps,
  currentDraft,
  warnings,
  sourceLabel,
}: LiveModeCardProps) {
  if (!isLive && warnings.length === 0 && !isCheckingQuick) {
    return null;
  }

  const warningByStep = new Map<number, QuickWarning>();
  for (const w of warnings) {
    warningByStep.set(w.beforeStepNumber, w);
  }

  return (
    <section
      aria-label="Live step check"
      className="rounded-2xl border border-[#DADCE0] bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(32,33,36,0.04)] animate-gc-fade-up"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5">
          {isLive && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FCE8E6] text-[#C5221F] text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-[#EA4335] animate-pulse" />
              Live
            </span>
          )}
          <h3 className="text-[17px] font-semibold text-[#202124]">
            {sourceLabel || (isLive ? 'Listening for steps…' : 'On-the-fly gap check')}
          </h3>
        </div>

        {isCheckingQuick && (
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#1A73E8]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Quick check…
          </span>
        )}
      </div>

      {/* Live microphone level bar */}
      {isLive && (
        <div className="mb-4 rounded-xl border border-[#E8EAED] bg-[#F8F9FA] px-3.5 py-2.5 flex items-center gap-3">
          <Mic
            className={`w-4 h-4 shrink-0 transition-colors ${
              isVoiceActive ? 'text-[#1A73E8]' : 'text-[#80868B]'
            }`}
          />
          <div
            className="flex-1 h-2.5 rounded-full bg-[#E8EAED] overflow-hidden relative"
            aria-label="Microphone level"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={micLevel}
          >
            <div
              className={`h-full rounded-full transition-all duration-75 ${
                isVoiceActive ? 'bg-[#34A853]' : 'bg-[#1A73E8]/55'
              }`}
              style={{ width: `${Math.max(2, micLevel)}%` }}
            />
          </div>
          <span className="text-[12px] font-medium text-[#5F6368] w-28 text-right whitespace-nowrap shrink-0">
            {isVoiceActive ? 'Voice detected' : 'Quiet — listening'}
          </span>
        </div>
      )}

      {steps.length === 0 && !currentDraft ? (
        <p className="text-[14.5px] text-[#5F6368]">
          Speak English procedure steps. Say &ldquo;next&rdquo; or
          &ldquo;step&rdquo;, or pause for two seconds, to start a new step.
        </p>
      ) : (
        <ol className="space-y-2.5">
          {steps.map((step, idx) => {
            const stepNum = idx + 1;
            const warn = warningByStep.get(stepNum);
            return (
              <li key={`${stepNum}-${step.slice(0, 12)}`}>
                {warn && (
                  <div
                    role="alert"
                    className={`animate-gc-slide-open mb-2.5 rounded-xl border p-3.5 flex items-start gap-2.5 transition-colors ${
                      warn.confirmed
                        ? 'border-[#EA4335]/45 bg-[#FCE8E6]/75'
                        : 'border-[#F9AB00]/65 bg-[#FEF7E0]'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        warn.confirmed ? 'text-[#C5221F]' : 'text-[#B06000]'
                      }`}
                    />
                    <div>
                      <div
                        className={`text-[13.5px] font-semibold ${
                          warn.confirmed ? 'text-[#C5221F]' : 'text-[#B06000]'
                        }`}
                      >
                        {warn.confirmed
                          ? `Confirmed gap before Step ${stepNum}`
                          : `Possible gap before Step ${stepNum}`}
                      </div>
                      <div className="text-[14.5px] font-medium text-[#202124] mt-0.5">
                        {warn.what || warn.spokenAlert}
                      </div>
                      {!warn.confirmed && (
                        <div className="text-[12px] text-[#7A4B00] mt-1">
                          Waiting for the full agent team to confirm
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-3 rounded-xl border border-[#E8EAED] bg-[#F8F9FA]/70 px-4 py-3">
                  <span className="flex items-center justify-center w-6.5 h-6.5 rounded-full bg-[#E8F0FE] text-[#1A73E8] text-[12.5px] font-semibold font-mono tabular-nums shrink-0 mt-0.5">
                    {stepNum}
                  </span>
                  <p className="text-[15px] leading-relaxed text-[#202124]">
                    {step}
                  </p>
                </div>
              </li>
            );
          })}

          {currentDraft && (
            <li className="flex items-start gap-3 rounded-xl border border-dashed border-[#1A73E8]/45 bg-[#E8F0FE]/35 px-4 py-3">
              <span className="flex items-center justify-center w-6.5 h-6.5 rounded-full bg-white text-[#1A73E8] text-[12.5px] font-semibold font-mono tabular-nums shrink-0 mt-0.5">
                {steps.length + 1}
              </span>
              <p className="text-[15px] leading-relaxed text-[#3C4043] italic">
                {currentDraft}
              </p>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}
