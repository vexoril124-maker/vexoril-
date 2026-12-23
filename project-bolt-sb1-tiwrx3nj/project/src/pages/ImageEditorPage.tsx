import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Loader2,
  Maximize2,
  Paintbrush,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { ErrorNote } from '@/components/Feedback';

type Operation = 'ai_edit' | 'remove_bg' | 'remove_object' | 'enhance' | 'upscale';

interface EditRow {
  id: string;
  operation: Operation;
  input_path: string;
  output_path: string | null;
  prompt: string | null;
  status: 'pending' | 'done' | 'failed';
  error: string | null;
  created_at: string;
}

const TOOLS: { op: Operation; label: string; icon: typeof Wand2; desc: string; needsPrompt: boolean; needsMask: boolean }[] = [
  { op: 'ai_edit', label: 'AI Edit', icon: Wand2, desc: 'Ubah gambar dengan perintah teks', needsPrompt: true, needsMask: false },
  { op: 'remove_bg', label: 'Hapus Background', icon: Eraser, desc: 'Latar belakang jadi transparan', needsPrompt: false, needsMask: false },
  { op: 'remove_object', label: 'Hapus Objek', icon: Paintbrush, desc: 'Bersihkan area dengan kuas', needsPrompt: false, needsMask: true },
  { op: 'enhance', label: 'Enhance', icon: Sparkles, desc: 'Pertajam & perbaiki kualitas', needsPrompt: false, needsMask: false },
  { op: 'upscale', label: 'Upscale 2x', icon: Maximize2, desc: 'Perbesar resolusi', needsPrompt: false, needsMask: false },
];

