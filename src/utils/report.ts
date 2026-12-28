import type { CompletedRun } from '../types';

export function buildReportMarkdown(run: CompletedRun): string {
  const lines: string[] = [];
  const durationSec = (run.totalDurationMs / 1000).toFixed(1);

  lines.push(`# GapCheck Agents Report`);
  lines.push(
    `Mode: ${run.mode === 'A' ? 'Procedure Gaps' : 'AI Search Gaps (GEO & AEO)'}`,
  );
  lines.push(
    `Agents run: ${run.totalAgentsRun} · Total time: ${durationSec}s · Models: ${run.modelsUsed.join(', ')}`,
  );
  lines.push('');

  if (run.mode === 'A' && run.modeAResult) {
    const res = run.modeAResult;
    lines.push(`## Procedure: ${res.title}`);
    if (res.verdict === 'gap') {
      lines.push(`Verdict: Confirmed missing step (both agents agreed)`);
      const after = res.gapAfterStep ?? 0;
      lines.push(
        after === 0
          ? `Location: Before Step 1`
          : after >= res.steps.length
            ? `Location: After Step ${res.steps.length}`
            : `Location: Between Step ${after} and Step ${after + 1}`,
      );
    } else if (res.verdict === 'disagree') {
      lines.push(`Verdict: Agents disagree — please review`);
    } else {
      lines.push(`Verdict: No gap found (both agents confirmed complete)`);
    }
    lines.push('');

    lines.push(`### Steps`);
    for (const step of res.steps) {
      lines.push(`${step.number}. ${step.text}`);
      if (res.verdict === 'gap' && res.gapAfterStep === step.number && res.fixer) {
        lines.push(`   > **[MISSING STEP]** ${res.fixer.suggestedStep}`);
        if (res.safetyChecker) {
          lines.push(
            `   > **Safety (${res.safetyChecker.isSafetyCritical ? 'Critical' : res.safetyChecker.severity}):** ${res.safetyChecker.why}`,
          );
        }
      }
    }

    if (res.verdict === 'disagree') {
      lines.push('');
      lines.push(`### Agent Opinions`);
      lines.push(
        `- **Gap Finder:** ${res.gapFinder.status === 'gap' ? `Gap after step ${res.gapFinder.afterStep} — ${res.gapFinder.missingTitle || ''}` : 'Complete'} (${res.gapFinder.reasoning})`,
      );
      lines.push(
        `- **Verifier:** ${res.verifier.status === 'gap' ? `Gap after step ${res.verifier.afterStep} — ${res.verifier.missingTitle || ''}` : 'Complete'} (${res.verifier.reasoning})`,
      );
    }
  }

  if (run.mode === 'B' && run.modeBResult) {
    const res = run.modeBResult;
    lines.push(
      `## AI Answer Readiness: ${res.answeredCount} of ${res.totalQuestions} answered`,
    );
    lines.push(`Persona: ${res.persona} · Intent: ${res.intent}`);
    lines.push('');
    lines.push(`### Question Coverage`);
    for (const item of res.items) {
      lines.push(
        `- [${item.status}] **${item.topic}:** ${item.question}${item.evidence ? ` — Evidence: "${item.evidence}"` : item.gapNote ? ` — ${item.gapNote}` : ''}`,
      );
    }

    if (res.additions.length > 0) {
      lines.push('');
      lines.push(`### Suggested Page Additions`);
      for (const add of res.additions) {
        lines.push(`**${add.question}** (${add.status})`);
        lines.push(add.paragraph);
        lines.push('');
      }
    }

    if (res.faqJsonLd) {
      lines.push(`### schema.org FAQPage JSON-LD`);
      lines.push('```json');
      lines.push(JSON.stringify(res.faqJsonLd, null, 2));
      lines.push('```');
    }
  }

  return lines.join('\n');
}
