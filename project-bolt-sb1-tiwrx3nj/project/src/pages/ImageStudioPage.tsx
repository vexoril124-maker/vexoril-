import { useCallback, useEffect, useState } from 'react';
import { Download, ImageIcon, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { supabase, functionAuthHeaders, functionsUrl } from '@/lib/supabase';
import type { ImageGenRow } from '@/lib/saas';
import { useToast } from '@/lib/toast';
import { ErrorNote } from '@/components/Feedback';

const SIZES = [
  { value: '1:1', label: 'Persegi 1:1' },
  { value: '9:16', label: 'Potret 9:16' },
  { value: '16:9', label: 'Lanskap 16:9' },
];

export function ImageStudioPage() {
  const [prompt, setPrompt] = useState('');
  const [size, setSize] = useState('1:1');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ImageGenRow[]>([]);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const { toast } = useToast();

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    const { data } = await supabase
      .from('image_generations')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30);
    setHistory(data ?? []);
    setLoadingHistory(false);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const generate = async () => {
    if (!prompt.trim() || generating) return;
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch(functionsUrl('generate-image'), {
        method: 'POST',
        headers: await functionAuthHeaders(),
        body: JSON.stringify({ prompt: prompt.trim(), size }),
      });
      const data = await res.json();
      if (res.status === 429) {
        setUsage({ used: data.used ?? 0, limit: data.limit ?? 0 });
        setError(data.error);
        return;
      }
      if (!res.ok || !data?.imageUrl) {
        setError(data?.error ?? 'Gagal membuat gambar.');
        return;
      }
      setUsage({ used: data.usage.used, limit: data.usage.limit });
      toast('Gambar berhasil dibuat!', 'success');
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setGenerating(false);
    }
  };

  const download = async (url: string, id: string) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `vexoril-${id}.png`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      window.open(url, '_blank');
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-display text-2xl font-bold text-white md:text-3xl">Image Studio</h1>
      <p className="mt-2 text-sm text-ink-400">
        Ubah kata-kata menjadi gambar. Kuota harian berlaku; Premium mendapat kuota lebih besar.
      </p>

      <div className="mt-6 glass rounded-2xl p-5 animate-fade-up">
        <label htmlFor="img-prompt" className="mb-2 block text-sm font-medium text-ink-200">
          Deskripsi gambar
        </label>
        <textarea
          id="img-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          maxLength={1000}
          className="input-dark resize-none"
          placeholder="Contoh: kota futuristik saat senja, lampu neon ungu, gaya sinematik"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select value={size} onChange={(e) => setSize(e.target.value)} className="input-dark w-auto" aria-label="Ukuran gambar">
            {SIZES.map((s) => (
              <option key={s.value} value={s.value} className="bg-ink-900">
                {s.label}
              </option>
            ))}
          </select>
          <button onClick={generate} disabled={generating || !prompt.trim()} className="btn-primary">
            {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {generating ? 'Merender…' : 'Buat gambar'}
          </button>
          {usage && (
            <p className="text-xs text-ink-500">
              Kuota hari ini: {usage.used}/{usage.limit}
            </p>
          )}
        </div>
        {error && <div className="mt-3"><ErrorNote message={error} /></div>}
      </div>

      <h2 className="mb-3 mt-8 flex items-center gap-2 font-display text-base font-semibold text-white">
        <ImageIcon size={16} className="text-accent-300" /> Riwayat
        <button onClick={loadHistory} className="btn-ghost ml-auto" aria-label="Muat ulang riwayat">
          <RefreshCw size={14} />
        </button>
      </h2>

      {loadingHistory ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="glass aspect-square animate-pulse rounded-2xl" />
          ))}
        </div>
      ) : history.length === 0 ? (
        <div className="glass rounded-2xl px-4 py-12 text-center">
          <ImageIcon size={24} className="mx-auto mb-2 text-ink-500" />
          <p className="text-sm text-ink-400">Belum ada gambar. Buat yang pertama!</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {history.map((g) => (
            <div key={g.id} className="glass group overflow-hidden rounded-2xl animate-fade-up">
              <div className="relative aspect-square bg-ink-900">
                {g.status === 'done' && g.storage_url ? (
                  <img src={g.storage_url} alt={g.prompt} className="h-full w-full object-cover" loading="lazy" />
                ) : g.status === 'failed' ? (
                  <div className="flex h-full items-center justify-center p-4 text-center text-xs text-error-300">
                    Gagal: {g.error ?? 'unknown'}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <Loader2 size={24} className="animate-spin text-accent-300" />
                  </div>
                )}
              </div>
              <div className="p-3">
                <p className="line-clamp-2 min-h-[2.2rem] text-xs text-ink-300">{g.prompt}</p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-ink-500">
                    {g.size} · {new Date(g.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                  </span>
                  {g.status === 'done' && g.storage_url && (
                    <button
                      onClick={() => download(g.storage_url!, g.id.slice(0, 8))}
                      className="btn-ghost !p-1.5"
                      aria-label="Unduh gambar"
                    >
                      <Download size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
