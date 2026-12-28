import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { CoverageItem, ModeBResult } from '../types';

interface ModeBResultProps {
  result: ModeBResult;
}

function ReadinessRing({
  answered,
  total,
}: {
  answered: number;
  total: number;
}) {
  const safeTotal = Math.max(total, 1);
  const ratio = Math.min(1, Math.max(0, answered / safeTotal));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);

  const strokeColor =
    ratio >= 0.75 ? '#34A853' : ratio >= 0.4 ? '#FBBC04' : '#EA4335';

  return (
    <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 124 124" className="w-full h-full -rotate-90">
        <circle
          cx="62"
          cy="62"
          r={radius}
          fill="none"
          stroke="#E8EAED"
          strokeWidth="10"
        />
        <circle
          cx="62"
          cy="62"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[26px] font-bold font-display text-[#202124] leading-none tabular-nums">
          {answered}
        </span>
        <span className="text-[12px] font-medium text-[#5F6368] mt-1 tabular-nums">
          of {total}
        </span>
      </div>
    </div>
  );
}

function StatusChip({ status }: { status: CoverageItem['status'] }) {
  if (status === 'Answered') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E6F4EA] text-[#137333] text-xs font-semibold whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Answered
      </span>
    );
  }
  if (status === 'Partly') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEF7E0] text-[#A05A00] text-xs font-semibold whitespace-nowrap">
        <HelpCircle className="w-3.5 h-3.5" />
        Partly
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FCE8E6] text-[#C5221F] text-xs font-semibold whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5" />
      Missing
    </span>
  );
}

function HighlightPlaceholders({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\])/g);
  return (
    <>
      {parts.map((part, idx) =>
        part.startsWith('[') && part.endsWith(']') ? (
          <mark
            key={idx}
            className="bg-[#FEF7E0] text-[#A05A00] font-medium px-1 rounded"
          >
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        ),
      )}
    </>
  );
}

export function ModeBResultView({ result }: ModeBResultProps) {
  const [copiedFaq, setCopiedFaq] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const faqString = result.faqJsonLd
    ? JSON.stringify(result.faqJsonLd, null, 2)
    : '';

  const handleCopyFaq = async () => {
    if (!faqString) return;
    const scriptBlock = `<script type="application/ld+json">\n${faqString}\n</script>`;
    await navigator.clipboard.writeText(scriptBlock);
    setCopiedFaq(true);
    setTimeout(() => setCopiedFaq(false), 2000);
  };

  const handleCopyParagraph = async (paragraph: string, idx: number) => {
    await navigator.clipboard.writeText(paragraph);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  };

  return (
    <div className="space-y-6 animate-gc-fade-up">
      {/* AI answer readiness summary card */}
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6">
        <ReadinessRing
          answered={result.answeredCount}
          total={result.totalQuestions}
        />
        <div className="flex-1 text-center sm:text-left">
          <h3 className="text-[20px] font-semibold text-[#202124]">
            AI answer readiness: {result.answeredCount} of{' '}
            {result.totalQuestions}
          </h3>
          <p className="mt-1 text-[14.5px] text-[#5F6368] max-w-2xl">
            Persona: <span className="text-[#202124] font-medium">{result.persona}</span>
            <span className="mx-2 text-[#DADCE0]">·</span>
            Intent: <span className="text-[#202124] font-medium">{result.intent}</span>
          </p>
          <div className="mt-3.5 flex flex-wrap items-center justify-center sm:justify-start gap-4 text-[13.5px] font-medium tabular-nums">
            <span className="text-[#137333]">
              {result.answeredCount} answered
            </span>
            <span className="text-[#A05A00]">
              {result.partlyCount} partly answered
            </span>
            <span className="text-[#C5221F]">
              {result.missingCount} missing
            </span>
          </div>
        </div>
      </div>

      {/* Question coverage table */}
      <div className="rounded-2xl border border-[#DADCE0] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8EAED]">
          <h3 className="text-[17px] font-semibold text-[#202124]">
            Buyer question coverage
          </h3>
          <p className="text-[13px] text-[#5F6368]">
            Every verdict cites a verbatim quote from your submitted page or
            flags what is missing.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F9FA] text-[12px] font-semibold text-[#5F6368] border-b border-[#E8EAED]">
                <th className="py-3 px-4 w-10">#</th>
                <th className="py-3 px-4 min-w-[240px]">Buyer question</th>
                <th className="py-3 px-4 w-32">Status</th>
                <th className="py-3 px-4 min-w-[260px]">Evidence on page</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F4] text-[14px]">
              {result.items.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-[#F8F9FA]/70 transition-colors align-top"
                >
                  <td className="py-3.5 px-4 font-mono text-[13px] text-[#5F6368] tabular-nums">
                    {item.id}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="text-[12px] font-medium text-[#5F6368] mb-0.5">
                      {item.topic}
                    </div>
                    <div className="text-[#202124] font-medium leading-snug">
                      {item.question}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <StatusChip status={item.status} />
                  </td>
                  <td className="py-3.5 px-4 text-[13.5px] leading-relaxed">
                    {item.evidence ? (
                      <blockquote className="text-[#3C4043] italic">
                        &ldquo;{item.evidence}&rdquo;
                      </blockquote>
                    ) : (
                      <span className="text-[#C5221F]">
                        {item.gapNote || 'Not mentioned on the submitted page.'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suggested additions */}
      {result.additions.length > 0 && (
        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5 sm:p-6">
          <div className="mb-4">
            <h3 className="text-[17px] font-semibold text-[#202124]">
              Suggested page additions
            </h3>
            <p className="text-[13.5px] text-[#5F6368]">
              Replace highlighted <span className="text-[#A05A00] font-medium">[square bracket]</span> placeholders with verified facts before publishing. No product facts were invented.
            </p>
          </div>

          <div className="space-y-3">
            {result.additions.map((add, idx) => (
              <div
                key={`${add.id}-${idx}`}
                className="rounded-xl border border-[#E8EAED] bg-[#F8F9FA]/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip status={add.status} />
                    <span className="text-[14.5px] font-semibold text-[#202124]">
                      {add.question}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyParagraph(add.paragraph, idx)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DADCE0] bg-white text-[12px] font-medium text-[#3C4043] hover:border-[#1A73E8] hover:text-[#1A73E8] transition-colors cursor-pointer shrink-0"
                  >
                    {copiedIdx === idx ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#137333]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[14.5px] leading-relaxed text-[#202124]">
                  <HighlightPlaceholders text={add.paragraph} />
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FAQPage JSON-LD block */}
      {faqString && (
        <div className="rounded-2xl border border-[#DADCE0] bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E8EAED] flex items-center justify-between gap-3 bg-[#F8F9FA]">
            <div>
              <h3 className="text-[15.5px] font-semibold text-[#202124]">
                FAQ block (schema.org FAQPage JSON-LD)
              </h3>
              <p className="text-[12.5px] text-[#5F6368]">
                Ready to paste into your page &lt;head&gt; after filling in any
                [bracket] placeholders.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyFaq}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A73E8] text-white text-[13px] font-medium hover:bg-[#1557B0] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedFaq ? (
                <>
                  <Check className="w-4 h-4" />
                  Copied FAQ
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy FAQ
                </>
              )}
            </button>
          </div>
          <pre className="p-4 sm:p-5 text-[12.5px] leading-relaxed font-mono text-[#202124] bg-[#F8F9FA]/40 overflow-x-auto max-h-[380px]">
            {faqString}
          </pre>
        </div>
      )}
    </div>
  );
}