export function ImageEditorPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [originalPath, setOriginalPath] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultPath, setResultPath] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [activeTool, setActiveTool] = useState<Operation>('ai_edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [history, setHistory] = useState<EditRow[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [sliderPos, setSliderPos] = useState(50);

  // mask canvas state
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const [brushSize, setBrushSize] = useState(30);
  const [maskApplied, setMaskApplied] = useState(false);
  const drawingRef = useRef(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const loadHistory = useCallback(async () => {
    const { data } = await supabase
      .from('image_edits')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(24);
    setHistory(data ?? []);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const signedUrl = useCallback(async (path: string): Promise<string | null> => {
    const { data } = await supabase.storage.from('image-edits').createSignedUrl(path, 60 * 60);
    return data?.signedUrl ?? null;
  }, []);

  const handleUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast('Hanya file gambar (PNG, JPG, WebP) yang didukung.', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('Ukuran gambar maksimal 8 MB.', 'error');
      return;
    }
    setUploading(true);
    setError(null);
    const path = `${user!.id}/${crypto.randomUUID()}.png`;
    const { error: upErr } = await supabase.storage
      .from('image-edits')
      .upload(path, file, { contentType: file.type });
    setUploading(false);
    if (upErr) {
      toast('Gagal mengunggah gambar.', 'error');
      return;
    }
    const url = await signedUrl(path);
    setOriginalPath(path);
    setOriginalUrl(url);
    setResultUrl(null);
    setResultPath(null);
    setMaskApplied(false);
    setCompareMode(false);
  };

  // Draw uploaded image onto the mask canvas backdrop
  useEffect(() => {
    if (!originalUrl || !imgRef.current) return;
    const img = imgRef.current;
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const setup = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    };
    if (img.complete) setup();
    else img.onload = setup;
  }, [originalUrl]);

  const canvasPoint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = maskCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const paintMask = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || activeTool !== 'remove_object') return;
    const ctx = maskCanvasRef.current!.getContext('2d')!;
    const { x, y } = canvasPoint(e);
    ctx.fillStyle = 'rgba(255, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.arc(x, y, brushSize, 0, Math.PI * 2);
    ctx.fill();
    setMaskApplied(true);
  };

  const clearMask = () => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    setMaskApplied(false);
  };

  const runTool = async (op: Operation) => {
    if (!originalPath) return;
    setError(null);
    setBusy(true);
    try {
      let body: Record<string, unknown> = { operation: op, inputPath: originalPath, prompt };

      if (op === 'remove_object') {
        if (!maskApplied) {
          toast('Kuas dulu area objek yang ingin dihapus.', 'info');
          setBusy(false);
          return;
        }
        const canvas = maskCanvasRef.current!;
        const maskDataUrl = canvas.toDataURL('image/png');
        body = { ...body, maskDataUrl };
      }

      const { functionAuthHeaders, functionsUrl } = await import('@/lib/supabase');
      const res = await fetch(functionsUrl('edit-image'), {
        method: 'POST',
        headers: await functionAuthHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (res.status === 503 && data?.providerMissing) {
        setError(data.error);
        return;
      }
      if (!res.ok || !data?.imageUrl) {
        setError(data?.error ?? 'Editing gagal. Coba lagi.');
        await loadHistory();
        return;
      }

      setResultUrl(data.imageUrl);
      setResultPath(data.outputPath);
      setCompareMode(true);
      clearMask();
      toast('Selesai! Lihat hasilnya.', 'success');
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setBusy(false);
    }
  };

  const useResultAsInput = async () => {
    if (!resultPath) return;
    setOriginalPath(resultPath);
    setOriginalUrl(resultUrl);
    setResultUrl(null);
    setResultPath(null);
    setCompareMode(false);
    toast('Hasil dipakai sebagai gambar dasar baru.', 'info');
  };

  const download = async () => {
    if (!resultUrl) return;
    try {
      const res = await fetch(resultUrl);
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `vexoril-edit-${Date.now()}.png`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      window.open(resultUrl, '_blank');
    }
  };

  const deleteHistoryItem = async (row: EditRow) => {
    await supabase.from('image_edits').delete().eq('id', row.id);
    setHistory((prev) => prev.filter((h) => h.id !== row.id));
  };

  const openHistoryItem = async (row: EditRow) => {
    const inUrl = await signedUrl(row.input_path);
    setOriginalPath(row.input_path);
    setOriginalUrl(inUrl);
    if (row.output_path) {
      const outUrl = await signedUrl(row.output_path);
      setResultPath(row.output_path);
      setResultUrl(outUrl);
      setCompareMode(true);
    } else {
      setResultPath(null);
      setResultUrl(null);
      setCompareMode(false);
    }
  };

  const activeToolInfo = TOOLS.find((t) => t.op === activeTool)!;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-2xl font-bold text-white md:text-3xl">AI Image Editor</h1>
      <p className="mt-2 text-sm text-ink-400">
        Unggah gambar lalu edit dengan AI: ubah gaya, hapus latar belakang, hapus objek, pertajam, atau perbesar.
      </p>

      {/* Upload */}
      <div className="mt-6 glass rounded-2xl p-5 animate-fade-up">
        <label
          htmlFor="editor-upload"
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/15 px-6 py-8 text-center transition hover:border-accent-400/50 hover:bg-white/5"
        >
          {uploading ? (
            <Loader2 size={22} className="animate-spin text-accent-300" />
          ) : (
            <Upload size={22} className="text-accent-300" />
          )}
          <span className="text-sm text-ink-200">
            {uploading ? 'Mengunggah…' : 'Klik untuk mengunggah gambar (PNG/JPG/WebP, maks 8 MB)'}
          </span>
          <input
            id="editor-upload"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {error && <div className="mt-4"><ErrorNote message={error} /></div>}

      {/* Tools */}
      {originalUrl && (
        <div className="mt-4 glass rounded-2xl p-5 animate-fade-up">
          <h2 className="mb-3 font-display text-sm font-semibold text-white">Pilih alat</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {TOOLS.map(({ op, label, icon: Icon, desc }) => (
              <button
                key={op}
                onClick={() => setActiveTool(op)}
                className={`rounded-xl border p-3 text-left transition ${
                  activeTool === op
                    ? 'border-accent-400/60 bg-accent-500/10'
                    : 'border-white/10 hover:border-white/20 hover:bg-white/5'
                }`}
              >
                <Icon size={16} className={activeTool === op ? 'text-accent-300' : 'text-ink-400'} />
                <p className="mt-1.5 text-xs font-semibold text-white">{label}</p>
                <p className="mt-0.5 text-[10px] leading-snug text-ink-500">{desc}</p>
              </button>
            ))}
          </div>

          {activeToolInfo.needsPrompt && (
            <div className="mt-4">
              <label htmlFor="edit-prompt" className="mb-1.5 block text-xs text-ink-300">
                Perintah edit (mis. "ubah jadi gaya lukisan cat air")
              </label>
              <input
                id="edit-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={500}
                className="input-dark"
                placeholder="Tulis perintah AI…"
              />
            </div>
          )}

          {activeToolInfo.needsMask && (
            <div className="mt-4 rounded-xl border border-white/10 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs text-ink-300">Kuas area objek pada gambar di bawah:</p>
                <label className="flex items-center gap-2 text-xs text-ink-400">
                  Ukuran
                  <input
                    type="range"
                    min={10}
                    max={80}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="accent-accent-400 w-28"
                  />
                </label>
                <button onClick={clearMask} className="btn-ghost text-xs">
                  <RefreshCw size={12} /> Bersihkan
                </button>
              </div>
            </div>
          )}

          <button
            onClick={() => runTool(activeTool)}
            disabled={busy || (activeToolInfo.needsPrompt && !prompt.trim())}
            className="btn-primary mt-4 w-full sm:w-auto"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
            {busy ? 'Memproses…' : `Jalankan ${activeToolInfo.label}`}
          </button>
        </div>
      )}

      {/* Canvas area */}
      {originalUrl && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="glass rounded-2xl p-4 animate-fade-up">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">
              {activeTool === 'remove_object' ? 'Gambar + kuas (kuas objek yang dihapus)' : 'Sebelum'}
            </p>
            <div className="relative overflow-hidden rounded-xl bg-ink-900">
              <img ref={imgRef} src={originalUrl} alt="Gambar sumber" className="block w-full" />
              {activeTool === 'remove_object' && (
                <canvas
                  ref={maskCanvasRef}
                  className="absolute inset-0 h-full w-full cursor-crosshair"
                  onMouseDown={(e) => {
                    drawingRef.current = true;
                    paintMask(e);
                  }}
                  onMouseMove={paintMask}
                  onMouseUp={() => (drawingRef.current = false)}
                  onMouseLeave={() => (drawingRef.current = false)}
                  onTouchStart={() => (drawingRef.current = true)}
                  onTouchMove={(e) => {
                    const touch = e.touches[0];
                    const canvas = maskCanvasRef.current!;
                    const rect = canvas.getBoundingClientRect();
                    const ctx = canvas.getContext('2d')!;
                    const x = ((touch.clientX - rect.left) / rect.width) * canvas.width;
                    const y = ((touch.clientY - rect.top) / rect.height) * canvas.height;
                    ctx.fillStyle = 'rgba(255, 0, 0, 0.55)';
                    ctx.beginPath();
                    ctx.arc(x, y, brushSize, 0, Math.PI * 2);
                    ctx.fill();
                    setMaskApplied(true);
                  }}
                  onTouchEnd={() => (drawingRef.current = false)}
                />
              )}
            </div>
          </div>

          <div className="glass rounded-2xl p-4 animate-fade-up">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Sesudah</p>
              {resultUrl && (
                <div className="flex gap-1">
                  <button
                    onClick={() => setCompareMode((c) => !c)}
                    className="btn-ghost text-[11px]"
                  >
                    {compareMode ? 'Hanya hasil' : 'Bandingkan'}
                  </button>
                  <button onClick={useResultAsInput} className="btn-ghost text-[11px]">
                    <RefreshCw size={12} /> Pakai sebagai dasar
                  </button>
                  <button onClick={download} className="btn-ghost text-[11px]">
                    <Download size={12} /> Unduh
                  </button>
                </div>
              )}
            </div>
            <div className="relative overflow-hidden rounded-xl bg-ink-900">
              {resultUrl ? (
                compareMode ? (
                  <div className="relative">
                    <img src={resultUrl} alt="Hasil" className="block w-full" />
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ width: `${sliderPos}%` }}
                    >
                      <img
                        src={originalUrl}
                        alt="Sebelum"
                        className="block h-full w-full object-cover"
                        style={{ width: `${(100 / sliderPos) * 100}%`, maxWidth: 'none' }}
                      />
                    </div>
                    <div
                      className="absolute inset-y-0 w-0.5 bg-accent-400"
                      style={{ left: `${sliderPos}%` }}
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPos}
                      onChange={(e) => setSliderPos(Number(e.target.value))}
                      className="absolute bottom-2 left-1/2 w-4/5 -translate-x-1/2 accent-accent-400"
                      aria-label="Geser perbandingan before/after"
                    />
                  </div>
                ) : (
                  <img src={resultUrl} alt="Hasil" className="block w-full" />
                )
              ) : (
                <div className="flex aspect-video items-center justify-center text-sm text-ink-500">
                  Hasil edit akan muncul di sini
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* History */}
      <h2 className="mb-3 mt-8 font-display text-base font-semibold text-white">Riwayat edit</h2>
      {history.length === 0 ? (
        <p className="text-sm text-ink-500">Belum ada riwayat.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {history.map((h) => (
            <div key={h.id} className="glass group rounded-2xl p-3 animate-fade-up">
              <p className="text-xs font-semibold text-white">
                {TOOLS.find((t) => t.op === h.operation)?.label ?? h.operation}
              </p>
              {h.prompt && <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-400">{h.prompt}</p>}
              <p className={`mt-1 text-[10px] font-semibold uppercase tracking-wider ${
                h.status === 'done' ? 'text-success-300' : h.status === 'failed' ? 'text-error-300' : 'text-warning-300'
              }`}>
                {h.status}
              </p>
              <div className="mt-2 flex gap-1">
                <button onClick={() => openHistoryItem(h)} className="btn-ghost !p-1.5 text-[11px]">
                  Buka
                </button>
                <button
                  onClick={() => deleteHistoryItem(h)}
                  className="btn-ghost !p-1.5 text-error-300 hover:bg-error-500/10"
                  aria-label="Hapus dari riwayat"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
