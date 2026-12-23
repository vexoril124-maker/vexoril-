import { useEffect, useMemo, useState } from 'react';
import { Download, Mic, MicOff, Play, Square, Volume2 } from 'lucide-react';
import { useSpeechRecognition } from '@/lib/useSpeechRecognition';
import { useToast } from '@/lib/toast';

interface VoiceOption {
  name: string;
  lang: string;
}

export function VoicePage() {
  const [text, setText] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voiceURI, setVoiceURI] = useState('');
  const [rate, setRate] = useState(1);
  const { toast } = useToast();

  const {
    supported: sttSupported,
    listening,
    interim,
    start: startListening,
    stop: stopListening,
  } = useSpeechRecognition({
    onResult: (finalText) => setText(finalText),
    onError: (message) => toast(message, 'error'),
  });

  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!ttsSupported) return;
    const load = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list.map((v) => ({ name: v.name, lang: v.lang })));
      if (list.length > 0 && !voiceURI) {
        const idVoice = list.find((v) => v.lang.startsWith('id'));
        setVoiceURI((idVoice ?? list[0]).name);
      }
    };
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [ttsSupported, voiceURI]);

  const selectedVoice = useMemo(
    () => window.speechSynthesis?.getVoices().find((v) => v.name === voiceURI) ?? null,
    [voiceURI],
  );

  const speak = () => {
    if (!text.trim()) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    if (selectedVoice) {
      const raw = window.speechSynthesis.getVoices().find((v) => v.name === voiceURI);
      if (raw) utter.voice = raw;
    }
    utter.rate = rate;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const stopSpeak = () => {
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const downloadAudio = () => {
    // Browser-native TTS cannot be recorded without extra permissions; guide user instead
    toast('Untuk mengunduh audio, gunakan fitur rekaman layar perangkat Anda.', 'info');
  };

  const toggleListening = () => {
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="font-display text-2xl font-bold text-white md:text-3xl">AI Voice</h1>
      <p className="mt-2 text-sm text-ink-400">
        Ubah teks menjadi suara, atau bicara untuk mengetik. Semua diproses langsung di perangkat Anda.
      </p>

      <div className="mt-6 glass rounded-2xl p-5 animate-fade-up">
        <label htmlFor="voice-text" className="mb-2 block text-sm font-medium text-ink-200">
          Teks
        </label>
        <textarea
          id="voice-text"
          value={text + (listening && interim ? (text ? ' ' : '') + interim : '')}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          className="input-dark resize-none"
          placeholder="Tulis atau bicakan teks di sini…"
        />

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {sttSupported ? (
            <button
              onClick={toggleListening}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                listening
                  ? 'bg-error-600/80 text-white hover:bg-error-500'
                  : 'glass text-white hover:bg-white/10'
              }`}
              aria-pressed={listening}
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
              {listening ? 'Stop merekam' : 'Bicara (Speech-to-Text)'}
            </button>
          ) : null}

          {ttsSupported ? (
            speaking ? (
              <button onClick={stopSpeak} className="flex items-center gap-2 rounded-xl bg-error-600/80 px-4 py-2.5 text-sm font-medium text-white hover:bg-error-500">
                <Square size={15} /> Stop
              </button>
            ) : (
              <button onClick={speak} disabled={!text.trim()} className="btn-primary">
                <Volume2 size={16} /> Putar suara
              </button>
            )
          ) : null}
        </div>
      </div>

      {ttsSupported && (
        <div className="mt-4 glass rounded-2xl p-5 animate-fade-up">
          <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Play size={14} className="text-accent-300" /> Pilihan suara
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="voice-select" className="mb-1.5 block text-xs text-ink-300">Suara</label>
              <select
                id="voice-select"
                value={voiceURI}
                onChange={(e) => setVoiceURI(e.target.value)}
                className="input-dark"
              >
                {voices.map((v) => (
                  <option key={v.name} value={v.name} className="bg-ink-900">
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="voice-rate" className="mb-1.5 block text-xs text-ink-300">
                Kecepatan: {rate.toFixed(1)}x
              </label>
              <input
                id="voice-rate"
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={rate}
                onChange={(e) => setRate(parseFloat(e.target.value))}
                className="w-full accent-accent-400"
              />
            </div>
          </div>
          <button onClick={downloadAudio} className="btn-ghost mt-3 text-xs">
            <Download size={13} /> Info unduh audio
          </button>
        </div>
      )}

      {!sttSupported && !ttsSupported && (
        <p className="mt-6 text-center text-sm text-ink-400">
          Browser Anda belum mendukung fitur suara. Coba Chrome, Edge, atau Safari terbaru.
        </p>
      )}
    </div>
  );
}
