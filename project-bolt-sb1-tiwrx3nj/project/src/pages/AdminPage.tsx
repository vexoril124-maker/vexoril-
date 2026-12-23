import { useEffect, useState } from 'react';
import { Loader2, Save, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { formatIDR } from '@/lib/saas';
import { ErrorNote } from '@/components/Feedback';

interface AdminStats {
  totalUsers: number;
  activePremium: number;
  revenue: number;
  pendingPayments: number;
  imagesToday: number;
  chatsToday: number;
}

const CONFIG_KEYS = [
  { key: 'image_model', label: 'Model gambar (OpenRouter)' },
  { key: 'image_daily_quota_free', label: 'Kuota gambar harian — Free' },
  { key: 'image_daily_quota_premium', label: 'Kuota gambar harian — Premium' },
  { key: 'chat_daily_quota_free', label: 'Kuota chat harian — Free' },
  { key: 'chat_daily_quota_premium', label: 'Kuota chat harian — Premium' },
];

export function AdminPage() {
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [config, setConfig] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('is_admin');
      setIsAdmin(error ? false : Boolean(data));
    })();
  }, [user?.id]);

  useEffect(() => {
    if (!isAdmin) return;
    (async () => {
      const [
        usersRes, premiumRes, paidRes, pendingRes, imgTodayRes, chatTodayRes, cfgRes,
      ] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('subscriptions').select('id', { count: 'exact', head: true }).neq('plan', 'free').eq('status', 'active'),
        supabase.from('payments').select('amount').eq('status', 'paid'),
        supabase.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('usage_limits').select('image_requests').gte('day', new Date().toISOString().slice(0, 10)),
        supabase.from('usage_limits').select('chat_requests').gte('day', new Date().toISOString().slice(0, 10)),
        supabase.from('app_config').select('key, value'),
      ]);
      interface PaidRow { amount: number }
      interface UsageRow { image_requests?: number; chat_requests?: number }
      const revenue = (paidRes.data as PaidRow[] | null ?? []).reduce((s: number, p: PaidRow) => s + (Number(p.amount) || 0), 0);
      const imgToday = (imgTodayRes.data as UsageRow[] | null ?? []).reduce((s: number, r: UsageRow) => s + (Number(r.image_requests) || 0), 0);
      const chatToday = (chatTodayRes.data as UsageRow[] | null ?? []).reduce((s: number, r: UsageRow) => s + (Number(r.chat_requests) || 0), 0);
      setStats({
        totalUsers: usersRes.count ?? 0,
        activePremium: premiumRes.count ?? 0,
        revenue,
        pendingPayments: pendingRes.count ?? 0,
        imagesToday: imgToday,
        chatsToday: chatToday,
      });
      const cfgMap: Record<string, string> = {};
      for (const row of cfgRes.data ?? []) {
        cfgMap[row.key] = typeof row.value === 'string' ? row.value.replace(/"/g, '') : JSON.stringify(row.value);
      }
      setConfig(cfgMap);
    })();
  }, [isAdmin]);

  const saveConfig = async () => {
    setSaving(true);
    for (const [key, raw] of Object.entries(config)) {
      const value: unknown = /^\d+$/.test(raw) ? parseInt(raw, 10) : raw;
      const { error } = await supabase
        .from('app_config')
        .upsert({ key, value });
      if (error) {
        toast(`Gagal menyimpan ${key}`, 'error');
      }
    }
    setSaving(false);
    toast('Konfigurasi tersimpan', 'success');
  };

  if (isAdmin === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 size={24} className="animate-spin text-accent-300" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <ErrorNote message="Halaman ini hanya untuk admin." />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-white md:text-3xl">
        <ShieldCheck size={24} className="text-accent-300" /> Admin Dashboard
      </h1>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { label: 'Total pengguna', value: stats?.totalUsers ?? '—' },
          { label: 'Premium aktif', value: stats?.activePremium ?? '—' },
          { label: 'Pendapatan (paid)', value: stats ? formatIDR(stats.revenue) : '—' },
          { label: 'Pembayaran tertunda', value: stats?.pendingPayments ?? '—' },
          { label: 'Gambar hari ini', value: stats?.imagesToday ?? '—' },
          { label: 'Chat hari ini', value: stats?.chatsToday ?? '—' },
        ].map((c) => (
          <div key={c.label} className="glass rounded-2xl p-5 animate-fade-up">
            <p className="text-xs uppercase tracking-wider text-ink-500">{c.label}</p>
            <p className="mt-2 font-display text-2xl font-bold text-white">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 glass rounded-2xl p-5 animate-fade-up">
        <h2 className="mb-4 font-display text-base font-semibold text-white">Konfigurasi sistem</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {CONFIG_KEYS.map(({ key, label }) => (
            <div key={key}>
              <label htmlFor={`cfg-${key}`} className="mb-1.5 block text-xs text-ink-300">{label}</label>
              <input
                id={`cfg-${key}`}
                value={config[key] ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, [key]: e.target.value }))}
                className="input-dark"
              />
            </div>
          ))}
        </div>
        <button onClick={saveConfig} disabled={saving} className="btn-primary mt-4">
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Simpan konfigurasi
        </button>
      </div>
    </div>
  );
}
