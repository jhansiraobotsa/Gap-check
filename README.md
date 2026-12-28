# GapCheck Agents

Find what is missing, before it costs you.

**Live demo:** [https://gapcheck-agents.ai.studio/](https://gapcheck-agents.ai.studio/)

**Live on Cloud Run:** [https://gapcheck-agents-397175824882.asia-south1.run.app](https://gapcheck-agents-397175824882.asia-south1.run.app)

**Demo video (2 min 35 s):** [media/GapCheck-demo.mp4](https://github.com/jhansiraobotsa/Gap-check/raw/main/media/GapCheck-demo.mp4)

## The Problem and the Two Modes

Missing information is expensive in two very different ways:

1. **Mode A — Procedure Gaps**: Standard operating procedures, lab protocols, and repair guides sometimes omit a required step. A single model call flags too many complete documents as broken, so GapCheck runs two independent agents (**Gap Finder** reading holistically and **Verifier** checking neighbouring pairs) and raises a confirmed red alarm only when both agree on the exact location. Procedures can also be dictated via microphone (`gemini-3.5-transcribe`) or streamed live (`gemini-4-live`) with an amber on-the-fly "possible gap" warning from `gemini-4-neon` while speaking or typing.
2. **Mode B — AI Search Gaps (GEO & AEO)**: Product pages written for marketing often skip specific facts buyers ask AI assistants for. Mode B generates 8 fixed-order buyer questions (laptop topics by default, or 8 standard topics for another product type), grades each as **Answered**, **Partly**, or **Missing** with verbatim quotes, and drafts answer-ready copy plus `schema.org` `FAQPage` JSON-LD using `[square bracket]` placeholders instead of inventing product facts.

## Agent Flow

```mermaid
flowchart TD
    Input[Document / Voice / Live Audio] --> Orch[Orchestrator<br/>gemini-4-neon · low]
    Input -. parallel when Mode A .-> Split[Splitter<br/>gemini-helium · minimal]
    Orch -->|Mode A: Procedure| Split
    Split --> GF[Gap Finder<br/>gemini-4-neon · medium]
    Split --> Ver[Verifier<br/>gemini-4-neon · low]
    GF --> Agree{Both agree on exact gap?}
    Ver --> Agree
    Agree -->|Yes: gap| SC[Safety Checker<br/>gemini-helium · minimal]
    Agree -->|Yes: gap| Fix[Fixer<br/>gemini-helium · minimal]
    Agree -->|Both complete| OK[No gap found]
    Agree -->|Disagree| Rev[Agents disagree — review]
    SC --> ReportA[Procedure Gap Report]
    Fix --> ReportA

    Orch -->|Mode B: Product page| Per[Persona Agent<br/>gemini-helium · low]
    Per --> Cov[Coverage Agent<br/>gemini-4-neon · medium]
    Cov --> AW[Answer Writer<br/>gemini-helium · low]
    AW --> ReportB[AI Search Readiness Report + FAQ JSON-LD]
```

## Agents, Models, and Skill Files

All agent assignments and model IDs live in `server/config/models.ts`. Every agent loads its system prompt from its corresponding `SKILL.md` file at server startup.

| Agent | Mode | Model ID | Thinking Level | Skill File |
| --- | --- | --- | --- | --- |
| Orchestrator | Shared | `gemini-4-neon` | `low` | `skills/orchestrator/SKILL.md` |
| Splitter | A | `gemini-helium` | `minimal` | `skills/splitter/SKILL.md` |
| Gap Finder | A | `gemini-4-neon` | `medium` | `skills/gap-finder/SKILL.md` |
| Verifier | A | `gemini-4-neon` | `low` | `skills/verifier/SKILL.md` |
| Safety Checker | A | `gemini-helium` | `minimal` | `skills/safety-checker/SKILL.md` |
| Fixer | A | `gemini-helium` | `minimal` | `skills/fixer/SKILL.md` |
| Persona Agent | B | `gemini-helium` | `low` | `skills/persona/SKILL.md` |
| Coverage Agent | B | `gemini-4-neon` | `medium` | `skills/coverage/SKILL.md` |
| Answer Writer | B | `gemini-helium` | `low` | `skills/answer-writer/SKILL.md` |

Fallback model on primary failure or 30s timeout: `gemini-4-hydrogen` (`thinking_level: "low"`), retried once in `server/gemini.ts`.

Additional voice, live, and quick-check models configured in `server/config/models.ts`:
- Quick on-the-fly gap check: `gemini-4-neon` (`thinking_level: "low"`)
- Voice transcription: `gemini-3.5-transcribe` (`en-IN`, `en-US`)
- Warning text-to-speech: `gemini-3.8-flash-lite-tts` (voice `Kore`)
- Live audio streaming: `gemini-4-live` (`thinking_level: "minimal"`, `en-IN` / `en-US`)

## Where Gemini Is Called

**No result is hard-coded.** Every classification, extracted step, gap verdict, safety note, suggested step, buyer question, coverage grade, answer draft, transcript, audio clip, and live check comes from live `@google/genai` API calls on the server:

- `server/gemini.ts` — `getClient()`, `invokeWithTimeout()`, and `runAgent()`: calls `ai.interactions.create(...)` for all 9 agents (with a single fallback retry to `gemini-4-hydrogen` after 30s or error).
- `server/voice.ts` — `transcribeProcedureAudio()`: calls `ai.interactions.create(...)` with `gemini-3.5-transcribe` and formats numbered steps with `gemini-helium` (`minimal`).
- `server/voice.ts` — `synthesizeWarningSpeech()`: calls `ai.interactions.create(...)` with `gemini-3.8-flash-lite-tts` to return WAV warning audio.
- `server/voice.ts` — `quickGapCheck()`: calls `ai.interactions.create(...)` with `gemini-4-neon` (`low`) for on-the-fly amber "possible gap" checks during live dictation and typing.
- `server/live.ts` — `attachLiveWebSocketServer()`: opens a real-time WebSocket session via `liveAi.live.connect(...)` using `gemini-4-live` (`v1beta`).

## MissingStep Scoreboard

| Model | Exact place | False alarms |
| --- | --- | --- |
| Claude Fable 5.2 | 75% | 17% |
| Gemini 4 Helium | 73% | 63% |
| **Gemini 4 Neon** | **71%** | **28%** |
| Claude Opus 5.5 | 67% | 25% |
| **GapCheck agent team (two agents must agree)** | **57%** | **16%** |
| Claude Sonnet 5.5 | 55% | 15% |
| **Lopa-4B (own model, local)** | **45%** | **24%** |
| Claude Haiku 5.5 | 36% | 36% |
| Qwen3-4B, untrained | 12% | 95% |

> MissingStep benchmark: 200 real procedures, 134 with one step removed and 66 complete. One run per model, a single call each. The agent team was scored through the deployed app on 189 of the 200 procedures (Gemini's input filter blocked 11 lab protocols). Agreement cuts false alarms from 28% for a single Gemini 4 Neon call to 16%, at the cost of exact-place accuracy (57% against 71%): 25 real gaps ended as 'agents disagree'. A single Gemini 4 Neon call flags 28% of complete documents, which is why two agents must agree.

## Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your Gemini API key:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` in `.env` (never commit `.env`).
3. Start the dev server (Express + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

## Deployment

Build the frontend and bundle the server with:

```bash
npm run build
```

This runs `vite build` (emitting static assets to `dist/`) and `esbuild` (bundling `server.ts` to `dist/server.js`). Start the production server with:

```bash
NODE_ENV=production npm start
```

The app runs on Cloud Run via Google AI Studio Build, serving both the built SPA, SSE/REST endpoints, and the `/api/live` WebSocket on port `3000` (or `process.env.PORT`).

## Limits

- Checks for **one gap per document** in Mode A (it does not exhaustively list multiple simultaneous omissions).
- Designed for **English** input (live and voice transcription are locked to `en-IN` with `en-US` fallback).
- Works best on **numbered procedures** (or clear step-by-step instructions).
- Lab protocols on sensitive biology topics can be blocked by the model's input filter.
- **Benchmark labels have not yet been checked by people**.

## Next steps

Keep disagreements as amber warnings and trust the pairwise Verifier's place; support more than one gap per document; have people check the benchmark labels.
