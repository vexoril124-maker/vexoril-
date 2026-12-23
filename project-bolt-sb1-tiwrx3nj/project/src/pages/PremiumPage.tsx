import { useEffect, useRef, useState } from 'react';
import { Check, Crown, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { PLAN_DETAILS, formatIDR, useSubscription } from '@/lib/saas';
import { ErrorNote } from '@/components/Feedback';
import { useToast } from '@/lib/toast';

declare global {
  interface Window {
    // Midtrans Snap object injected by their script
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    snap?: any;
  }
}

type PlanKey = keyof typeof PLAN_DETAILS;

function loadSnapScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.snap) return resolve();
    const existing = document.getElementById('midtrans-snap');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      return;
    }
    const s = document.createElement('script');
    s.id = 'midtrans-snap';
    s.src = 'https://app.sandbox.midtrans.com/snap/snap.js';
    s.setAttribute('data-client-key', '');
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Gagal memuat modul pembayaran'));
    document.body.appendChild(s);
  });
}

export function PremiumPage() {
  const { user } = useAuth();
  const { subscription, refresh } = useSubscription(user?.id);
  const [selected, setSelected] = useState<PlanKey>('premium_monthly');
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
  }, []);

  const handlePay = async () => {
    setError(null);
    setPaying(true);
    try {
      const { functionAuthHeaders, functionsUrl } = await import('@/lib/supabase');
      const res = await fetch(functionsUrl('create-payment'), {
        method: 'POST',
        headers: await functionAuthHeaders(),
        body: JSON.stringify({ plan: selected }),
      });
      const data = await res.json();
      if (!res.ok || !data?.token) {
        setError(data?.error ?? 'Gagal membuat transaksi. Coba lagi.');
        setPaying(false);
        return;
      }

      await loadSnapScript();
      window.snap.pay(data.token, {
        onSuccess: async () => {
          toast('Pembayaran berhasil! Premium aktif.', 'success');
          await refresh();
          setPaying(false);
        },
        onPending: () => {
          toast('Pembayaran tertunda. Selesaikan pembayaran QRIS/e-wallet Anda.', 'info');
          setPaying(false);
          pollSubscription();
        },
        onError: () => {
          setError('Pembayaran gagal. Silakan coba lagi.');
          setPaying(false);
        },
        onClose: () => {
          setPaying(false);
          pollSubscription();
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
      setPaying(false);
    }
  };

  // While pending, poll subscription every 5s for 3 minutes (webhook may land any moment)
  const pollSubscription = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    let tries = 0;
    pollRef.current = setInterval(async () => {
      tries++;
      const { data } = await (await import('@/lib/supabase')).supabase
        .from('subscriptions')
        .select('plan')
        .maybeSingle();
      if (data && data.plan !== 'free') {
        if (pollRef.current) clearInterval(pollRef.current);
        await refresh();
        toast('Premium Anda sudah aktif!', 'success');
      } else if (tries > 36) {
        if (pollRef.current) clearInterval(pollRef.current);
      }
    }, 5000);
  };

  const isPremium = subscription && subscription.plan !== 'free';

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="animate-fade-up">
        <p className="inline-flex items-center gap-2 rounded-full border border-accent-500/30 bg-accent-500/10 px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-accent-300">
          <Crown size={12} /> Premium
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-white md:text-4xl">
          Beyond Intelligence, <span className="bg-gradient-to-r from-accent-300 to-primary-300 bg-clip-text text-transparent">Beyond Limits.</span>
        </h1>
        <p className="mt-2 max-w-xl text-sm text-ink-400">
          Buka seluruh potensi Vexoril AI: kuota lebih besar, generator gambar, dan fitur prioritas.
        </p>
      </div>

      {isPremium && (
        <div className="mt-6 flex items-center gap-3 rounded-2xl border border-success-500/30 bg-success-500/10 px-5 py-4 text-sm text-success-100 animate-fade-up">
          <Check size={18} className="text-success-300" />
          <div>
            <p className="font-semibold text-success-300">Langganan Premium aktif</p>
            {subscription?.period_end && (
              <p className="text-success-100/80">
                Berlaku hingga {new Date(subscription.period_end).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {(Object.keys(PLAN_DETAILS) as PlanKey[]).map((key) => {
          const plan = PLAN_DETAILS[key];
          const active = selected === key;
          return (
            <button
              key={key}
              onClick={() => setSelected(key)}
              className={`relative rounded-2xl border p-6 text-left transition ${
                active
                  ? 'border-accent-400/60 bg-gradient-to-b from-accent-600/15 to-primary-600/5 shadow-glow-accent'
                  : 'glass hover:border-white/20'
              }`}
            >
              {key === 'premium_monthly' && (
                <span className="absolute -top-2 right-4 rounded-full bg-gradient-to-r from-accent-600 to-primary-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  Populer
                </span>
              )}
              <p className="font-display text-sm font-semibold uppercase tracking-wider text-accent-300">
                {plan.label}
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-white">{formatIDR(plan.price)}</p>
              <p className="mt-1 text-xs text-ink-400">/ {plan.days} hari</p>
              <p className="mt-2 text-xs text-ink-500">{plan.tagline}</p>
              <div className={`mt-4 h-1 w-full rounded-full ${active ? 'bg-gradient-to-r from-accent-500 to-primary-500' : 'bg-white/10'}`} />
            </button>
          );
        })}
      </div>

      <div className="mt-6 glass rounded-2xl p-6 animate-fade-up">
        <h2 className="font-display text-base font-semibold text-white">Yang Anda dapatkan</h2>
        <ul className="mt-4 grid gap-2 text-sm text-ink-200 sm:grid-cols-2">
          {[
            'Kuota chat jauh lebih besar setiap hari',
            'Kuota generator gambar hingga 100/hari',
            'Semua model AI terbuka',
            'Text-to-speech & speech-to-text tanpa batas ketat',
            'Dukungan prioritas',
            'Pembayaran sekali, aktif otomatis',
          ].map((f) => (
            <li key={f} className="flex items-start gap-2">
              <Check size={15} className="mt-0.5 shrink-0 text-accent-300" /> {f}
            </li>
          ))}
        </ul>
      </div>

      {error && <div className="mt-4"><ErrorNote message={error} /></div>}

      <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <button onClick={handlePay} disabled={paying} className="btn-primary">
          {paying ? <Loader2 size={16} className="animate-spin" /> : <Crown size={16} />}
          {isPremium ? 'Perpanjang / Upgrade' : 'Berlangganan sekarang'} — {formatIDR(PLAN_DETAILS[selected].price)}
        </button>
        <p className="flex items-center gap-1.5 text-xs text-ink-500">
          <ShieldCheck size={13} className="text-success-300" />
          Pembayaran aman via Midtrans (QRIS, GoPay, DANA, OVO, Virtual Account)
        </p>
      </div>
    </div>
  );
}
