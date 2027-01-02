import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, MicOff, PlusCircle, Volume2 } from 'lucide-react';
import {
  parseVoiceSalesCommand,
  type ParsedVoiceSalesItem,
  type VoiceCatalogItem,
} from './voiceSalesParser';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface BrowserSpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly 0?: { readonly transcript?: string };
}

interface BrowserSpeechRecognitionEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceSalesBarProps {
  readonly catalogItems: readonly VoiceCatalogItem[];
  readonly onAddVoiceItems: (items: readonly ParsedVoiceSalesItem[], rawTranscript: string) => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function VoiceSalesBar({ catalogItems, onAddVoiceItems }: VoiceSalesBarProps) {
  const { i18n } = useTranslation();
  const isHi = i18n.language === 'hi';

  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>(isHi ? 'hi-IN' : 'en-IN');
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
      recRef.current = null;
    };
  }, []);

  const applyTranscript = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    setErrorMsg(null);
    const parsed = parseVoiceSalesCommand(clean, catalogItems);
    if (parsed.length === 0) {
      setErrorMsg(
        isHi
          ? 'बोलकर जोड़े गए शब्द समझ नहीं आए — उदाहरण: "5 pcs LED Bulb price 150"'
          : 'Could not parse item, qty, or price — try e.g. "5 pcs LED Bulb price 150"'
      );
      return;
    }
    onAddVoiceItems(parsed, clean);
    const summary = parsed
      .map(
        (p) => `${p.itemName} × ${String(p.qty)}${p.rate !== null ? ` @ ₹${String(p.rate)}` : ''}`
      )
      .join(', ');
    setStatusMsg(isHi ? `जुड़ गया: ${summary}` : `Added: ${summary}`);
    setTranscript('');
  };

  const toggleMic = () => {
    if (listening && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    setErrorMsg(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMsg(
        isHi
          ? 'इस ब्राउज़र में लाइव माइक स्पीच उपलब्ध नहीं है — कीबोर्ड डिक्टेशन या बॉक्स में लिखकर "जोड़ें" दबाएँ।'
          : 'Browser Speech Recognition unavailable — use keyboard mic dictation or type in the box below.'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = voiceLang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const seg = event.results[i]?.[0]?.transcript ?? '';
          if (event.results[i]?.isFinal) finalText += ` ${seg}`;
          else interimText += ` ${seg}`;
        }
        const combined = (finalText || interimText).trim();
        setTranscript(combined);
        if (finalText.trim()) {
          applyTranscript(finalText.trim());
        }
      };
      rec.onerror = () => {
        setListening(false);
        setErrorMsg(
          isHi
            ? 'माइक से आवाज़ स्पष्ट नहीं मिली, कृपया दोबारा बोलें या बॉक्स में लिखें।'
            : 'Microphone could not hear clearly — try speaking again or type directly.'
        );
      };
      rec.onend = () => {
        setListening(false);
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setErrorMsg(isHi ? 'माइक शुरू नहीं हो सका।' : 'Could not start microphone.');
    }
  };

  return (
    <div
      className="space-y-2 rounded-xl border border-indigo-500/30 bg-indigo-50/40 p-3 dark:bg-indigo-950/20"
      data-testid="sales-voice-bar"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Volume2 className="size-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          <span>
            {isHi
              ? 'बोलकर आइटम, मात्रा (Qty) और कीमत (Price) जोड़ें'
              : 'Voice Entry: Speak Stock, Qty & Price'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
              voiceLang === 'hi-IN'
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-card text-muted-foreground'
            }`}
            onClick={() => {
              setVoiceLang('hi-IN');
            }}
          >
            हिंदी
          </button>
          <button
            type="button"
            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
              voiceLang === 'en-IN'
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-card text-muted-foreground'
            }`}
            onClick={() => {
              setVoiceLang('en-IN');
            }}
          >
            EN
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={listening ? 'destructive' : 'default'}
          className="min-h-[44px] shrink-0 px-3 text-xs font-semibold"
          onClick={toggleMic}
          data-testid="sales-voice-mic-btn"
        >
          {listening ? (
            <>
              <MicOff className="mr-1.5 size-4 animate-pulse" aria-hidden="true" />
              {isHi ? 'सुन रहा है... रोकें' : 'Listening... Stop'}
            </>
          ) : (
            <>
              <Mic className="mr-1.5 size-4" aria-hidden="true" />
              {isHi ? 'बोलें (Mic)' : 'Speak Item'}
            </>
          )}
        </Button>

        <Input
          value={transcript}
          onChange={(e) => {
            setTranscript(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              applyTranscript(transcript);
            }
          }}
          placeholder={
            isHi ? 'जैसे: "5 पीस LED Bulb दाम 150" या बोलें' : 'Say or type: "5 pcs LED Bulb price 150"'
          }
          className="h-11 min-w-[180px] flex-1 bg-card text-xs"
          data-testid="sales-voice-input"
        />

        <Button
          type="button"
          variant="secondary"
          className="min-h-[44px] shrink-0 px-3 text-xs font-semibold"
          disabled={!transcript.trim()}
          onClick={() => {
            applyTranscript(transcript);
          }}
          data-testid="sales-voice-apply-btn"
        >
          <PlusCircle className="mr-1.5 size-4" aria-hidden="true" />
          {isHi ? 'बिल में जोड़ें' : 'Add'}
        </Button>
      </div>

      {statusMsg && (
        <p
          className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
          data-testid="sales-voice-status"
        >
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p className="text-xs text-destructive" data-testid="sales-voice-error">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
