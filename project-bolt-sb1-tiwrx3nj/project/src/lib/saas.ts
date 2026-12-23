import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type Plan = 'free' | 'premium_weekly' | 'premium_monthly' | 'premium_yearly';

export interface Subscription {
  plan: Plan;
  status: 'active' | 'expired' | 'canceled';
  period_end: string | null;
}

export interface PaymentRow {
  id: string;
  order_id: string;
  plan: string;
  amount: number;
  status: 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';
  payment_type: string | null;
  created_at: string;
}

export interface TransactionRow {
  id: string;
  order_id: string;
  description: string;
  amount: number;
  status: string;
  created_at: string;
}

export interface ImageGenRow {
  id: string;
  prompt: string;
  model: string;
  size: string;
  storage_url: string | null;
  status: 'pending' | 'done' | 'failed';
  error: string | null;
  created_at: string;
}

export interface UsageRow {
  day: string;
  chat_requests: number;
  image_requests: number;
  tts_requests: number;
  stt_requests: number;
}

export const PLAN_DETAILS: Record<
  Exclude<Plan, 'free'>,
  { label: string; price: number; days: number; tagline: string }
> = {
  premium_weekly: { label: 'Weekly', price: 15000, days: 7, tagline: 'Coba seminggu' },
  premium_monthly: { label: 'Monthly', price: 35000, days: 30, tagline: 'Paling populer' },
  premium_yearly: { label: 'Yearly', price: 299000, days: 365, tagline: 'Hemat 29%' },
};

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
}

export function useSubscription(userId: string | undefined) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    if (!userId) {
      setSubscription(null);
      setLoading(false);
      return;
    }
    const { data } = await supabase.from('subscriptions').select('plan, status, period_end').maybeSingle();
    setSubscription(
      data && data.status === 'active' && data.plan !== 'free' && (!data.period_end || new Date(data.period_end) > new Date())
        ? { plan: data.plan, status: 'active', period_end: data.period_end }
        : { plan: 'free', status: 'active', period_end: null },
    );
    setLoading(false);
  };

  useEffect(() => {
    refresh();
  }, [userId]);

  return { subscription, isPremium: subscription?.plan !== 'free', loading, refresh };
}
