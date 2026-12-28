import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  FixerOutput,
  GapFinderOutput,
  SafetyCheckerOutput,
  VerifierOutput,
} from '../types';
import type { QuickWarning } from './LiveModeCard';

export interface ProgressiveModeAResult {
  verdict: 'pending' | 'gap' | 'disagree' | 'complete';
  title: string;
  steps: { number: number; text: string }[];
  gapAfterStep: number | null;
  gapFinder?: GapFinderOutput | null;
  verifier?: VerifierOutput | null;
  safetyChecker?: SafetyCheckerOutput | null;
  fixer?: FixerOutput | null;
  isDraftingFix?: boolean;
  isCheckingSafety?: boolean;
}

interface ModeAResultProps {
  result: ProgressiveModeAResult;
  provisionalWarnings?: QuickWarning[];
}

function buildWarningSentence(result: ProgressiveModeAResult): string {
  const rawTitle = (
    result.gapFinder?.missingTitle ||
    result.verifier?.missingTitle ||
    result.fixer?.suggestedStep ||
    'a required step'
  )
    .trim()
    .replace(/\.+$/, '');

  const rawWhy = (result.safetyChecker?.why || '')
    .trim()
    .replace(/\.+$/, '');

  if (rawWhy) {
    const lowerWhy =
      rawWhy.length > 1
        ? rawWhy.charAt(0).toLowerCase() + rawWhy.slice(1)
        : rawWhy;
    return `Warning: missing step — ${rawTitle}, because ${lowerWhy}.`;
  }
  return `Warning: missing step — ${rawTitle}.`;
}

