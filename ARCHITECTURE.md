# Architecture

## System Flow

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

## Components

**`server.ts`** — The Express and HTTP server entry point listening on port `3000` (or `process.env.PORT`). At startup it loads all 9 `SKILL.md` files into memory via `loadAllSkills()`, mounts Vite middleware in development (or serves `dist/` in production), attaches the `/api/live` WebSocket server, and exposes `GET /api/skills`, `POST /api/check` (SSE stream), `POST /api/voice/transcribe`, `POST /api/voice/speak`, and `POST /api/quick-gap-check`. It monitors `res.on('close')` rather than `req.on('close')` so SSE streams are not terminated prematurely after Express finishes reading the POST body.

**`server/config/models.ts`** — The single source of truth for every model ID, human-readable label, thinking level, voice language list, fallback configuration, and quick-check configuration. All 9 agent definitions (`AGENT_CONFIGS`) map directly to exact API model IDs (`gemini-4-neon`, `gemini-helium`, `gemini-4-hydrogen`), keeping display labels aligned with the real model IDs called on the backend. It also defines `VOICE_MODELS` (`gemini-3.5-transcribe`, `gemini-3.8-flash-lite-tts`, `gemini-4-live`, `['en-IN', 'en-US']`) and `QUICK_GAP_CHECK_MODEL` (`gemini-4-neon`, `low`).

**`server/skills.ts`** — Reads and parses all nine `skills/<agent-name>/SKILL.md` files from disk at startup. It strips YAML front matter (`name`, `description`), caches the markdown body as the agent's exact `system_instruction`, and exposes metadata to both the backend pipeline and the `/api/skills` endpoint so users can inspect every prompt directly in the Skills drawer.

**`server/gemini.ts`** — Provides the server-side `@google/genai` wrapper (`runAgent`, `invokeWithTimeout`, `getClient`). Each call sends the agent's `SKILL.md` body as `system_instruction`, enforces strict JSON schema responses via `ai.interactions.create(...)` with `store: false`, and applies a 30-second timeout race. If the primary model fails or times out, it retries once with `gemini-4-hydrogen` at `thinking_level: "low"` and records `fallbackUsed` plus the reason for display on the agent card.

**`server/pipeline.ts`** — Orchestrates both modes and streams structured `StreamEvent` updates over SSE. When Mode A is active or forced, it starts `splitter` in parallel with `orchestrator` and discards the parallel `splitter` result if `orchestrator` routes to Mode B (preventing discarded runs from inflating the agent count). In Mode A it runs `gap-finder` and `verifier` strictly in parallel, requires exact agreement on `afterStep` to raise a confirmed gap, and then runs `safety-checker` and `fixer` in parallel. In Mode B it runs `persona`, `coverage`, and (when any item is `Partly` or `Missing`) `answer-writer` sequentially.

**`server/voice.ts`** — Implements three server-side helper functions using dedicated `GoogleGenAI` clients (`v1beta` for audio transcription/TTS, default client for text): `transcribeProcedureAudio` transcribes spoken English audio via `gemini-3.5-transcribe` and formats numbered steps via `gemini-helium` (`minimal`); `synthesizeWarningSpeech` generates a single-sentence WAV safety warning via `gemini-3.8-flash-lite-tts`; and `quickGapCheck` calls `gemini-4-neon` (`low`) to flag whether a critical step appears missing immediately before the latest step during live dictation or typing.

**`server/live.ts`** — Attaches a `ws` WebSocket server at `/api/live` that proxies bidirectional audio between the browser and `gemini-4-live` (`v1beta`). It configures English input transcription (`['en-IN', 'en-US']`), sets the strict English-only dictation system instruction, filters out non-Latin script fragments server-side, forwards 24kHz PCM spoken alert audio triggered via `SAY_ALERT:` client content turns, and cleans up sessions cleanly when clients disconnect.

**`skills/*/SKILL.md`** — Nine declarative Markdown prompt specifications defining each agent's role, decision rules, and JSON output schema: `orchestrator`, `splitter`, `gap-finder`, `verifier`, `safety-checker`, `fixer`, `persona`, `coverage`, and `answer-writer`. Updating any skill file directly changes that agent's behavior without altering pipeline code.

**`src/App.tsx`** — The React SPA shell managing workspace tabs (`Procedure Gaps`, `AI Search Gaps`, `Scoreboard`), sample chips, dynamic Orchestrator mode switching with an Undo banner for pasted text, SSE stream parsing, 1-second debounced typing quick checks, and hand-off of amber `pendingQuickWarnings` from live dictation or typing into the full agent team run so provisional warnings stay amber until confirmed red or cleared.

**`src/components/AgentFlowBoard.tsx`** — Renders the live node graph of agents with SVG fork/merge connectors for Mode A's parallel independent check, displays real API model IDs (`gemini-4-neon`, `gemini-helium`, or `gemini-4-hydrogen` fallback badge), status indicators, timing per card, and a total elapsed time footer. Clicking any card opens `InspectorDrawer`.

**`src/components/ModeAResult.tsx`** — Streams Procedure Gaps results progressively: numbered steps render immediately when Splitter finishes, amber "Possible gap" cards remain visible while Gap Finder and Verifier are running, and the red confirmed missing-step card slides open once both agents agree (progressively adding safety category, suggested step, and the "Read warning aloud" TTS button). It also renders disagreement/complete banners and a toggleable Verifier pairwise check breakdown.

**`src/components/ModeBResult.tsx`** — Renders AI Search Gaps output: a readiness ring showing `Answered` out of 8, a buyer question coverage table with status chips (`Answered`, `Partly`, `Missing`) and verbatim evidence quotes, suggested additions highlighting `[square bracket]` placeholders with per-item copy, and a copyable `schema.org` `FAQPage` JSON-LD block.

**`src/hooks/useLiveProcedure.ts` and `src/components/LiveModeCard.tsx`** — Manage real-time dictation on the Procedure tab. `useLiveProcedure` opens the microphone with echo cancellation/noise suppression, applies RMS voice activity detection before streaming 16kHz PCM audio to `/api/live`, splits steps on `"next"`, `"step"`, punctuation, or a 2-second pause, filters out non-Latin or under-3-word noise segments, triggers `POST /api/quick-gap-check`, and plays spoken alerts returned from `gemini-4-live`. `LiveModeCard` renders the pulsing Live badge, live microphone level meter, numbered steps, draft step, and amber "Possible gap" cards.

**`src/components/ScoreboardTab.tsx`** — Displays the populated MissingStep single-call benchmark table (highlighting `Gemini 4 Neon` and `Lopa-4B (own model, local)`) with its methodology note, plus an optional local-storage-backed paste box for previewing custom Markdown, CSV, or tab-separated tables.

**`src/components/InspectorDrawer.tsx` and `src/components/SkillsDrawer.tsx`** — Slide-over panels for transparency. `InspectorDrawer` shows the selected agent's exact JSON input, output, model ID, fallback reason, duration, and loaded skill instructions; `SkillsDrawer` lists and displays every loaded `skills/*/SKILL.md` file fetched from `/api/skills`.
