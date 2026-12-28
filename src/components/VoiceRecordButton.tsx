import { Loader2, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface VoiceRecordButtonProps {
  disabled?: boolean;
  onTranscribed: (formattedSteps: string) => void;
  onError: (message: string | null) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read recorded audio.'));
        return;
      }
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function formatSeconds(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function VoiceRecordButton({
  disabled,
  onTranscribed,
  onError,
}: VoiceRecordButtonProps) {
  const [state, setState] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [seconds, setSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const cleanupMedia = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, []);

  const startRecording = async () => {
    onError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      onError(
        'Voice recording is not supported in this browser. You can still type or paste your procedure in the text box.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime = preferredTypes.find((t) =>
        MediaRecorder.isTypeSupported?.(t),
      );

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || supportedMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        cleanupMedia();

        if (blob.size < 256) {
          setState('idle');
          onError(
            'Recording was too short. Hold and speak your procedure steps clearly, or use the text box.',
          );
          return;
        }

        setState('transcribing');
        try {
          const audioBase64 = await blobToBase64(blob);
          const response = await fetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || typeof data.formattedSteps !== 'string') {
            throw new Error(
              data.error || 'Could not transcribe audio. Please try again or type your steps.',
            );
          }
          onTranscribed(data.formattedSteps);
        } catch (err) {
          onError(
            err instanceof Error
              ? err.message
              : 'Could not transcribe audio. Please try again or use the text box.',
          );
        } finally {
          setState('idle');
          setSeconds(0);
        }
      };

      recorder.start();
      setState('recording');
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      cleanupMedia();
      setState('idle');
      const domName = err instanceof Error ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        onError(
          'Microphone permission was denied. Allow microphone access in your browser, or type your procedure in the text box.',
        );
      } else if (domName === 'NotFoundError') {
        onError(
          'No microphone was detected on this device. You can still paste or type your procedure in the text box.',
        );
      } else {
        onError(
          'Could not access the microphone. Check your audio device settings or type your steps in the text box.',
        );
      }
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const isRecording = state === 'recording';
  const isTranscribing = state === 'transcribing';

  return (
    <button
      type="button"
      onClick={isRecording ? stopRecording : startRecording}
      disabled={disabled || isTranscribing}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
        isRecording
          ? 'bg-[#FCE8E6] border-[#EA4335] text-[#C5221F]'
          : isTranscribing
            ? 'bg-[#E8F0FE] border-[#1A73E8]/40 text-[#1A73E8]'
            : 'bg-white border-[#DADCE0] text-[#3C4043] hover:border-[#1A73E8] hover:text-[#1A73E8]'
      }`}
    >
      {isRecording ? (
        <>
          <Square className="w-3.5 h-3.5 fill-current animate-pulse" />
          <span className="tabular-nums">Stop ({formatSeconds(seconds)})</span>
        </>
      ) : isTranscribing ? (
        <>
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Transcribing…</span>
        </>
      ) : (
        <>
          <Mic className="w-3.5 h-3.5" />
          <span>Speak a procedure</span>
        </>
      )}
    </button>
  );
}