function MissingStepCard({ result }: { result: ProgressiveModeAResult }) {
  const after = result.gapAfterStep ?? 0;
  const total = result.steps.length;
  const locationLabel =
    after === 0
      ? 'Before Step 1'
      : after >= total
        ? `After Step ${total}`
        : `Between Step ${after} and Step ${after + 1}`;

  const missingTitle =
    result.gapFinder?.missingTitle || result.verifier?.missingTitle;

  const [audioState, setAudioState] = useState<'idle' | 'loading' | 'playing'>(
    'idle',
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const canSpeak = Boolean(
    missingTitle || result.fixer?.suggestedStep || result.safetyChecker?.why,
  );

  const handleToggleWarningAudio = async () => {
    setAudioError(null);

    if (audioState === 'playing' && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setAudioState('idle');
      return;
    }

    setAudioState('loading');
    try {
      const sentence = buildWarningSentence(result);
      const response = await fetch('/api/voice/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sentence }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.audioBase64 !== 'string') {
        throw new Error(data.error || 'Could not generate warning audio.');
      }

      const audio = new Audio(
        `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`,
      );
      audioRef.current = audio;
      audio.onended = () => setAudioState('idle');
      audio.onerror = () => {
        setAudioState('idle');
        setAudioError('Audio playback failed on this browser.');
      };
      await audio.play();
      setAudioState('playing');
    } catch (err) {
      setAudioState('idle');
      setAudioError(
        err instanceof Error
          ? err.message
          : 'Could not play the warning audio.',
      );
    }
  };

  return (
    <div
      className="animate-gc-slide-open my-3 rounded-2xl border border-[#EA4335]/45 bg-[#FCE8E6]/65 p-4 sm:p-5 shadow-[0_2px_8px_rgba(234,67,53,0.08)]"
      role="alert"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="inline-flex items-center gap-2 text-[#C5221F] font-semibold text-[15px]">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          Missing step found · {locationLabel}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {result.safetyChecker ? (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold animate-gc-fade-up ${
                result.safetyChecker.isSafetyCritical
                  ? 'bg-[#EA4335] text-white'
                  : 'bg-white text-[#5F6368] border border-[#DADCE0]'
              }`}
            >
              {result.safetyChecker.isSafetyCritical ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              {result.safetyChecker.isSafetyCritical
                ? 'Safety-critical'
                : 'Non-critical'}
            </span>
          ) : result.isCheckingSafety ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 border border-[#EA4335]/25 text-xs font-medium text-[#C5221F]">
              <Loader2 className="w-3 h-3 animate-spin" />
              Checking safety…
            </span>
          ) : null}

          {canSpeak && (
            <button
              type="button"
              onClick={handleToggleWarningAudio}
              disabled={audioState === 'loading' || result.isCheckingSafety}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#EA4335]/40 text-xs font-semibold text-[#C5221F] hover:bg-[#EA4335] hover:text-white transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {audioState === 'loading' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading…
                </>
              ) : audioState === 'playing' ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  Stop warning
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  Read warning aloud
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {audioError && (
        <p className="mb-2 text-[12.5px] text-[#C5221F]">{audioError}</p>
      )}

      {missingTitle && (
        <h4 className="text-[16px] font-semibold text-[#202124] mb-1.5">
          {missingTitle}
        </h4>
      )}

      {result.fixer ? (
        <div className="mt-2 rounded-xl bg-white border border-[#EA4335]/20 p-3.5 animate-gc-fade-up">
          <div className="text-[11px] font-semibold text-[#C5221F] mb-1">
            Suggested step to insert
          </div>
          <p className="text-[15px] leading-relaxed text-[#202124]">
            {result.fixer.suggestedStep}
          </p>
          {result.fixer.verificationCue && (
            <p className="mt-2 text-[13px] text-[#5F6368]">
              Done when: {result.fixer.verificationCue}
            </p>
          )}
        </div>
      ) : result.isDraftingFix ? (
        <div className="mt-2 rounded-xl bg-white/90 border border-[#EA4335]/20 p-3.5 flex items-center gap-2 text-[13.5px] text-[#5F6368]">
          <Loader2 className="w-4 h-4 animate-spin text-[#C5221F] shrink-0" />
          Writing suggested step…
        </div>
      ) : null}

      {result.safetyChecker && (
        <p className="mt-3 text-[13.5px] leading-snug text-[#7F1D1D] animate-gc-fade-up">
          <span className="font-semibold">
            {result.safetyChecker.riskCategory}:
          </span>{' '}
          {result.safetyChecker.why}
        </p>
      )}
    </div>
  );
}

export function ModeAResultView({
  result,
  provisionalWarnings = [],
}: ModeAResultProps) {
  const [showPairChecks, setShowPairChecks] = useState(false);
  const provisionalByStep = new Map<number, QuickWarning>();
  if (result.verdict === 'pending') {
    for (const w of provisionalWarnings) {
      provisionalByStep.set(w.beforeStepNumber, w);
    }
  }

  return (
    <div className="space-y-5 animate-gc-fade-up">
      {/* Verdict banner */}
      {result.verdict === 'complete' && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#34A853]/40 bg-[#E6F4EA] p-4 sm:p-5 animate-gc-slide-open">
          <CheckCircle2 className="w-6 h-6 text-[#137333] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-[18px] font-semibold text-[#137333]">
              No gap found
            </h3>
            <p className="mt-1 text-[14.5px] text-[#1E4620]">
              Both Gap Finder and the independent Verifier checked this procedure
              and confirmed all essential steps are present.
            </p>
          </div>
        </div>
      )}

      {result.verdict === 'disagree' && result.gapFinder && result.verifier && (
        <div className="rounded-2xl border border-[#FBBC04]/70 bg-[#FEF7E0] p-4 sm:p-5 space-y-4 animate-gc-slide-open">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[#A05A00] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-[18px] font-semibold text-[#A05A00]">
                Agents disagree, please review
              </h3>
              <p className="mt-1 text-[14px] text-[#5F4100]">
                A gap is only confirmed when both independent agents agree on the
                exact location. Compare both opinions below.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl bg-white border border-[#FBBC04]/40 p-4">
              <div className="text-xs font-semibold text-[#A05A00] mb-1">
                Gap Finder (holistic read)
              </div>
              <div className="text-[15px] font-semibold text-[#202124]">
                {result.gapFinder.status === 'complete'
                  ? 'Marked complete'
                  : `Gap after Step ${result.gapFinder.afterStep ?? '?'}${
                      result.gapFinder.missingTitle
                        ? `: ${result.gapFinder.missingTitle}`
                        : ''
                    }`}
              </div>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#3C4043]">
                {result.gapFinder.reasoning}
              </p>
            </div>

            <div className="rounded-xl bg-white border border-[#FBBC04]/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                <div className="text-xs font-semibold text-[#A05A00]">
                  Verifier (pairwise check)
                </div>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FEF7E0] border border-[#F9AB00]/45 text-[11px] font-semibold text-[#7A4B00]">
                  more reliable on our benchmark
                </span>
              </div>
              <div className="text-[15px] font-semibold text-[#202124]">
                {result.verifier.status === 'complete'
                  ? 'Marked complete'
                  : `Gap after Step ${result.verifier.afterStep ?? '?'}${
                      result.verifier.missingTitle
                        ? `: ${result.verifier.missingTitle}`
                        : ''
                    }`}
              </div>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#3C4043]">
                {result.verifier.reasoning}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Steps list with progressive sliding missing-step card */}
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-[19px] font-semibold text-[#202124]">
            {result.title}
          </h3>
          {result.verdict === 'pending' ? (
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#1A73E8] tabular-nums">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {result.steps.length} steps · checking for gaps…
            </span>
          ) : (
            <span className="text-[13px] text-[#5F6368] tabular-nums">
              {result.steps.length} steps checked
            </span>
          )}
        </div>

        <ol className="space-y-2.5">
          {result.verdict === 'gap' && result.gapAfterStep === 0 && (
            <li>
              <MissingStepCard result={result} />
            </li>
          )}

          {result.steps.map((step) => {
            const pendingWarn = provisionalByStep.get(step.number);
            return (
              <li key={step.number} className="animate-gc-fade-up">
                {pendingWarn && (
                  <div
                    role="alert"
                    className="animate-gc-slide-open mb-2.5 rounded-2xl border border-[#F9AB00]/65 bg-[#FEF7E0] p-4 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-5 h-5 text-[#B06000] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[13.5px] font-semibold text-[#B06000]">
                        Possible gap before Step {step.number}
                      </div>
                      <div className="text-[14.5px] font-medium text-[#202124] mt-0.5">
                        {pendingWarn.what || pendingWarn.spokenAlert}
                      </div>
                      <div className="text-[12px] text-[#7A4B00] mt-1">
                        Checking with full agent team…
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-3.5 rounded-xl border border-[#E8EAED] bg-[#F8F9FA]/60 px-4 py-3.5">
                  <span className="flex items-center justify-center w-7 h-7 rounded-full bg-[#E8F0FE] text-[#1A73E8] text-[13px] font-semibold font-mono tabular-nums shrink-0 mt-0.5">
                    {step.number}
                  </span>
                  <p className="text-[15.5px] leading-relaxed text-[#202124]">
                    {step.text}
                  </p>
                </div>

                {result.verdict === 'gap' &&
                  result.gapAfterStep === step.number && (
                    <MissingStepCard result={result} />
                  )}
              </li>
            );
          })}
        </ol>

        {/* Verifier pairwise audit breakdown */}
        {result.verifier?.pairChecks && result.verifier.pairChecks.length > 0 && (
          <div className="mt-5 pt-4 border-t border-[#E8EAED]">
            <button
              type="button"
              onClick={() => setShowPairChecks((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#1A73E8] hover:text-[#1557B0] transition-colors cursor-pointer"
            >
              {showPairChecks ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
              {showPairChecks
                ? 'Hide Verifier pairwise checks'
                : `Show Verifier pairwise checks (${result.verifier.pairChecks.length} transitions)`}
            </button>

            {showPairChecks && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 animate-gc-fade-up">
                {result.verifier.pairChecks.map((check, idx) => {
                  const failed = check.verdict === 'missing_step';
                  return (
                    <div
                      key={`${check.fromStep}-${check.toStep}-${idx}`}
                      className={`rounded-xl border p-3 text-[13px] ${
                        failed
                          ? 'border-[#EA4335]/40 bg-[#FCE8E6]/45'
                          : 'border-[#E8EAED] bg-[#F8F9FA]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono font-semibold text-[#202124] tabular-nums">
                          Step {check.fromStep} → {check.toStep}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            failed ? 'text-[#C5221F]' : 'text-[#137333]'
                          }`}
                        >
                          {failed ? 'Gap flagged' : 'OK'}
                        </span>
                      </div>
                      <p className="text-[#3C4043] leading-snug">{check.note}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
