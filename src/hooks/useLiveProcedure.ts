import { useCallback, useEffect, useRef, useState } from 'react';
import type { QuickWarning } from '../components/LiveModeCard';
import {
  decodePcm24kToBuffer,
  float32ToPcm16Base64,
  formatStepsNumbered,
} from '../utils/stepParser';

interface UseLiveProcedureOptions {
  onTranscriptStepsUpdate: (formatted: string, steps: string[]) => void;
  onStopComplete: (finalText: string) => void;
  onError: (message: string) => void;
}

/** RMS threshold below which mic audio is treated as silence/background noise. */
export const VAD_RMS_THRESHOLD = 0.015;
/** Hangover time (ms) to keep sending audio briefly after voice drops below threshold. */
const VAD_HANGOVER_MS = 400;
/** Pause duration (ms) that automatically starts a new procedure step. */
const STEP_PAUSE_MS = 2000;

function isValidEnglishSegment(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  // Drop any segment containing non-Latin letters.
  const letters = trimmed.match(/\p{L}/gu);
  if (!letters || letters.length === 0) return false;
  if (letters.some((ch) => !/\p{Script=Latin}/u.test(ch))) return false;
  // Require at least 3 words per completed segment.
  const words = trimmed.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  return words.length >= 3;
}

function cleanStepText(raw: string): string {
  return raw
    .replace(/^(?:next(?:\s+step)?|step(?:\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten))?)\b[:.,]?\s*/i, '')
    .replace(/^\d+[.)]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits a running transcript buffer into completed steps when the user says
 * "next" or "step" (or ends a sentence with punctuation), keeping the tail as draft.
 */
function splitTranscriptByCues(buffer: string): {
  completed: string[];
  draft: string;
} {
  const normalized = buffer.replace(/\s+/g, ' ').trim();
  if (!normalized) return { completed: [], draft: '' };

  // Split on explicit spoken cues: "next", "next step", or "step" (optionally followed by a number word/digit).
  const parts = normalized.split(
    /(?:[.!?]+\s+|\s+\b(?:next(?:\s+step)?|step(?:\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten))?)\b[:.,]?\s*)/i,
  );

  if (parts.length <= 1) {
    return { completed: [], draft: normalized };
  }

  const completed: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const cleaned = cleanStepText(parts[i]);
    if (isValidEnglishSegment(cleaned)) {
      completed.push(cleaned);
    }
  }

  const draft = cleanStepText(parts[parts.length - 1]);
  return { completed, draft };
}

