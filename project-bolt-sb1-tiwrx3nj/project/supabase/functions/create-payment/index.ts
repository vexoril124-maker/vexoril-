const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const PLANS: Record<string, { amount: number; days: number; label: string }> = {
  premium_weekly: { amount: 15000, days: 7, label: "Weekly" },
  premium_monthly: { amount: 35000, days: 30, label: "Monthly" },
  premium_yearly: { amount: 299000, days: 365, label: "Yearly" },
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Midtrans Snap footer striping — helper kept for future non-Snap integrations

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

  let userId: string | null = null;
  let userEmail = "";
  if (supabaseUrl && anonKey && authHeader.startsWith("Bearer ")) {
    try {
      const { createClient } = await import("npm:@supabase/supabase-js@2.57.4");
      const supabase = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data } = await supabase.auth.getUser();
      userId = data.user?.id ?? null;
      userEmail = data.user?.email ?? "";
    } catch {
      userId = null;
    }
  }
  if (!userId) return json({ error: "Unauthorized" }, 401);

  const snapSecret = Deno.env.get("MIDTRANS_SERVER_KEY");
  if (!snapSecret) {
    return json({ error: "Payment gateway is not configured yet." }, 503);
  }

  let body: { plan?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const plan = typeof body.plan === "string" ? body.plan : "";
  const planInfo = PLANS[plan];
  if (!planInfo) return json({ error: "Invalid plan" }, 400);

  const orderId = `VXR-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

  try {
    const { createClient } = await import("npm:@supabase/supabase-js@2.57.4");
    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    const { error: payErr } = await admin.from("payments").insert({
      user_id: userId,
      order_id: orderId,
      plan,
      amount: planInfo.amount,
      status: "pending",
      gateway: "midtrans",
    });
    if (payErr) return json({ error: "Failed to record payment" }, 500);

    const snapUrl = snapSecret.startsWith("SB-")
      ? "https://app.sandbox.midtrans.com/snap/v1/transactions"
      : "https://app.midtrans.com/snap/v1/transactions";

    const res = await fetch(snapUrl, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${snapSecret}:`)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: orderId,
          gross_amount: planInfo.amount,
        },
        item_details: [
          {
            id: plan,
            price: planInfo.amount,
            quantity: 1,
            name: `Vexoril AI Premium ${planInfo.label}`,
          },
        ],
        customer_details: userEmail ? { email: userEmail } : undefined,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data?.token || !data?.redirect_url) {
      const detail = data?.error_messages?.join(", ") ?? `Snap error (${res.status})`;
      await admin.from("payments").update({ status: "failed" }).eq("order_id", orderId);
      return json({ error: detail }, 502);
    }

    return json({
      orderId,
      token: data.token,
      redirectUrl: data.redirectUrl,
    });
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      500,
    );
  }
});
