import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Cpu,
  Hexagon,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { fetchModels, describeModel, DEFAULT_MODEL_ID } from '@/lib/openrouter';
import { supabase } from '@/lib/supabase';
import type { Conversation, ModelOption } from '@/lib/types';
import { ApiKeyNotice, SkeletonLines } from '@/components/Feedback';
import { useToast } from '@/lib/toast';

const QUICK_PROMPTS = [
  { title: 'Explain a concept', prompt: 'Explain how neural networks learn, in simple terms.' },
  { title: 'Write code', prompt: 'Write a Python function that finds duplicate files in a folder.' },
  { title: 'Draft an email', prompt: 'Draft a polite follow-up email after a job interview.' },
  { title: 'Brainstorm ideas', prompt: 'Give me 10 name ideas for an eco-friendly cleaning brand.' },
];

export function DashboardPage() {
  const { user, profile, signOut } = useAuth();
  const [recent, setRecent] = useState<Conversation[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [preferred, setPreferred] = useState<string>(DEFAULT_MODEL_ID);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [convRes, settingsRes, modelsRes] = await Promise.all([
        supabase
          .from('conversations')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(5),
        supabase.from('user_settings').select('preferred_model').maybeSingle(),
        fetchModels(),
      ]);
      if (!convRes.error) setRecent(convRes.data ?? []);
      if (settingsRes.data?.preferred_model) setPreferred(settingsRes.data.preferred_model);
      setModels(modelsRes.models);
      setLoading(false);
    })();
  }, [user?.id]);

  const savePreferred = async (modelId: string) => {
    setPreferred(modelId);
    const { error } = await supabase
      .from('user_settings')
      .update({ preferred_model: modelId, updated_at: new Date().toISOString() });
    if (error) {
      toast('Could not save preferred model', 'error');
    } else {
      toast('Preferred model saved', 'success');
    }
  };

  const displayName = profile?.full_name?.trim() || user?.email?.split('@')[0] || 'there';

  return (
    <div className="min-h-screen aurora">
      <header className="glass sticky top-0 z-30 border-x-0 border-t-0">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/app" className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent-600 to-primary-600 shadow-glow-accent">
              <Hexagon size={18} className="text-white" />
            </div>
            <span className="font-display text-base font-bold tracking-wide text-white">
              VEXORIL <span className="text-accent-300">AI</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/app/chat" className="btn-primary">
              <MessageSquarePlus size={15} /> New chat
            </Link>
            <button
              onClick={async () => {
                await signOut();
                navigate('/auth');
              }}
              className="btn-ghost"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <section className="animate-fade-up">
          <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-accent-500/30 bg-accent-500/10 px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-accent-300">
            <Sparkles size={12} /> Your Intelligence. Without Limits.
          </p>
          <h1 className="font-display text-3xl font-bold text-white md:text-4xl">
            Welcome back, <span className="bg-gradient-to-r from-accent-300 to-primary-300 bg-clip-text text-transparent">{displayName}</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-ink-400">
            Pick up where you left off, start a fresh conversation, or explore the models available
            to you.
          </p>
        </section>

        <div className="mt-6">
          <ApiKeyNotice />
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          <section className="glass rounded-2xl p-5 lg:col-span-2 animate-fade-up" style={{ animationDelay: '60ms' }}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                <MessageSquare size={16} className="text-primary-300" /> Recent conversations
              </h2>
              <Link to="/app/chat" className="text-xs font-medium text-primary-300 hover:text-primary-200">
                View all
              </Link>
            </div>
            {loading ? (
              <SkeletonLines lines={4} />
            ) : recent.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center">
                <p className="text-sm text-ink-400">No conversations yet.</p>
                <Link to="/app/chat" className="btn-primary mt-4">
                  <MessageSquarePlus size={15} /> Start your first chat
                </Link>
              </div>
            ) : (
              <ul className="space-y-1">
                {recent.map((c) => (
                  <li key={c.id}>
                    <Link
                      to="/app/chat"
                      className="group flex items-center gap-3 rounded-xl px-3 py-3 transition hover:bg-white/5"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-600/20 text-primary-300">
                        <Bot size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-white">{c.title}</p>
                        <p className="text-xs text-ink-500">
                          {new Date(c.updated_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {c.model ? ` · ${c.model}` : ''}
                        </p>
                      </div>
                      <ArrowRight
                        size={16}
                        className="shrink-0 text-ink-500 transition group-hover:translate-x-0.5 group-hover:text-white"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="space-y-4">
            <section className="glass rounded-2xl p-5 animate-fade-up" style={{ animationDelay: '120ms' }}>
              <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-white">
                <User size={16} className="text-accent-300" /> Profile
              </h2>
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-accent-600 to-primary-600 font-display text-lg font-bold text-white">
                  {displayName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {profile?.full_name || displayName}
                  </p>
                  <p className="truncate text-xs text-ink-400">{user?.email}</p>
                </div>
              </div>
            </section>

            <section className="glass rounded-2xl p-5 animate-fade-up" style={{ animationDelay: '180ms' }}>
              <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-white">
                <Cpu size={16} className="text-accent-300" /> Quick start
              </h2>
              <div className="space-y-2">
                {QUICK_PROMPTS.map((q) => (
                  <Link
                    key={q.title}
                    to="/app/chat"
                    className="block rounded-xl border border-white/10 px-3 py-2.5 text-xs text-ink-200 transition hover:border-accent-400/40 hover:bg-white/5 hover:text-white"
                  >
                    <span className="font-semibold text-white">{q.title}</span>
                    <span className="mt-0.5 block truncate text-ink-500">{q.prompt}</span>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </div>

        <section className="glass mt-4 rounded-2xl p-5 animate-fade-up" style={{ animationDelay: '240ms' }}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-white">
              <Cpu size={16} className="text-primary-300" /> Available models
            </h2>
            {models.length > 0 && (
              <span className="text-xs text-ink-500">{models.length} models via OpenRouter</span>
            )}
          </div>
          {loading ? (
            <SkeletonLines lines={3} />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {models.slice(0, 9).map((m) => (
                <button
                  key={m.id}
                  onClick={() => savePreferred(m.id)}
                  className={`rounded-xl border px-4 py-3 text-left transition ${
                    preferred === m.id
                      ? 'border-accent-400/60 bg-accent-500/10'
                      : 'border-white/10 hover:border-white/20 hover:bg-white/5'
                  }`}
                >
                  <p className="truncate text-sm font-medium text-white">{m.name}</p>
                  {m.description && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-400">{m.description}</p>
                  )}
                  <p className="mt-1 text-[10px] uppercase tracking-wide text-primary-300/90">
                    {describeModel(m) || m.id}
                  </p>
                  {preferred === m.id && (
                    <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-accent-300">
                      Preferred
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
