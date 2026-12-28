import { Check, Copy, Table2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

const STORAGE_KEY = 'gapcheck_scoreboard_raw_v1';

interface BenchmarkRow {
  model: string;
  exactPlace: string;
  falseAlarms: string;
  highlight?: 'neon' | 'lopa' | 'team';
}

const BENCHMARK_ROWS: BenchmarkRow[] = [
  { model: 'Claude Fable 5.2', exactPlace: '75%', falseAlarms: '17%' },
  { model: 'Gemini 4 Helium', exactPlace: '73%', falseAlarms: '63%' },
  {
    model: 'Gemini 4 Neon',
    exactPlace: '71%',
    falseAlarms: '28%',
    highlight: 'neon',
  },
  { model: 'Claude Opus 5.5', exactPlace: '67%', falseAlarms: '25%' },
  {
    model: 'GapCheck agent team (two agents must agree)',
    exactPlace: '57%',
    falseAlarms: '16%',
    highlight: 'team',
  },
  { model: 'Claude Sonnet 5.5', exactPlace: '55%', falseAlarms: '15%' },
  {
    model: 'Lopa-4B (own model, local)',
    exactPlace: '45%',
    falseAlarms: '24%',
    highlight: 'lopa',
  },
  { model: 'Claude Haiku 5.5', exactPlace: '36%', falseAlarms: '36%' },
  { model: 'Qwen3-4B, untrained', exactPlace: '12%', falseAlarms: '95%' },
];

const BENCHMARK_NOTE =
  "MissingStep benchmark: 200 real procedures, 134 with one step removed and 66 complete. One run per model, a single call each. The agent team was scored through the deployed app on 189 of the 200 procedures (Gemini's input filter blocked 11 lab protocols). Agreement cuts false alarms from 28% for a single Gemini 4 Neon call to 16%, at the cost of exact-place accuracy (57% against 71%): 25 real gaps ended as 'agents disagree'. A single Gemini 4 Neon call flags 28% of complete documents, which is why two agents must agree.";

interface ParsedTable {
  headers: string[];
  rows: string[][];
}

function parseTable(raw: string): ParsedTable | null {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return null;

  const isMarkdown = lines.every((l) => l.includes('|'));
  if (isMarkdown) {
    const cleaned = lines
      .filter((l) => !/^\|?\s*[-:| ]+\s*\|?$/.test(l))
      .map((l) =>
        l
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim()),
      );
    if (cleaned.length === 0) return null;
    const headers = cleaned[0];
    const rows = cleaned.slice(1).map((r) => {
      const padded = [...r];
      while (padded.length < headers.length) padded.push('');
      return padded.slice(0, headers.length);
    });
    return { headers, rows };
  }

  if (lines[0].includes('\t')) {
    const split = lines.map((l) => l.split('\t').map((c) => c.trim()));
    const headers = split[0];
    const rows = split.slice(1).map((r) => {
      const padded = [...r];
      while (padded.length < headers.length) padded.push('');
      return padded.slice(0, headers.length);
    });
    return { headers, rows };
  }

  if (lines[0].includes(',')) {
    const parseCsvLine = (line: string): string[] => {
      const out: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          out.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      out.push(current.trim());
      return out;
    };
    const split = lines.map(parseCsvLine);
    const headers = split[0];
    const rows = split.slice(1).map((r) => {
      const padded = [...r];
      while (padded.length < headers.length) padded.push('');
      return padded.slice(0, headers.length);
    });
    return { headers, rows };
  }

  return null;
}

function toMarkdown(table: ParsedTable): string {
  const headerLine = `| ${table.headers.join(' | ')} |`;
  const sepLine = `| ${table.headers.map(() => '---').join(' | ')} |`;
  const rowLines = table.rows.map((r) => `| ${r.join(' | ')} |`);
  return [headerLine, sepLine, ...rowLines].join('\n');
}

