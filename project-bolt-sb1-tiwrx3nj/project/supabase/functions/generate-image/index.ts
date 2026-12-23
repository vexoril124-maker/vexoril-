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

type QuotaColumn = "chat_requests" | "image_requests" | "tts_requests" | "stt_requests";

async function authedClient(req: Request) {
  const authHeader = req.headers.get("Authorization") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!authHeader.startsWith("Bearer ")) return { user: null, client: null };
  try {
    const { createClient } = await import("npm:@supabase/supabase-js@2.57.4");
    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { user: null, client: null };
    return { user: data.user, client: supabase };
  } catch {
    return { user: null, client: null };
  }
}

// Bumps the daily counter and returns whether the request is allowed
/* eslint-disable @typescript-eslint/no-explicit-any */
async function checkQuota(
  admin: any,
  userId: string,
  column: QuotaColumn,
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const { data: sub } = await admin
    .from("subscriptions")
    .select("plan, status, period_end")
    .eq("user_id", userId)
    .maybeSingle();

  const isPremium =
    sub?.status === "active" &&
    sub?.plan !== "free" &&
    (!sub?.period_end || new Date(sub.period_end) > new Date());

  const feature = column.replace("_requests", "");
  const { data: cfgFree } = await admin
    .from("app_config")
    .select("value")
    .eq("key", `${feature}_daily_quota_free`)
    .maybeSingle();
  const { data: cfgPrem } = await admin
    .from("app_config")
    .select("value")
    .eq("key", `${feature}_daily_quota_premium`)
    .maybeSingle();

  const limit = isPremium
    ? (typeof cfgPrem?.value === "number" ? cfgPrem.value : 1000)
    : (typeof cfgFree?.value === "number" ? cfgFree.value : 25);

  // atomic upsert-and-increment
  const { data: bumped, error } = await admin.rpc("bump_usage", {
    p_user_id: userId,
    p_column: column,
  });
  if (error) {
    return { allowed: false, used: 0, limit };
  }
  const used = Number(bumped ?? 0);
  return { allowed: used <= limit, used, limit };
}

// Poll a Replicate prediction until it reaches a terminal state
async function waitForPrediction(
  token: string,
  predictionUrl: string,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 90_000;
  let prediction: Record<string, unknown> = {};
  while (Date.now() < deadline) {
    const res = await fetch(predictionUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    prediction = await res.json();
    const status = String(prediction.status ?? "");
    if (["succeeded", "failed", "canceled"].includes(status)) {
      return prediction;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return { ...prediction, status: "failed", error: "Timed out while generating the image" };
}

function extractOutputUrl(prediction: Record<string, unknown>): string | null {
  const output = prediction.output;
  if (typeof output === "string") return output;
  if (Array.isArray(output) && typeof output[0] === "string") return output[0] as string;
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const { user, client } = await authedClient(req);
  if (!user || !client) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const admin = await import("npm:@supabase/supabase-js@2.57.4").then(({ createClient }) =>
    createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""),
  );

  let body: { prompt?: string; size?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const prompt = (body.prompt ?? "").trim();
  if (!prompt || prompt.length > 1000) {
    return json({ error: "Prompt must be 1–1000 characters" }, 400);
  }
  // aspect ratios supported by flux-schnell
  const allowedSizes = ["1:1", "9:16", "16:9"];
  const aspect = allowedSizes.includes(body.size ?? "") ? body.size! : "1:1";

  // Quota check
  const quota = await checkQuota(admin, user.id, "image_requests");
  if (!quota.allowed) {
    return json(
      {
        error: `Daily image quota reached (${quota.limit}/day). Upgrade to Premium for more generations.`,
        quotaExceeded: true,
        used: quota.used,
        limit: quota.limit,
      },
      429,
    );
  }

  const replicateToken = Deno.env.get("REPLICATE_API_TOKEN");
  if (!replicateToken) {
    return json({ error: "Image provider is not configured (REPLICATE_API_TOKEN missing)." }, 503);
  }

  // Record pending row; model is fixed to the official Replicate TTI model
  const imageModel = "black-forest-labs/flux-schnell";
  const { data: genRow, error: genErr } = await admin
    .from("image_generations")
    .insert({
      user_id: user.id,
      prompt,
      model: imageModel,
      size: aspect,
      status: "pending",
    })
    .select()
    .single();
  if (genErr || !genRow) {
    return json({ error: "Failed to record generation" }, 500);
  }

  try {
    // Start prediction via the official model endpoint (no version hash needed)
    const startRes = await fetch(
      `https://api.replicate.com/v1/models/${imageModel}/predictions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${replicateToken}`,
          "Content-Type": "application/json",
          Prefer: "wait=30",
        },
        body: JSON.stringify({
          input: {
            prompt,
            aspect_ratio: aspect,
            output_format: "png",
            output_quality: 90,
            disable_safety_checker: false,
          },
        }),
      },
    );

    const startData = await startRes.json();
    if (!startRes.ok) {
      const errMsg = startData?.detail ?? `Replicate request failed (${startRes.status})`;
      await admin
        .from("image_generations")
        .update({ status: "failed", error: errMsg })
        .eq("id", genRow.id);
      return json({ error: errMsg, generationId: genRow.id }, 502);
    }

    // Wait through starting/processing → succeeded|failed
    const prediction = startData?.get
      ? startData
      : await waitForPrediction(replicateToken, `https://api.replicate.com/v1/predictions/${startData.id}`);
    const finalStatus = String(prediction?.status ?? "");
    const outputUrl = extractOutputUrl(prediction ?? {});

    if (finalStatus !== "succeeded" || !outputUrl) {
      const errMsg =
        (prediction?.error as string) ?? `Generation did not succeed (${finalStatus || "no status"})`;
      await admin
        .from("image_generations")
        .update({ status: "failed", error: errMsg })
        .eq("id", genRow.id);
      return json({ error: errMsg, generationId: genRow.id }, 502);
    }

    await admin
      .from("image_generations")
      .update({ status: "done", storage_url: outputUrl })
      .eq("id", genRow.id);

    return json({
      ok: true,
      generationId: genRow.id,
      imageUrl: outputUrl,
      usage: { used: quota.used, limit: quota.limit },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unexpected error";
    await admin
      .from("image_generations")
      .update({ status: "failed", error: msg })
      .eq("id", genRow.id);
    return json({ error: msg, generationId: genRow.id }, 500);
  }
});
