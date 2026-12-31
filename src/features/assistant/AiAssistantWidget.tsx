import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Bot, KeyRound, Send, Sparkles, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCompany } from '../company/useCompany';
import { useAppModeOptional } from '../mode/useAppMode';
import {
  askAssistant,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  type AssistantReply,
} from './assistantEngine';

interface ChatTurn {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text?: string;
  readonly reply?: AssistantReply;
}

const SUGGESTION_KEYS = [
  'assistant.prompts.trialBalance',
  'assistant.prompts.gstCalc',
  'assistant.prompts.journalRent',
  'assistant.prompts.backupSync',
  'assistant.prompts.tdsRates',
] as const;

export function AiAssistantWidget() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { activeCompany } = useCompany();
  const appMode = useAppModeOptional();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [geminiKey, setGeminiKey] = useState(() => getStoredGeminiApiKey());
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const lang = i18n.language === 'hi' ? 'hi' : 'en';
  const mode: 'company' | 'simple' | 'chooser' =
    appMode?.appMode === 'simple'
      ? 'simple'
      : appMode?.appMode === 'company'
        ? 'company'
        : 'chooser';

  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, turns]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const submitQuery = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || busy) return;
    const userTurn: ChatTurn = {
      id: `u_${String(Date.now())}`,
      role: 'user',
      text: clean,
    };
    setTurns((prev) => [...prev, userTurn]);
    setInput('');
    setBusy(true);
    try {
      const reply = await askAssistant(clean, {
        language: lang,
        mode,
        routePath: location.pathname,
        companyName: activeCompany?.name,
      });
      setTurns((prev) => [
        ...prev,
        {
          id: `a_${String(Date.now())}`,
          role: 'assistant',
          reply,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitQuery(input);
  };

  return (
    <>
      {/* Floating AI Saathi launcher: left-bottom on mobile (clears + New Voucher FAB), right-bottom on desktop */}
      {!open && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
          className="fixed bottom-[78px] left-3.5 z-45 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-amber-300/60 bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-lg transition-transform hover:scale-105 md:right-5 md:bottom-5 md:left-auto"
          aria-label={t('assistant.openAria')}
          data-testid="ai-assistant-fab"
        >
          <Sparkles className="size-4 text-amber-300" aria-hidden="true" />
          <span>{t('assistant.fabLabel')}</span>
        </button>
      )}

      {open && (
        <aside
          className="fixed right-3 bottom-3 left-3 z-50 flex max-h-[82vh] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl md:right-5 md:bottom-5 md:left-auto md:w-[400px]"
          role="dialog"
          aria-label={t('assistant.title')}
          data-testid="ai-assistant-panel"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-border bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex min-w-0 items-center gap-2">
              <Bot className="size-5 shrink-0 text-amber-300" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold">{t('assistant.title')}</h2>
                <p className="truncate text-[11px] opacity-85">
                  {geminiKey ? t('assistant.modeHybrid') : t('assistant.modeOffline')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setShowKeyConfig((v) => !v);
                }}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-white/15"
                aria-label={t('assistant.apiKeyToggle')}
                title={t('assistant.apiKeyToggle')}
                data-testid="ai-assistant-key-toggle"
              >
                <KeyRound className="size-4" aria-hidden="true" />
              </button>
              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTurns([]);
                  }}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-white/15"
                  aria-label={t('assistant.clearChat')}
                  title={t('assistant.clearChat')}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                }}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-white/15"
                aria-label={t('common.close')}
                data-testid="ai-assistant-close"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Optional BYOK Gemini API Key Panel */}
          {showKeyConfig && (
            <div className="space-y-2 border-b border-border bg-muted/50 px-3 py-2.5 text-xs">
              <p className="font-semibold text-foreground">{t('assistant.apiKeyHeading')}</p>
              <p className="text-[11px] text-muted-foreground">{t('assistant.apiKeyDesc')}</p>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => {
                    setGeminiKey(e.target.value);
                  }}
                  placeholder="AIza..."
                  className="h-9 text-xs"
                  data-testid="ai-assistant-key-input"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-9"
                  onClick={() => {
                    setStoredGeminiApiKey(geminiKey);
                    setShowKeyConfig(false);
                  }}
                >
                  {t('common.save')}
                </Button>
              </div>
            </div>
          )}

          {/* Chat Message Log */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3" role="log" aria-live="polite">
            {turns.length === 0 && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3">
                <p className="text-xs leading-relaxed text-foreground">{t('assistant.welcome')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTION_KEYS.map((key) => {
                    const label = t(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => void submitQuery(label)}
                        className="cursor-pointer rounded-full border border-primary/35 bg-card px-2.5 py-1.5 text-left text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10"
                        data-testid={`ai-chip-${key.split('.').pop() ?? 'prompt'}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {turns.map((turn) =>
              turn.role === 'user' ? (
                <div key={turn.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-xs bg-primary px-3 py-2 text-xs font-medium text-primary-foreground">
                    {turn.text}
                  </div>
                </div>
              ) : (
                <div key={turn.id} className="flex justify-start">
                  <div
                    className="max-w-[92%] space-y-1.5 rounded-2xl rounded-bl-xs border border-border bg-muted/40 p-3 text-xs text-foreground"
                    data-testid="ai-assistant-reply"
                  >
                    <p className="font-bold text-primary">{turn.reply?.title}</p>
                    <p className="leading-relaxed whitespace-pre-line">{turn.reply?.body}</p>
                    {turn.reply?.bullets && turn.reply.bullets.length > 0 && (
                      <ul className="list-disc space-y-1 pl-4 text-[11px] leading-snug text-muted-foreground">
                        {turn.reply.bullets.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    )}
                    {turn.reply?.actions && turn.reply.actions.length > 0 && mode === 'company' && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {turn.reply.actions.map((act) => (
                          <button
                            key={act.route}
                            type="button"
                            onClick={() => {
                              void navigate(act.route);
                              setOpen(false);
                            }}
                            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-md border border-primary/40 bg-card px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10"
                          >
                            <span>{act.label}</span>
                            <ArrowUpRight className="size-3" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}
                    {turn.reply?.disclaimer && (
                      <p className="pt-1 text-[10px] italic text-muted-foreground">
                        {turn.reply.disclaimer}
                      </p>
                    )}
                  </div>
                </div>
              )
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="flex items-center gap-2 border-t border-border bg-card p-2.5"
          >
            <Input
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
              }}
              placeholder={t('assistant.inputPlaceholder')}
              className="min-h-[44px] flex-1 text-xs"
              data-testid="ai-assistant-input"
            />
            <Button
              type="submit"
              disabled={busy || !input.trim()}
              className="min-h-[44px] px-3"
              aria-label={t('assistant.sendBtn')}
              data-testid="ai-assistant-send"
            >
              <Send className="size-4" aria-hidden="true" />
            </Button>
          </form>
        </aside>
      )}
    </>
  );
}
