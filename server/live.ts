import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
} from '@google/genai';
import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { VOICE_MODELS } from './config/models.ts';

let cachedLiveClient: GoogleGenAI | null = null;

function getLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedLiveClient) {
    // Live API (BidiGenerateContent) requires v1beta.
    cachedLiveClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveClient;
}

const LIVE_SYSTEM_INSTRUCTION = `The user speaks English and is dictating procedure steps. Transcribe exactly what is said. If you hear silence or noise, output nothing.

Additional rules:
- Stay completely silent while the user dictates procedure steps. Do not reply, greet, or acknowledge.
- ONLY speak aloud when you receive a text message starting with "SAY_ALERT:".
- When you receive "SAY_ALERT: <sentence>", speak ONLY that exact short sentence once, then stay silent again.`;

function hasNonLatinLetters(text: string): boolean {
  // Reject any letter outside Latin script (e.g. accidental non-English noise hallucinations).
  const letters = text.match(/\p{L}/gu);
  if (!letters) return false;
  return letters.some((ch) => !/\p{Script=Latin}/u.test(ch));
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveWebSocketServer(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/api/live' });

  wss.on('connection', async (clientWs) => {
    let closed = false;
    let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null =
      null;

    try {
      const liveAi = getLiveClient();
      session = await liveAi.live.connect({
        model: VOICE_MODELS.live,
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: VOICE_MODELS.ttsVoice },
            },
          },
          inputAudioTranscription: {
            languageCodes: [...VOICE_MODELS.transcriptionLanguages],
          },
          outputAudioTranscription: {},
          systemInstruction: LIVE_SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;
            if (!content) return;

            // Live user speech transcript — drop non-Latin noise hallucinations immediately.
            const rawTranscript = content.inputTranscription?.text;
            if (rawTranscript && !hasNonLatinLetters(rawTranscript)) {
              sendJson(clientWs, {
                type: 'transcript',
                text: rawTranscript,
              });
            }

            // Spoken warning audio from gemini-4-live (24kHz PCM)
            let isModelTurn = false;
            for (const part of content.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                isModelTurn = true;
                sendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content.outputTranscription?.text) {
              isModelTurn = true;
            }

            if (content.turnComplete && !isModelTurn) {
              sendJson(clientWs, { type: 'turn-complete' });
            }

            if (content.interrupted) {
              sendJson(clientWs, { type: 'interrupted' });
            }
          },
          onerror: (err: unknown) => {
            if (closed) return;
            const msg =
              err instanceof Error
                ? err.message
                : 'Live audio connection error.';
            sendJson(clientWs, { type: 'error', message: msg });
          },
          onclose: () => {
            if (!closed) {
              sendJson(clientWs, { type: 'closed' });
            }
          },
        },
      });
      if (!closed) {
        sendJson(clientWs, { type: 'ready' });
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not connect to Gemini Live.';
      sendJson(clientWs, { type: 'error', message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (closed || !session) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          sentence?: string;
        };

        if (msg.type === 'audio' && typeof msg.data === 'string') {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (
          msg.type === 'alert' &&
          typeof msg.sentence === 'string' &&
          msg.sentence.trim().length > 0
        ) {
          session.sendClientContent({
            turns: [
              {
                role: 'user',
                parts: [{ text: `SAY_ALERT: ${msg.sentence.trim()}` }],
              },
            ],
            turnComplete: true,
          });
        } else if (msg.type === 'close') {
          closed = true;
          try {
            session.close();
          } catch {
            // ignore
          }
          clientWs.close();
        }
      } catch {
        // ignore malformed message
      }
    });

    clientWs.on('close', () => {
      closed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore
        }
      }
    });
  });

  return wss;
}
