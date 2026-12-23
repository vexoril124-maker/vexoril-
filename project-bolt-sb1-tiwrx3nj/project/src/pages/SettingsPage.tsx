import { useEffect, useState } from 'react';
import { Crown, Loader2, Save } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { formatIDR, useSubscription } from '@/lib/saas';
import type { TransactionRow } from '@/lib/saas';
import { useToast } from '@/lib/toast';

export function SettingsPage() {
  const { user, profile, refreshProfile } = useAuth();
  const { subscription } = useSubscription(user?.id);
  const [fullName, setFullName] = useState('');
  const [saving, setSaving] = useState(false);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [loadingTx, setLoadingTx] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
  }, [profile?.full_name]);

  useEffect(() => {
    (async () => {
      setLoadingTx(true);
      const { data } = await supabase
        .from('transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);
      setTransactions(data ?? []);
      setLoadingTx(false);
    })();
  }, [user?.id]);

  const save = async () => {
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: fullName.trim().slice(0, 80) })
      .eq('id', user?.id);
    setSaving(false);
    if (error) {
      toast('Gagal menyimpan profil', 'error');
    } else {
      await refreshProfile();
      toast('Profil tersimpan', 'success');
    }
  };

  const isPremium = subscription && subscription.plan !== 'free';

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="font-display text-2xl font-bold text-white md:text-3xl">Pengaturan Akun</h1>

      <div className="mt-6 glass rounded-2xl p-5 animate-fade-up">
        <h2 className="mb-4 font-display text-base font-semibold text-white">Profil</h2>
        <div className="space-y-4">
          <div>
            <label htmlFor="full-name" className="mb-1.5 block text-sm text-ink-300">Nama lengkap</label>
            <input id="full-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-dark" maxLength={80} />
          </div>
          <div>
            <label className="mb-1.5 block text-sm text-ink-300">Email</label>
            <input value={user?.email ?? ''} disabled className="input-dark opacity-60" />
          </div>
          <button onClick={save} disabled={saving} className="btn-primary">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Simpan
          </button>
        </div>
      </div>

      <div className="mt-4 glass rounded-2xl p-5 animate-fade-up">
        <h2 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-white">
          <Crown size={15} className="text-accent-300" /> Langganan
        </h2>
        {isPremium ? (
          <div>
            <p className="text-sm text-white">
              Status: <span className="font-semibold text-accent-300">Premium aktif</span>
            </p>
            {subscription?.period_end && (
              <p className="mt-1 text-xs text-ink-400">
                Berlaku hingga {new Date(subscription.period_end).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-300">Status: <span className="font-semibold text-ink-400">Gratis</span></p>
            <Link to="/app/premium" className="btn-primary">
              <Crown size={15} /> Upgrade Premium
            </Link>
          </div>
        )}
      </div>

      <div className="mt-4 glass rounded-2xl p-5 animate-fade-up">
        <h2 className="mb-4 font-display text-base font-semibold text-white">Riwayat transaksi</h2>
        {loadingTx ? (
          <div className="space-y-2">
            {[0, 1].map((i) => <div key={i} className="h-10 rounded-lg bg-white/5" />)}
          </div>
        ) : transactions.length === 0 ? (
          <p className="text-sm text-ink-500">Belum ada transaksi.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {transactions.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-white">{t.description}</p>
                  <p className="text-xs text-ink-500">
                    {new Date(t.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {t.order_id}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-white">{formatIDR(t.amount)}</p>
                  <p className={`text-[10px] font-semibold uppercase tracking-wider ${
                    t.status === 'paid' ? 'text-success-300' : t.status === 'pending' ? 'text-warning-300' : 'text-error-300'
                  }`}>
                    {t.status}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
