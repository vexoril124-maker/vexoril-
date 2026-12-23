import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Cpu, Search } from 'lucide-react';
import type { ModelOption } from '@/lib/types';
import { describeModel } from '@/lib/openrouter';

interface ModelSelectorProps {
  models: ModelOption[];
  value: string;
  onChange: (modelId: string) => void;
  usedFallback: boolean;
}

export function ModelSelector({ models, value, onChange, usedFallback }: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  const active = useMemo(
    () => models.find((m) => m.id === value) ?? models[0],
    [models, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? models.filter((m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
      : models;
    return list.slice(0, 60);
  }, [models, query]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!active) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="glass flex max-w-[16rem] items-center gap-2 rounded-xl px-3 py-2 text-sm text-white transition hover:bg-white/10"
        aria-haspopup="listbox"
        aria-expanded={open}
        title={active.id}
      >
        <Cpu size={15} className="shrink-0 text-accent-300" />
        <span className="truncate">{active.name}</span>
        <ChevronsUpDown size={14} className="shrink-0 text-ink-400" />
      </button>

      {open && (
        <div
          className="glass-strong absolute bottom-full z-50 mb-2 w-[22rem] max-w-[85vw] rounded-2xl p-3 shadow-glow animate-fade-in"
          role="listbox"
          aria-label="Choose a model"
        >
          <div className="relative mb-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models…"
              className="input-dark py-2 pl-9 text-xs"
              autoFocus
            />
          </div>
          {usedFallback && (
            <p className="mb-2 rounded-lg bg-warning-500/10 px-3 py-2 text-[11px] text-warning-200">
              Live model list unavailable — showing curated defaults.
            </p>
          )}
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {filtered.length === 0 && (
              <p className="px-2 py-6 text-center text-xs text-ink-400">No models match your search.</p>
            )}
            {filtered.map((m) => (
              <button
                key={m.id}
                role="option"
                aria-selected={m.id === active.id}
                onClick={() => {
                  onChange(m.id);
                  setOpen(false);
                }}
                className={`flex w-full items-start gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                  m.id === active.id ? 'bg-accent-500/15' : 'hover:bg-white/5'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{m.name}</p>
                  {m.description && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-400">
                      {m.description}
                    </p>
                  )}
                  <p className="mt-1 text-[10px] uppercase tracking-wide text-primary-300/90">
                    {describeModel(m) || m.id}
                  </p>
                </div>
                {m.id === active.id && <Check size={16} className="mt-1 shrink-0 text-accent-300" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
