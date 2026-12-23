import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Hexagon,
  LayoutDashboard,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useChatEngine } from '@/lib/chatEngine';
import { fetchModels, getFallbackModels } from '@/lib/openrouter';
import type { ModelOption } from '@/lib/types';
import { ModelSelector } from '@/components/ModelSelector';
import { MessageBubble } from '@/components/MessageBubble';
import { ApiKeyNotice } from '@/components/Feedback';
import { useConfirm } from '@/components/ConfirmDialog';
import { useToast } from '@/lib/toast';
import { useSpeechRecognition } from '@/lib/useSpeechRecognition';
import { Link } from 'react-router-dom';

export function ChatPage() {
  const { user, profile } = useAuth();
  const [initialModel, setInitialModel] = useState<string | undefined>(undefined);
  const engine = useChatEngine(user?.id, initialModel);
  const {
    conversations,
    activeId,
    messages,
    loadingConversations,
    loadingMessages,
    model,
    setModel,
    generating,
    openConversation,
    newConversation,
    renameConversation,
    deleteConversation,
    sendMessage,
    regenerate,
    stopGeneration,
  } = engine;

  const [models, setModels] = useState<ModelOption[]>(getFallbackModels());
  const [usedFallback, setUsedFallback] = useState(true);
  const [input, setInput] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameId, setRenameId] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<{ name: string; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { confirm, dialog } = useConfirm();
  const { toast } = useToast();
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { supported: voiceSupported, listening, start: startListening, stop: stopListening } =
    useSpeechRecognition({
      onResult: (text) => setInput(text),
      onError: (message) => toast(message, 'error'),
    });

  const toggleListening = () => {
    if (listening) {
      stopListening();
      textareaRef.current?.focus();
    } else {
      startListening();
    }
  };

  useEffect(() => {
    fetchModels().then((r) => {
      setModels(r.models);
      setUsedFallback(r.usedFallback);
    });
  }, []);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('user_settings')
        .select('preferred_model')
        .maybeSingle();
      if (data?.preferred_model) setInitialModel(data.preferred_model);
    })();
  }, [user?.id]);

  const handleModelChange = (modelId: string) => {
    setModel(modelId);
    (async () => {
      const { error } = await supabase
        .from('user_settings')
        .update({ preferred_model: modelId, updated_at: new Date().toISOString() });
      if (error) toast('Could not save your preferred model', 'error');
    })();
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        newConversation();
        textareaRef.current?.focus();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        textareaRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newConversation]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return null;
  }, [messages]);

  const submit = async () => {
    if (!input.trim() || generating) return;
    const text = input;
    setInput('');
    let fullText = text;
    if (attachment) {
      fullText = `${text}\n\n[Lampiran: ${attachment.name}]\n${attachment.text.slice(0, 60000)}`;
      setAttachment(null);
    }
    try {
      await sendMessage(fullText);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    }
  };

  const handleFilePick = async (file: File) => {
    const maxBytes = 2 * 1024 * 1024;
    const allowedTypes = ['text/plain', 'text/markdown', 'text/csv', 'application/json'];
    if (!allowedTypes.includes(file.type) && !/\.(txt|md|csv|json)$/i.test(file.name)) {
      toast('Hanya file teks (.txt, .md, .csv, .json) yang didukung.', 'error');
      return;
    }
    if (file.size > maxBytes) {
      toast('Ukuran file maksimal 2 MB.', 'error');
      return;
    }
    const text = await file.text();
    setAttachment({ name: file.name, text });
    toast(`Lampiran "${file.name}" siap dikirim`, 'success');
  };

  const handleSaveRename = async () => {
    if (renameId && renameValue.trim()) {
      await renameConversation(renameId, renameValue);
      toast('Conversation renamed', 'success');
    }
    setRenameId(null);
  };

  const sidebar = (
    <div className="flex h-full w-72 flex-col border-r border-white/10 bg-ink-950/60 backdrop-blur-xl">
      <div className="flex items-center justify-between px-4 py-4">
        <Link to="/app" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent-600 to-primary-600">
            <Hexagon size={16} className="text-white" />
          </div>
          <span className="font-display text-sm font-bold tracking-wide text-white">
            VEXORIL <span className="text-accent-300">AI</span>
          </span>
        </Link>
        <button className="btn-ghost md:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
          <X size={18} />
        </button>
      </div>

      <div className="px-3">
        <button
          onClick={() => {
            newConversation();
            setSidebarOpen(false);
          }}
          className="btn-primary w-full"
        >
          <MessageSquarePlus size={16} /> New chat
          <kbd className="ml-auto rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-normal">Ctrl K</kbd>
        </button>
      </div>

      <div className="mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-500">
          History
        </p>
        {loadingConversations ? (
          <div className="space-y-2 px-2 pt-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-9 rounded-lg bg-white/5" />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <p className="px-2 py-4 text-xs text-ink-500">
            No conversations yet. Start a new chat to see it here.
          </p>
        ) : (
          conversations.map((c) => (
            <div key={c.id} className="group relative">
              {renameId === c.id ? (
                <div className="flex items-center gap-1 px-1 py-0.5">
                  <input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename();
                      if (e.key === 'Escape') setRenameId(null);
                    }}
                    autoFocus
                    className="input-dark px-2 py-1.5 text-xs"
                  />
                </div>
              ) : (
                <button
                  onClick={() => {
                    openConversation(c.id);
                    setSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                    activeId === c.id
                      ? 'bg-accent-500/15 text-white'
                      : 'text-ink-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-400/70" />
                  <span className="truncate">{c.title}</span>
                </button>
              )}
              {renameId !== c.id && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuFor(menuFor === c.id ? null : c.id);
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-400 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
                  aria-label={`Options for ${c.title}`}
                >
                  <MoreHorizontal size={15} />
                </button>
              )}
              {menuFor === c.id && (
                <div className="glass-strong absolute right-2 z-20 mt-1 w-36 rounded-xl p-1 shadow-glow animate-fade-in">
                  <button
                    onClick={() => {
                      setRenameId(c.id);
                      setRenameValue(c.title);
                      setMenuFor(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-ink-200 hover:bg-white/10"
                  >
                    <Pencil size={13} /> Rename
                  </button>
                  <button
                    onClick={() => {
                      setMenuFor(null);
                      confirm({
                        title: 'Delete conversation?',
                        description: `"${c.title}" and all of its messages will be permanently removed.`,
                        onConfirm: () => {
                          deleteConversation(c.id);
                          toast('Conversation deleted', 'success');
                        },
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-error-300 hover:bg-error-500/15"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="border-t border-white/10 px-4 py-3">
        <Link
          to="/app"
          className="flex items-center gap-2 rounded-xl px-2 py-2 text-sm text-ink-300 transition hover:bg-white/5 hover:text-white"
        >
          <LayoutDashboard size={16} /> Dashboard
        </Link>
        <Link
          to="/app/admin"
          className="flex items-center gap-2 rounded-xl px-2 py-2 text-sm text-ink-300 transition hover:bg-white/5 hover:text-white"
        >
          <ShieldCheck size={16} /> Admin
        </Link>
        <div className="mt-1 flex items-center gap-2 px-2 py-1">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600/40 text-xs font-semibold text-white">
            {(profile?.full_name || user?.email || '?').charAt(0).toUpperCase()}
          </div>
          <span className="truncate text-xs text-ink-400">{user?.email}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      {dialog}
      <div className="hidden md:block">{sidebar}</div>
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setSidebarOpen(false)} />
          <div className="absolute left-0 top-0 h-full animate-fade-in">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-ink-975/80 px-4 py-3 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-3">
            <button className="btn-ghost md:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 6h18M3 12h18M3 18h18" strokeLinecap="round" />
              </svg>
            </button>
            <h1 className="truncate font-display text-sm font-semibold text-white">
              {activeConversation?.title ?? 'New conversation'}
            </h1>
          </div>
          <ModelSelector models={models} value={model} onChange={handleModelChange} usedFallback={usedFallback} />
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-6">
            {!activeId && messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-24 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-accent-600 to-primary-600 shadow-glow-accent animate-pulse-slow">
                  <Hexagon size={30} className="text-white" />
                </div>
                <h2 className="font-display text-2xl font-bold text-white">How can I help today?</h2>
                <p className="mt-2 max-w-md text-sm text-ink-400">
                  Ask anything, pick a model from the selector above, and your conversation is saved
                  automatically.
                </p>
                <div className="mt-8 grid w-full max-w-lg grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    'Explain quantum computing in simple terms',
                    'Write a Python script to rename files',
                    'Draft a product launch announcement',
                    'Brainstorm names for a coffee brand',
                  ].map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setInput(s);
                        textareaRef.current?.focus();
                      }}
                      className="glass rounded-xl px-4 py-3 text-left text-xs text-ink-200 transition hover:bg-white/10 hover:text-white"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : loadingMessages ? (
              <div className="space-y-6">
                {[0, 1].map((i) => (
                  <div key={i} className="flex gap-3">
                    <div className="h-8 w-8 shrink-0 animate-pulse rounded-xl bg-white/10" />
                    <div className="glass h-20 flex-1 animate-pulse rounded-2xl" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((m) => (
                  <MessageBubble
                    key={m.id}
                    message={m}
                    isLastAssistant={m.id === lastAssistantId && !generating}
                    onRegenerate={(id) => regenerate(id)}
                    regenerating={generating}
                  />
                ))}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        <div className="border-t border-white/10 bg-ink-975/80 px-4 py-4 backdrop-blur-xl">
          <div className="mx-auto max-w-3xl">
            <ApiKeyNotice />
            {attachment && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-primary-400/30 bg-primary-500/10 px-3 py-2 text-xs text-primary-100">
                <span className="truncate">Lampiran: {attachment.name} ({attachment.text.length.toLocaleString('id-ID')} karakter)</span>
                <button onClick={() => setAttachment(null)} className="shrink-0 text-primary-300 hover:text-white" aria-label="Hapus lampiran">
                  <X size={14} />
                </button>
              </div>
            )}
            <div className="glass flex items-end gap-2 rounded-2xl p-2 focus-within:border-accent-400/50">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFilePick(file);
                  e.target.value = '';
                }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-300 transition hover:bg-white/10 hover:text-white"
                aria-label="Lampirkan dokumen"
                title="Lampirkan dokumen (.txt, .md, .csv, .json, maks 2 MB)"
              >
                <Paperclip size={16} />
              </button>
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                placeholder="Message VEXORIL AI…  (Enter to send, Shift+Enter for newline)"
                className="max-h-40 min-h-[2.5rem] flex-1 resize-none bg-transparent px-3 py-2 text-sm text-white placeholder:text-ink-500 focus:outline-none"
                aria-label="Message input"
              />
              {voiceSupported ? (
                <button
                  onClick={toggleListening}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                    listening
                      ? 'relative bg-error-600/80 text-white hover:bg-error-500'
                      : 'text-ink-300 hover:bg-white/10 hover:text-white'
                  }`}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  aria-pressed={listening}
                  title={listening ? 'Stop voice input' : 'Speak your message'}
                >
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                  {listening && (
                    <span className="absolute inset-0 -m-1 animate-ping rounded-2xl border-2 border-error-400/60" />
                  )}
                </button>
              ) : null}
              {generating ? (
                <button
                  onClick={stopGeneration}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-error-600/80 text-white transition hover:bg-error-500"
                  aria-label="Stop generating"
                >
                  <Square size={16} fill="currentColor" />
                </button>
              ) : (
                <button
                  onClick={submit}
                  disabled={!input.trim()}
                  className="btn-primary h-10 w-10 !p-0"
                  aria-label="Send message"
                >
                  <Send size={16} />
                </button>
              )}
            </div>
            <p className="mt-2 text-center text-[10px] text-ink-500">
              {generating ? (
                <span className="inline-flex items-center gap-1.5 text-accent-300">
                  <Loader2 size={11} className="animate-spin" /> Generating… press the stop button to cancel
                </span>
              ) : (
                'AI responses may be inaccurate. Conversations are saved to your account.'
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
