// Hardened browser speech-to-text (Web Speech API). No audio is ever stored or uploaded.

interface RecognitionResultItem {
  isFinal: boolean;
  0: { transcript: string };
}

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResultItem>;
}

interface RecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type RecognitionCtor = new () => RecognitionInstance;

function getSpeechCtor(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && getSpeechCtor() !== null;
}

export interface SpeechHandle {
  stop: () => void;
}

export function startSpeechCapture(opts: {
  lang?: 'en-IN' | 'en-US';
  initialText?: string;
  onUpdate: (finalText: string, interimText: string) => void;
  onNotice: (message: string) => void;
  onStopped: () => void;
}): SpeechHandle | null {
  const Ctor = getSpeechCtor();
  if (!Ctor) return null;

  let active = true;
  let committed = opts.initialText?.trim() ? opts.initialText.trim() + ' ' : '';
  let rec: RecognitionInstance | null = null;

  const launch = () => {
    if (!active) return;
    const instance = new Ctor();
    rec = instance;
    instance.lang = opts.lang ?? 'en-IN';
    instance.continuous = true;
    instance.interimResults = true;
    let sessionFinal = '';

    instance.onresult = (e) => {
      let interim = '';
      let rebuiltFinal = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        const piece = res[0]?.transcript ?? '';
        if (res.isFinal) rebuiltFinal += piece + ' ';
        else interim += piece;
      }
      sessionFinal = rebuiltFinal;
      opts.onUpdate((committed + sessionFinal).trim(), interim.trim());
    };

    instance.onerror = (e) => {
      if (e.error === 'aborted' || e.error === 'no-speech') return;
      const map: Record<string, string> = {
        'not-allowed': 'Microphone access was blocked. Allow microphone permission or switch to Manual Score.',
        network: 'Speech transcription needs an internet connection. Edit text or use Manual Score.',
        'audio-capture': 'No microphone detected on this device. Use Manual Score or type the answer.',
      };
      active = false;
      opts.onNotice(map[e.error] ?? `Microphone paused (${e.error}). You can edit text or score manually.`);
    };

    instance.onend = () => {
      committed = (committed + sessionFinal).trim();
      if (committed) committed += ' ';
      sessionFinal = '';
      if (active) {
        // Android Chrome stops recognition after brief breath pauses; auto-resume seamlessly.
        setTimeout(() => {
          if (active) {
            try {
              launch();
            } catch {
              active = false;
              opts.onStopped();
            }
          }
        }, 120);
      } else {
        opts.onStopped();
      }
    };

    try {
      instance.start();
    } catch {
      active = false;
      opts.onStopped();
    }
  };

  launch();

  return {
    stop: () => {
      active = false;
      try {
        rec?.stop();
      } catch {
        opts.onStopped();
      }
    },
  };
}
