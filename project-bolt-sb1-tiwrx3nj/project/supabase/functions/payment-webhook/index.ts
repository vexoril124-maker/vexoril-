const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Constant-time-ish string comparison
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const serverKey = Deno.env.get("MIDTRANS_SERVER_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!serverKey || !supabaseUrl || !serviceKey) {
    return json({ error: "Not configured" }, 503);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // Midtrans sends either notification v1 (signature_key) or v2 body
  const orderId = String(payload.order_id ?? "");
  const statusCode = String(payload.status_code ?? "");
  const grossAmount = String(payload.gross_amount ?? "");
  const signatureKey = String(payload.signature_key ?? "");
  const transactionStatus = String(payload.transaction_status ?? "");
  const fraudStatus = String(payload.fraud_status ?? "accept");
  const paymentType = payload.payment_type ? String(payload.payment_type) : null;

  if (!orderId || !signatureKey) {
    return json({ error: "Missing fields" }, 400);
  }

  const expected = base64UrlEncodeSafe(
    `${orderId}${statusCode}${grossAmount}${serverKey}`,
  );
  if (!safeEqual(signatureKey, expected)) {
    return json({ error: "Invalid signature" }, 401);
  }

  try {
    const { createClient } = await import("npm:@supabase/supabase-js@2.57.4");
    const admin = createClient(supabaseUrl, serviceKey);

    // Idempotency: check current status first
    const { data: existing } = await admin
      .from("payments")
      .select("id, status, user_id, plan, amount")
      .eq("order_id", orderId)
      .maybeSingle();
    if (!existing) {
      return json({ error: "Unknown order" }, 404);
    }

    const isSettled =
      (transactionStatus === "capture" && fraudStatus === "accept") ||
      transactionStatus === "settlement";

    if (isSettled && existing.status !== "paid") {
      const { error: redeemErr } = await admin.rpc("redeem_payment", {
        p_order_id: orderId,
        p_payment_type: paymentType,
        p_payload: payload,
      });
      if (redeemErr) {
        return json({ error: "Redeem failed" }, 500);
      }
      return json({ ok: true, action: "redeemed" });
    }

    if (["expire", "cancel", "deny"].includes(transactionStatus)) {
      const newStatus =
        transactionStatus === "expire"
          ? "expired"
          : transactionStatus === "cancel"
            ? "failed"
            : "failed";
      await admin
        .from("payments")
        .update({ status: newStatus, payload })
        .eq("order_id", orderId);
      await admin
        .from("transactions")
        .update({ status: newStatus })
        .eq("order_id", orderId);
      return json({ ok: true, action: newStatus });
    }

    // pending / anything else: just store payload
    await admin.from("payments").update({ payload }).eq("order_id", orderId);
    return json({ ok: true, action: "ignored" });
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      500,
    );
  }
});

function base64UrlEncodeSafe(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