export function useLiveProcedure({
  onTranscriptStepsUpdate,
  onStopComplete,
  onError,
}: UseLiveProcedureOptions) {
  const [isLive, setIsLive] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isCheckingQuick, setIsCheckingQuick] = useState(false);
  const [micLevel, setMicLevel] = useState(0); // 0–100 normalized meter level
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [liveSteps, setLiveSteps] = useState<string[]>([]);
  const [liveDraft, setLiveDraft] = useState('');
  const [liveWarnings, setLiveWarnings] = useState<QuickWarning[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  const finalizedStepsRef = useRef<string[]>([]);
  const pendingBufferRef = useRef('');
  const checkedStepCountRef = useRef(0);
  const quickCheckSeqRef = useRef(0);
  const isStoppingRef = useRef(false);
  const lastVoiceTimeRef = useRef(0);
  const pauseTimerRef = useRef<number | null>(null);

  const onUpdateRef = useRef(onTranscriptStepsUpdate);
  const onStopRef = useRef(onStopComplete);
  const onErrorRef = useRef(onError);
  onUpdateRef.current = onTranscriptStepsUpdate;
  onStopRef.current = onStopComplete;
  onErrorRef.current = onError;

  const clearPauseTimer = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  }, []);

  const stopAudioPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime;
    }
  }, []);

  const teardownHardware = useCallback(() => {
    clearPauseTimer();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'close' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    stopAudioPlayback();
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    setMicLevel(0);
    setIsVoiceActive(false);
  }, [clearPauseTimer, stopAudioPlayback]);

  useEffect(() => {
    return () => {
      teardownHardware();
    };
  }, [teardownHardware]);

  const runQuickCheckForSteps = useCallback(async (stepsSnapshot: string[]) => {
    if (stepsSnapshot.length < 2) return;
    if (stepsSnapshot.length === checkedStepCountRef.current) return;
    checkedStepCountRef.current = stepsSnapshot.length;

    const seq = ++quickCheckSeqRef.current;
    const beforeStepNumber = stepsSnapshot.length;
    setIsCheckingQuick(true);

    try {
      const response = await fetch('/api/quick-gap-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ steps: stepsSnapshot }),
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        missing?: boolean;
        what?: string;
        spokenAlert?: string;
      };
      if (seq !== quickCheckSeqRef.current) return;

      if (data.missing && (data.what || data.spokenAlert)) {
        const sentence =
          data.spokenAlert ||
          `Wait. You may have skipped: ${data.what}.`;
        setLiveWarnings((prev) => [
          ...prev.filter((w) => w.beforeStepNumber !== beforeStepNumber),
          {
            beforeStepNumber,
            what: data.what || sentence,
            spokenAlert: sentence,
          },
        ]);

        // Ask the connected Gemini Live model to speak this one short sentence aloud.
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'alert',
              sentence,
            }),
          );
        }
      }
    } catch {
      // Quick check failures are non-fatal during live dictation
    } finally {
      if (seq === quickCheckSeqRef.current) {
        setIsCheckingQuick(false);
      }
    }
  }, []);

  const commitTranscript = useCallback(
    (forceFlush = false) => {
      const { completed, draft } = splitTranscriptByCues(
        pendingBufferRef.current,
      );

      if (completed.length > 0) {
        finalizedStepsRef.current = [...finalizedStepsRef.current, ...completed];
        pendingBufferRef.current = draft;
      }

      if (forceFlush) {
        const cleaned = cleanStepText(pendingBufferRef.current);
        if (isValidEnglishSegment(cleaned)) {
          finalizedStepsRef.current = [...finalizedStepsRef.current, cleaned];
        }
        pendingBufferRef.current = '';
      }

      const currentSteps = finalizedStepsRef.current;
      const currentDraft = forceFlush ? '' : pendingBufferRef.current.trim();
      setLiveSteps([...currentSteps]);
      setLiveDraft(currentDraft);

      const combined = currentDraft
        ? [...currentSteps, currentDraft]
        : currentSteps;
      if (combined.length > 0) {
        onUpdateRef.current(formatStepsNumbered(combined), combined);
      }

      if (currentSteps.length >= 2) {
        void runQuickCheckForSteps(currentSteps);
      }
    },
    [runQuickCheckForSteps],
  );

  const scheduleTwoSecondStepSplit = useCallback(() => {
    clearPauseTimer();
    pauseTimerRef.current = window.setTimeout(() => {
      pauseTimerRef.current = null;
      if (pendingBufferRef.current.trim().length > 0) {
        commitTranscript(true);
      }
    }, STEP_PAUSE_MS);
  }, [clearPauseTimer, commitTranscript]);

  const playPcmChunk = useCallback((base64: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    try {
      const buffer = decodePcm24kToBuffer(ctx, base64);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
      source.start(startAt);
      nextPlayTimeRef.current = startAt + buffer.duration;
      activeSourcesRef.current.push(source);
      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter(
          (s) => s !== source,
        );
      };
    } catch {
      // ignore malformed chunk
    }
  }, []);

  const startLive = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === 'undefined'
    ) {
      onErrorRef.current(
        'Live audio is not supported in this browser. Please type or paste your steps in the text box.',
      );
      return;
    }

    isStoppingRef.current = false;
    finalizedStepsRef.current = [];
    pendingBufferRef.current = '';
    checkedStepCountRef.current = 0;
    lastVoiceTimeRef.current = 0;
    setLiveSteps([]);
    setLiveDraft('');
    setLiveWarnings([]);
    setMicLevel(0);
    setIsVoiceActive(false);
    setIsConnecting(true);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
    } catch (err) {
      setIsConnecting(false);
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onErrorRef.current(
          'Microphone access was blocked. Allow microphone permission in your browser, or use the text box instead.',
        );
      } else if (name === 'NotFoundError') {
        onErrorRef.current(
          'No microphone was found on this device. Please type or paste your steps in the text box.',
        );
      } else {
        onErrorRef.current(
          'Could not open the microphone. Falling back to the text box.',
        );
      }
      return;
    }

    try {
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outputCtx;
      nextPlayTimeRef.current = outputCtx.currentTime;
      if (outputCtx.state === 'suspended') {
        await outputCtx.resume();
      }

      const inputCtx = new AudioContext();
      inputCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume();
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        if (isStoppingRef.current) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            text?: string;
            data?: string;
            message?: string;
          };

          if (msg.type === 'ready') {
            setIsConnecting(false);
            setIsLive(true);

            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;
            source.connect(processor);
            processor.connect(inputCtx.destination);

            processor.onaudioprocess = (e) => {
              if (ws.readyState !== WebSocket.OPEN || isStoppingRef.current) {
                return;
              }
              const channel = e.inputBuffer.getChannelData(0);

              // Voice Activity Detection (RMS energy)
              let sumSq = 0;
              for (let i = 0; i < channel.length; i++) {
                sumSq += channel[i] * channel[i];
              }
              const rms = Math.sqrt(sumSq / channel.length);
              const scaledLevel = Math.min(100, Math.round(rms * 420));
              setMicLevel(scaledLevel);

              const now = Date.now();
              if (rms >= VAD_RMS_THRESHOLD) {
                lastVoiceTimeRef.current = now;
                setIsVoiceActive(true);
                scheduleTwoSecondStepSplit();
              }

              // Only stream audio while above VAD threshold (plus short hangover tail).
              const withinHangover =
                now - lastVoiceTimeRef.current <= VAD_HANGOVER_MS;
              if (withinHangover) {
                const base64 = float32ToPcm16Base64(channel, inputCtx.sampleRate);
                ws.send(JSON.stringify({ type: 'audio', data: base64 }));
              } else {
                setIsVoiceActive(false);
              }
            };
          } else if (msg.type === 'transcript' && msg.text) {
            // Double-check Latin script on the client before appending.
            const letters = msg.text.match(/\p{L}/gu);
            if (
              letters &&
              letters.some((ch) => !/\p{Script=Latin}/u.test(ch))
            ) {
              return;
            }
            pendingBufferRef.current = `${pendingBufferRef.current} ${msg.text}`;
            scheduleTwoSecondStepSplit();
            commitTranscript(false);
          } else if (msg.type === 'turn-complete') {
            commitTranscript(true);
          } else if (msg.type === 'audio' && msg.data) {
            playPcmChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            stopAudioPlayback();
          } else if (msg.type === 'error') {
            setIsConnecting(false);
            setIsLive(false);
            teardownHardware();
            onErrorRef.current(
              msg.message ||
                'Live Gemini connection failed. Please type or paste your procedure in the text box.',
            );
          }
        } catch {
          // ignore malformed WS message
        }
      };

      ws.onerror = () => {
        if (isStoppingRef.current) return;
        setIsConnecting(false);
        setIsLive(false);
        teardownHardware();
        onErrorRef.current(
          'Could not connect to the Gemini Live session. Please type or paste your procedure in the text box.',
        );
      };

      ws.onclose = () => {
        if (!isStoppingRef.current) {
          setIsConnecting(false);
          setIsLive(false);
        }
      };
    } catch (err) {
      setIsConnecting(false);
      setIsLive(false);
      teardownHardware();
      onErrorRef.current(
        err instanceof Error
          ? err.message
          : 'Live mode failed to start. Please use the text box instead.',
      );
    }
  }, [
    commitTranscript,
    playPcmChunk,
    scheduleTwoSecondStepSplit,
    stopAudioPlayback,
    teardownHardware,
  ]);

  const stopLive = useCallback(() => {
    isStoppingRef.current = true;
    clearPauseTimer();
    commitTranscript(true);
    const finalSteps = [...finalizedStepsRef.current];
    const finalText = formatStepsNumbered(finalSteps);

    setIsConnecting(false);
    setIsLive(false);
    teardownHardware();

    if (finalText.trim().length >= 15) {
      onStopRef.current(finalText);
    }
  }, [clearPauseTimer, commitTranscript, teardownHardware]);

  const clearLiveState = useCallback(() => {
    clearPauseTimer();
    setLiveSteps([]);
    setLiveDraft('');
    setLiveWarnings([]);
    setMicLevel(0);
    setIsVoiceActive(false);
    finalizedStepsRef.current = [];
    pendingBufferRef.current = '';
    checkedStepCountRef.current = 0;
  }, [clearPauseTimer]);

  return {
    isLive,
    isConnecting,
    isCheckingQuick,
    micLevel,
    isVoiceActive,
    liveSteps,
    liveDraft,
    liveWarnings,
    startLive,
    stopLive,
    clearLiveState,
  };
}
