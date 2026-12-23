import { AlertTriangle, KeyRound, Sparkles } from 'lucide-react';

export function SkeletonLines({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 py-2">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="h-4 rounded bg-gradient-to-r from-white/5 via-white/10 to-white/5 bg-[length:600px_100%] animate-shimmer"
          style={{ width: `${[85, 70, 55][i % 3]}%` }}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center animate-fade-up">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent-600/20 to-primary-600/20 text-accent-300">
        {icon ?? <Sparkles size={24} />}
      </div>
      <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
      <p className="max-w-sm text-sm text-ink-400">{description}</p>
      {action}
    </div>
  );
}

export function ApiKeyNotice() {
  return (
    <div className="mx-4 mb-3 flex items-start gap-3 rounded-xl border border-warning-500/30 bg-warning-500/10 px-4 py-3 text-sm text-warning-100">
      <KeyRound size={18} className="mt-0.5 shrink-0 text-warning-300" />
      <div>
        <p className="font-semibold text-warning-300">AI provider key not configured</p>
        <p className="mt-0.5 text-warning-100/80">
          Chatting is unavailable until the OpenRouter key is added to the project secrets.
          Everything else works normally.
        </p>
      </div>
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-error-500/30 bg-error-500/10 px-4 py-3 text-sm text-error-100">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-error-300" />
      <span>{message}</span>
    </div>
  );
}
