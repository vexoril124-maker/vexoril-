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

const OPERATIONS = ["ai_edit", "remove_bg", "remove_object", "enhance", "upscale"] as const;
type Operation = (typeof OPERATIONS)[number];

async function readRequestBody(req: Request): Promise<Record<string, unknown>> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

// Run a Replicate model and wait for its output URL
async function runReplicate(
  token: string,
  model: string,
  input: Record<string, unknown>,
): Promise<string> {
  // If model has a version hash (owner/name:version), use the versioned endpoint
  const isVersioned = model.includes(":");
  const startUrl = isVersioned
    ? `https://api.replicate.com/v1/predictions`
    : `https://api.replicate.com/v1/models/${model}/predictions`;

  const startRes = await fetch(startUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "wait=55",
    },
    body: JSON.stringify(
      isVersioned
        ? { version: model.split(":")[1], input }
        : { input },
    ),
  });

  const startData = await startRes.json();
  if (!startRes.ok) {
    throw new Error(startData?.detail ?? `Replicate start failed (${startRes.status})`);
  }

  let prediction = startData;
  const pollDeadline = Date.now() + 60_000;
  while (
    prediction.status &&
    !["succeeded", "failed", "canceled"].includes(prediction.status) &&
    Date.now() < pollDeadline
  ) {
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(`https://api.replicate.com/v1/predictions/${prediction.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    prediction = await pollRes.json();
  }

  if (prediction.status !== "succeeded") {
    throw new Error(prediction.error ?? `Editing failed (${prediction.status ?? "no status"})`);
  }

  const output = prediction.output;
  if (typeof output === "string") return output;
  if (Array.isArray(output) && typeof output[0] === "string") return output[0];
  throw new Error("Model returned no image");
}

async function fetchImageAsDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to download edited image");
  const buf = new Uint8Array(await res.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
  return `data:image/png;base64,${btoa(binary)}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  // 1. Auth from the caller's JWT
  let userId: string | null = null;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (authHeader.startsWith("Bearer ")) {
    try {
      const { createClient } = await import("npm:@supabase/supabase-js@2.57.4");
      const sc = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data } = await sc.auth.getUser();
      userId = data.user?.id ?? null;
    } catch {
      userId = null;
    }
  }
  if (!userId) return json({ error: "Unauthorized" }, 401);

  const body = await readRequestBody(req);
  const operation = String(body.operation ?? "") as Operation;
  const inputPath = String(body.inputPath ?? "");
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 500) : "";

  if (!OPERATIONS.includes(operation)) return json({ error: "Invalid operation" }, 400);
  if (!inputPath.startsWith(`${userId}/`)) return json({ error: "Invalid input path" }, 403);
  if (operation === "ai_edit" && !prompt) return json({ error: "Prompt is required for AI edit" }, 400);

  // 2. Load the uploaded original from storage
  const admin = await import("npm:@supabase/supabase-js@2.57.4").then(({ createClient }) =>
    createClient(supabaseUrl, serviceKey),
  );

  const { data: inputBlob, error: dlErr } = await admin
    .storage
    .from("image-edits")
    .download(inputPath);
  if (dlErr || !inputBlob) return json({ error: "Could not load the uploaded image" }, 404);

  const inputBuf = new Uint8Array(await inputBlob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < inputBuf.length; i++) binary += String.fromCharCode(inputBuf[i]);
  const inputDataUrl = `data:image/png;base64,${btoa(binary)}`;

  // Record the edit attempt
  const { data: editRow, error: editErr } = await admin
    .from("image_edits")
    .insert({
      user_id: userId,
      operation,
      input_path: inputPath,
      prompt: prompt || null,
      status: "pending",
      provider: "replicate",
    })
    .select()
    .single();
  if (editErr || !editRow) return json({ error: "Failed to record edit" }, 500);

  try {
    const token = Deno.env.get("REPLICATE_API_TOKEN");
    if (!token) {
      await admin.from("image_edits").update({ status: "failed", error: "Editing provider is not configured (REPLICATE_API_TOKEN missing)." }).eq("id", editRow.id);
      return json(
        {
          error: "Editing provider is not configured yet. Ask the admin to add the REPLICATE_API_TOKEN secret.",
          providerMissing: true,
        },
        503,
      );
    }

    let outputUrl: string;

    switch (operation) {
      case "ai_edit":
        outputUrl = await runReplicate(token, "zsxkib/flux-kontext-dev", {
          input_image: inputDataUrl,
          prompt,
          output_format: "png",
        });
        break;
      case "remove_bg":
        outputUrl = await runReplicate(token, "lucataco/remove-bg", {
          image: inputDataUrl,
        });
        break;
      case "remove_object":
        outputUrl = await runReplicate(token, "zsxkib/sam", {
          image: inputDataUrl,
          mask_prompt: prompt || "object to remove",
        });
        break;
      case "upscale":
        outputUrl = await runReplicate(token, "nightstream/real-esrgan", {
          image: inputDataUrl,
          scale: 2,
        });
        break;
      default: {
        // enhance — local sharpen/contrast boost via a simple luminance pass is not
        // feasible well in Deno; use Replicate clarity enhancement model
        outputUrl = await runReplicate(token, "nightstream/photo-enhancer", {
          image: inputDataUrl,
        });
      }
    }

    // 3. Download result and store into the user's own folder
    const resultDataUrl = await fetchImageAsDataUrl(outputUrl);
    const base64 = resultDataUrl.split(",")[1];
    const outBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const outputPath = `${userId}/${crypto.randomUUID()}.png`;

    const { error: upErr } = await admin.storage
      .from("image-edits")
      .upload(outputPath, outBytes, { contentType: "image/png" });
    if (upErr) {
      await admin.from("image_edits").update({ status: "failed", error: "Failed to store result" }).eq("id", editRow.id);
      return json({ error: "Failed to store the edited image" }, 500);
    }

    await admin
      .from("image_edits")
      .update({ status: "done", output_path: outputPath })
      .eq("id", editRow.id);

    const { data: signed } = await admin.storage
      .from("image-edits")
      .createSignedUrl(outputPath, 60 * 60);

    return json({
      ok: true,
      editId: editRow.id,
      outputPath,
      imageUrl: signed?.signedUrl ?? null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unexpected error";
    await admin.from("image_edits").update({ status: "failed", error: msg }).eq("id", editRow.id);
    return json({ error: msg, editId: editRow.id }, 502);
  }
});
