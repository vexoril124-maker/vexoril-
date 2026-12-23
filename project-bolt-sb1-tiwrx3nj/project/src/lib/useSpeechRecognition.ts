import { useCallback, useEffect, useRef, useState } from 'react';

interface RecognitionResultEvent {
  resultIndex: number;
  results: {
    length: number;
    item(index: number): { isFinal: boolean; 0: { transcript: string } };
    [index: number]: { isFinal: boolean; 0: { transcript: string } };
  };
}

interface RecognitionErrorEvent {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}

type RecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as RecognitionCtor | undefined ?? null;
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access was denied. Allow it in your browser settings to use voice input.',
  'service-not-allowed': 'Microphone access was denied. Allow it in your browser settings to use voice input.',
  'no-speech': 'No speech detected. Try again a bit closer to the microphone.',
  network: 'Speech recognition needs an internet connection.',
  'audio-capture': 'No microphone was found on this device.',
};

export function useSpeechRecognition(callbacks: {
  onResult: (finalTextSoFar: string) => void;
  onError: (message: string) => void;
}) {
  const [supported] = useState<boolean>(() => getRecognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef('');
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const stop = useCallback(() => {
    recRef.current?.stop();
    recRef.current?.abort();
    recRef.current = null;
    setListening(false);
    setInterim('');
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    if (recRef.current) {
      recRef.current.stop();
      recRef.current = null;
    }

    finalRef.current = '';
    setInterim('');

    const rec = new Ctor();
    rec.lang = navigator.language || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      let interimText = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const text = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalRef.current = `${finalRef.current}${text} `;
        } else {
          interimText += text;
        }
      }
      setInterim(interimText);
      callbacksRef.current.onResult(finalRef.current);
    };

    rec.onerror = (e) => {
      callbacksRef.current.onError(ERROR_MESSAGES[e.error] ?? 'Voice input failed. Please try again.');
      recRef.current = null;
      setListening(false);
      setInterim('');
    };

    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      setInterim('');
    };

    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      recRef.current = null;
      setListening(false);
      callbacksRef.current.onError('Could not start voice input. Please try again.');
    }
  }, []);

  useEffect(() => () => {
    recRef.current?.abort();
  }, []);

  return { supported, listening, interim, start, stop };
}
