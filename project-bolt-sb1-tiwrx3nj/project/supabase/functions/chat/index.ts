const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

type ChatMessage = { role: string; content: string };

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

  let userId: string | null = null;
  if (supabaseUrl && anonKey && authHeader.startsWith("Bearer ")) {
    try {
      const { createClient } = await import("npm:@supabase/supabase-js@2.57.4");
      const supabase = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data } = await supabase.auth.getUser();
      userId = data.user?.id ?? null;
    } catch {
      userId = null;
    }
  }
  if (!userId) {
    return json({ error: "Unauthorized" }, 401);
  }

  const apiKey = Deno.env.get("OPENROUTER_API_KEY");
  if (!apiKey) {
    return json(
      { error: "The AI provider key (OPENROUTER_API_KEY) is not configured yet." },
      503,
    );
  }

  let body: { model?: string; messages?: ChatMessage[]; stream?: boolean };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const model = typeof body.model === "string" ? body.model.trim() : "";
  const messages = Array.isArray(body.messages) ? body.messages : null;
  if (!model || model.length > 200) {
    return json({ error: "A valid model is required" }, 400);
  }
  if (
    !messages ||
    messages.length === 0 ||
    messages.length > 200 ||
    messages.some(
      (m) =>
        !m ||
        typeof m.content !== "string" ||
        m.content.length > 100_000 ||
        !["user", "assistant", "system"].includes(m.role),
    )
  ) {
    return json({ error: "Invalid messages" }, 400);
  }

  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://vexoril.ai",
        "X-Title": "VEXORIL AI",
      },
      body: JSON.stringify({ model, messages, stream: body.stream === true }),
    });

    if (!upstream.ok || !upstream.body) {
      let detail = `Upstream error (${upstream.status})`;
      try {
        const errBody = await upstream.json();
        if (errBody?.error?.message) detail = errBody.error.message;
      } catch {
        /* keep default detail */
      }
      return json(
        { error: detail, status: upstream.status },
        upstream.status === 429 ? 429 : 502,
      );
    }

    if (body.stream === true) {
      return new Response(upstream.body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    const data = await upstream.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      500,
    );
  }
});
