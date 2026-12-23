import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy, RefreshCw, Sparkles, User as UserIcon } from 'lucide-react';
import type { UiMessage } from '@/lib/types';
import { SkeletonLines } from './Feedback';

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          /* clipboard unavailable */
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-ink-400 transition hover:bg-white/10 hover:text-white"
      aria-label="Copy to clipboard"
    >
      {copied ? <Check size={13} className="text-success-500" /> : <Copy size={13} />}
      {copied ? 'Copied' : label ?? 'Copy'}
    </button>
  );
}

function Markdown({ content }: { content: string }) {
  return (
    <div className="md-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          code({ inline, className, children, ...props }: any) {
            const match = /language-(\w+)/.exec(className || '');
            if (!inline && match) {
              return (
                <div className="group/code relative">
                  <div className="absolute right-2 top-2 opacity-0 transition group-hover/code:opacity-100">
                    <CopyButton text={String(children).replace(/\n$/, '')} label="" />
                  </div>
                  <SyntaxHighlighter
                    style={oneDark}
                    language={match[1]}
                    PreTag="div"
                    customStyle={{ margin: 0, background: 'rgba(6,8,19,0.92)' }}
                  >
                    {String(children).replace(/\n$/, '')}
                  </SyntaxHighlighter>
                </div>
              );
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

interface MessageBubbleProps {
  message: UiMessage;
  isLastAssistant: boolean;
  onRegenerate: (id: string) => void;
  regenerating: boolean;
}

export function MessageBubble({ message, isLastAssistant, onRegenerate, regenerating }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const empty = message.content.length === 0;

  return (
    <div className={`flex gap-3 animate-fade-up ${isUser ? 'flex-row-reverse' : ''}`}>
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
          isUser
            ? 'bg-primary-600/30 text-primary-200'
            : 'bg-gradient-to-br from-accent-600 to-primary-600 text-white shadow-glow-accent'
        }`}
      >
        {isUser ? <UserIcon size={15} /> : <Sparkles size={15} />}
      </div>
      <div className={`group max-w-[85%] md:max-w-[75%] ${isUser ? 'items-end' : ''}`}>
        <div
          className={`rounded-2xl px-4 py-3 text-sm ${
            isUser
              ? 'rounded-tr-sm bg-gradient-to-br from-primary-600/80 to-accent-600/80 text-white'
              : 'glass rounded-tl-sm text-ink-100'
          }`}
        >
          {message.pending && empty ? (
            <SkeletonLines lines={2} />
          ) : isUser ? (
            <p className="whitespace-pre-wrap break-words">{message.content}</p>
          ) : (
            <Markdown content={message.content} />
          )}
        </div>
        {!isUser && !message.pending && (
          <div
            className={`mt-1 flex items-center gap-1 opacity-0 transition group-hover:opacity-100 ${
              isUser ? 'justify-end' : ''
            }`}
          >
            {!empty && <CopyButton text={message.content} />}
            {isLastAssistant && (
              <button
                onClick={() => onRegenerate(message.id)}
                disabled={regenerating}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-ink-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
                aria-label="Regenerate response"
              >
                <RefreshCw size={13} /> Regenerate
              </button>
            )}
          </div>
        )}
        {message.error && (
          <p className="mt-1.5 text-xs text-error-300">{message.error}</p>
        )}
      </div>
    </div>
  );
}