export function ScoreboardTab() {
  const [raw, setRaw] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      // ignore quota errors
    }
  }, [raw]);

  const parsed = parseTable(raw);

  const handleCopyMarkdown = async () => {
    if (!parsed) return;
    await navigator.clipboard.writeText(toMarkdown(parsed));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6 animate-gc-fade-up">
      {/* MissingStep benchmark scoreboard */}
      <div className="rounded-2xl border border-[#DADCE0] bg-white overflow-hidden">
        <div className="px-5 py-4 sm:px-6 border-b border-[#E8EAED]">
          <h2 className="text-[20px] font-semibold text-[#202124]">
            MissingStep Scoreboard
          </h2>
          <p className="mt-1 text-[14px] text-[#5F6368]">
            Single-call benchmark comparison across models (200 real procedures).
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E8EAED]">
                <th className="py-3.5 px-5 text-[13px] font-semibold text-[#202124] whitespace-nowrap">
                  Model
                </th>
                <th className="py-3.5 px-5 text-[13px] font-semibold text-[#202124] whitespace-nowrap text-right">
                  Exact place
                </th>
                <th className="py-3.5 px-5 text-[13px] font-semibold text-[#202124] whitespace-nowrap text-right">
                  False alarms
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F4] text-[14.5px]">
              {BENCHMARK_ROWS.map((row) => {
                const isNeon = row.highlight === 'neon';
                const isLopa = row.highlight === 'lopa';
                const isTeam = row.highlight === 'team';
                const rowClass = isTeam
                  ? 'bg-[#E6F4EA]/80 hover:bg-[#E6F4EA]'
                  : isNeon
                    ? 'bg-[#E8F0FE]/75 hover:bg-[#E8F0FE]'
                    : isLopa
                      ? 'bg-[#FEF7E0]/85 hover:bg-[#FEF7E0]'
                      : 'hover:bg-[#F8F9FA]/75';

                return (
                  <tr key={row.model} className={`transition-colors ${rowClass}`}>
                    <td
                      className={`py-3.5 px-5 ${
                        isTeam
                          ? 'font-semibold text-[#137333] border-l-4 border-[#34A853]'
                          : isNeon
                            ? 'font-semibold text-[#174EA6] border-l-4 border-[#1A73E8]'
                            : isLopa
                              ? 'font-semibold text-[#7A4B00] border-l-4 border-[#F9AB00]'
                              : 'font-medium text-[#202124] border-l-4 border-transparent'
                      }`}
                    >
                      {row.model}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums font-medium text-[#202124]">
                      {row.exactPlace}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-[#3C4043]">
                      {row.falseAlarms}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-4 sm:px-6 border-t border-[#E8EAED] bg-[#F8F9FA]/70">
          <p className="text-[13.5px] leading-relaxed text-[#3C4043]">
            {BENCHMARK_NOTE}
          </p>
        </div>
      </div>

      {/* Optional custom table viewer */}
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-[17px] font-semibold text-[#202124]">
              Paste your own results table
            </h3>
            <p className="text-[13.5px] text-[#5F6368]">
              Paste a Markdown, CSV, or spreadsheet (tab-separated) table below
              to display it cleanly. Saved locally in this browser.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {parsed && (
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DADCE0] bg-white text-[13px] font-medium text-[#3C4043] hover:border-[#1A73E8] hover:text-[#1A73E8] transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-[#137333]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Markdown
                  </>
                )}
              </button>
            )}
            {raw && (
              <button
                type="button"
                onClick={() => setRaw('')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DADCE0] bg-white text-[13px] font-medium text-[#5F6368] hover:border-[#EA4335] hover:text-[#C5221F] transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Clear
              </button>
            )}
          </div>
        </div>

        <label htmlFor="scoreboard-paste" className="sr-only">
          Paste scoreboard table
        </label>
        <textarea
          id="scoreboard-paste"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="Paste your Markdown (| col | col |), CSV, or Google Sheets / Excel rows here…"
          rows={4}
          className="w-full rounded-xl border border-[#DADCE0] bg-[#F8F9FA] px-4 py-3 text-[13.5px] font-mono text-[#202124] placeholder:text-[#80868B] focus:bg-white focus:border-[#1A73E8] focus:ring-2 focus:ring-[#1A73E8]/15 focus:outline-none transition-all resize-y"
        />

        {parsed ? (
          <div className="mt-4 rounded-xl border border-[#DADCE0] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F9FA] border-b border-[#E8EAED]">
                    {parsed.headers.map((header, idx) => (
                      <th
                        key={`${header}-${idx}`}
                        className="py-3 px-4 text-[13px] font-semibold text-[#202124] whitespace-nowrap"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F4] text-[14px]">
                  {parsed.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="hover:bg-[#F8F9FA]/75 transition-colors"
                    >
                      {row.map((cell, cIdx) => {
                        const lower = cell.toLowerCase();
                        const isPass =
                          lower === 'pass' ||
                          lower === 'yes' ||
                          lower === 'complete' ||
                          lower === 'answered';
                        const isFail =
                          lower === 'fail' ||
                          lower === 'no' ||
                          lower === 'missing';
                        const isPartial =
                          lower === 'partly' ||
                          lower === 'partial' ||
                          lower === 'review';

                        return (
                          <td
                            key={cIdx}
                            className={`py-2.5 px-4 tabular-nums ${
                              cIdx === 0
                                ? 'font-medium text-[#202124]'
                                : 'text-[#3C4043]'
                            }`}
                          >
                            {isPass ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-[#E6F4EA] text-[#137333] text-xs font-semibold">
                                {cell}
                              </span>
                            ) : isFail ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-[#FCE8E6] text-[#C5221F] text-xs font-semibold">
                                {cell}
                              </span>
                            ) : isPartial ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-[#FEF7E0] text-[#A05A00] text-xs font-semibold">
                                {cell}
                              </span>
                            ) : (
                              cell
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-[#DADCE0] bg-[#F8F9FA]/60 px-6 py-8 text-center">
            <Table2 className="w-6 h-6 text-[#80868B] mx-auto mb-2" />
            <p className="text-[13.5px] text-[#5F6368]">
              Optional: paste any Markdown, CSV, or tab-separated table above to
              preview it here.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
