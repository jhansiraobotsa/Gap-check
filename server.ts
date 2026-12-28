import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { FALLBACK_MODEL, MODEL_IDS, MODEL_LABELS } from './server/config/models.ts';
import { isSafetyBlockError, SAFETY_BLOCKED_MESSAGE } from './server/gemini.ts';
import { attachLiveWebSocketServer } from './server/live.ts';
import { runGapCheckPipeline, type Mode } from './server/pipeline.ts';
import { listSkills, loadAllSkills } from './server/skills.ts';
import {
  quickGapCheck,
  synthesizeWarningSpeech,
  transcribeProcedureAudio,
} from './server/voice.ts';

// Load all skills/<agent-name>/SKILL.md files at server startup.
const loadedSkills = loadAllSkills();
console.log(`Loaded ${loadedSkills.length} agent skill files from skills/*/SKILL.md`);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '12mb' }));

// List all loaded skill files and their model assignments.
app.get('/api/skills', (_req, res) => {
  res.json({
    skills: listSkills(),
    models: {
      neon: MODEL_LABELS[MODEL_IDS.NEON],
      helium: MODEL_LABELS[MODEL_IDS.HELIUM],
      fallback: FALLBACK_MODEL.displayModel,
      timeoutSeconds: FALLBACK_MODEL.timeoutMs / 1000,
    },
  });
});

// Transcribe spoken procedure audio into numbered steps.
app.post('/api/voice/transcribe', async (req, res) => {
  const { audioBase64, mimeType } = req.body ?? {};
  if (typeof audioBase64 !== 'string' || audioBase64.length < 32) {
    res.status(400).json({ error: 'Audio recording is empty or invalid.' });
    return;
  }

  try {
    const result = await transcribeProcedureAudio({
      audioBase64,
      mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
    });
    res.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to transcribe audio.';
    res.status(500).json({ error: message });
  }
});

// Synthesize a single-sentence spoken warning (WAV) for a confirmed gap.
app.post('/api/voice/speak', async (req, res) => {
  const { text } = req.body ?? {};
  if (typeof text !== 'string' || text.trim().length < 5) {
    res.status(400).json({ error: 'Warning text is required.' });
    return;
  }

  try {
    const result = await synthesizeWarningSpeech(text.trim().slice(0, 600));
    res.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to generate warning audio.';
    res.status(500).json({ error: message });
  }
});

// Fast live gap check before the latest step using gemini-4-neon (low thinking).
app.post('/api/quick-gap-check', async (req, res) => {
  const { steps } = req.body ?? {};
  if (!Array.isArray(steps) || steps.length < 2) {
    res.json({ missing: false, what: '', spokenAlert: '' });
    return;
  }

  const cleanSteps = steps
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.trim())
    .slice(-12);

  try {
    const result = await quickGapCheck(cleanSteps);
    res.json(result);
  } catch (err) {
    if (isSafetyBlockError(err)) {
      res.json({ missing: false, what: '', spokenAlert: '', blocked: true });
      return;
    }
    const message =
      err instanceof Error ? err.message : 'Quick gap check failed.';
    res.status(500).json({ error: message });
  }
});

// Run a live GapCheck multi-agent check via Server-Sent Events (SSE).
app.post('/api/check', async (req, res) => {
  const { text, requestedMode, forceMode, persona, intent } = req.body ?? {};

  if (typeof text !== 'string' || text.trim().length < 15) {
    res.status(400).json({
      error: 'Please paste a procedure or product page (at least 15 characters).',
    });
    return;
  }

  const mode: Mode = requestedMode === 'B' ? 'B' : 'A';
  const forced: Mode | undefined =
    forceMode === 'A' || forceMode === 'B' ? forceMode : undefined;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const emit = (payload: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    await runGapCheckPipeline({
      text: text.trim(),
      requestedMode: mode,
      forceMode: forced,
      persona: typeof persona === 'string' ? persona : '',
      intent: typeof intent === 'string' ? intent : '',
      emit,
    });
  } catch (err) {
    if (isSafetyBlockError(err)) {
      emit({
        type: 'run-error',
        code: 'safety_blocked',
        message: SAFETY_BLOCKED_MESSAGE,
      });
    } else {
      const message =
        err instanceof Error ? err.message : 'Unexpected server error.';
      emit({ type: 'run-error', message });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  attachLiveWebSocketServer(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`GapCheck Agents listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
