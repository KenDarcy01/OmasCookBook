// Oma's Cookbook: makes an appetising photo of the finished dish from the recipe itself.
// Claude (Haiku: a short writing job) reads the recipe and writes a food-photography brief; Google's
// Gemini image model ("Nano Banana") paints it. The picture is saved in the cookbook's own photo folder
// (oma-photos/generated/) and its path returned, so the app can show it and Oma can keep it or try again.
// With a slug (a saved recipe that has no photo yet), the picture is also put on that recipe here.
// Only signed-in family editors (public.oma_editors) may call it. Secrets: ANTHROPIC_API_KEY
// (+ ANTHROPIC_WORKSPACE_ID), GEMINI_API_KEY. Optional GEMINI_IMAGE_MODEL overrides the model.
// Each model call logs one "oma_ai_usage" JSON line (tokens + estimated cost); the CoachSmart nightly
// health report reads those lines from the function logs to show Oma AI spend per model.
import Anthropic from "npm:@anthropic-ai/sdk@1.3.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.3.0/helpers/beta/zod";
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { z } from "npm:zod@4.6.7";

const BUCKET = "oma-photos";
const DEFAULT_MODEL = "gemini-3.1-flash-image";
const BRIEF_MODEL = "claude-haiku-5-5";

// USD per million tokens [input, output]. Gemini image output tokens are $60/M (~$0.067 per 1K image).
const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.10, 0.50],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5-5": [4, 20],
  "gemini-3.1-flash-image": [0.50, 60],
};
function logUsage(kind: string, provider: string, model: string, input: number, output: number) {
  const p = PRICES[model];
  const cost = p ? (input * p[0] + output * p[1]) / 1e6 : null;
  console.log(JSON.stringify({ oma_ai_usage: { kind, provider, model, input_tokens: input, output_tokens: output, cost_usd: cost } }));
}

const Body = z.object({
  title: z.string().min(1).max(200),
  subtitle: z.string().max(400).nullable().optional(),
  category: z.string().max(60).nullable().optional(),
  season: z.string().max(60).nullable().optional(),
  ingredients: z.array(z.string().max(200)).max(60).default([]),
  steps: z.array(z.string().max(2000)).max(40).default([]),
  tip: z.string().max(1000).nullable().optional(),
  // Oma's wish for the picture, e.g. "on the blue willow plate" or "with custard". Optional.
  wish: z.string().max(400).nullable().optional(),
  // A saved recipe with no photo yet: the picture is put on it here, so it lands even if the app is closed
  // or reloaded before the answer gets back to it.
  slug: z.string().max(200).nullable().optional(),
});

const Brief = z.object({
  image_prompt: z.string().describe("The full prompt for the image model, 60-140 words, one paragraph"),
});

const SYSTEM = `You write briefs for a food photographer. The photo goes at the top of a recipe in Oma's family cookbook: Irish home baking: cakes, bakes and desserts.

From the recipe, work out exactly what the finished dish looks like: its shape, colour, texture, how it's cut or served, and what it's served in or on (a pie dish, a plate, a bowl, a cooling rack). Base it only on the ingredients and method given; don't add garnishes or sides the recipe doesn't suggest. A light, sensible touch from the recipe is fine (a jug of cream beside a tart that mentions it, a slice cut from a cake).

Write one prompt for an image model:
- A realistic, appetising, natural-light photograph of the finished dish, as a skilled home cook would make it. Homemade, not restaurant plating.
- Setting: a warm Irish farmhouse kitchen table (worn wood, linen, simple crockery), unless the recipe suggests otherwise.
- Camera: three-quarter angle or overhead, whichever shows the dish best; shallow depth of field; landscape framing with the dish centred and fully in frame.
- No people, hands, text, labels, logos or packaging.
If Oma made a wish for the picture, follow it where it makes sense.`;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

class PictureError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

let anthropic: Anthropic | null = null;

async function writeBrief(recipe: z.infer<typeof Body>): Promise<string> {
  const workspaceId = Deno.env.get("ANTHROPIC_WORKSPACE_ID")?.trim();
  anthropic ??= new Anthropic(workspaceId ? { defaultHeaders: { "anthropic-workspace-id": workspaceId } } : {});
  const lines = [
    `Dish: ${recipe.title}`,
    recipe.subtitle && `Description: ${recipe.subtitle}`,
    recipe.category && `Category: ${recipe.category}`,
    recipe.season && `Season: ${recipe.season}`,
    recipe.ingredients.length && `Ingredients:\n${recipe.ingredients.map((i) => `- ${i}`).join("\n")}`,
    recipe.steps.length && `Method:\n${recipe.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    recipe.tip && `Oma's tip: ${recipe.tip}`,
    recipe.wish && `Oma's wish for the picture: ${recipe.wish}`,
  ].filter(Boolean);
  try {
    // Haiku has no server-side fallback, so no fallbacks/betas here.
    const message = await anthropic.beta.messages.parse({
      model: BRIEF_MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: "low", format: betaZodOutputFormat(Brief) },
      messages: [{ role: "user", content: `<recipe>\n${lines.join("\n\n")}\n</recipe>` }],
    });
    logUsage("picture", "anthropic", message.model || BRIEF_MODEL, message.usage?.input_tokens ?? 0, message.usage?.output_tokens ?? 0);
    if (message.stop_reason === "refusal" || !message.parsed_output) throw new PictureError("I couldn't picture that one. Try again?", 422);
    return message.parsed_output.image_prompt;
  } catch (err) {
    if (err instanceof PictureError) throw err;
    console.error("claude", err);
    if (err instanceof Anthropic.RateLimitError) throw new PictureError("Lots of cooking going on. Try again in a minute.", 429);
    if (err instanceof Anthropic.BadRequestError && /usage limit/i.test(err.message)) {
      throw new PictureError("The recipe helper has used up its Claude allowance for now. Ask Ken to raise the limit in the Anthropic Console.", 503);
    }
    throw new PictureError("The picture maker had a hiccup. Please try again.");
  }
}

type GeminiPart = { text?: string; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };

/** Ask Gemini for one 4:3 photo of the dish. */
async function paint(prompt: string): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new PictureError("The picture maker isn't set up yet (missing Gemini API key).", 500);
  const model = Deno.env.get("GEMINI_IMAGE_MODEL")?.trim() || DEFAULT_MODEL;
  const contents = [{ parts: [{ text: prompt }] }];
  // Checked live on 2026-12-02: v1beta + imageConfig works for gemini-3.1-flash-image and returns a
  // ~1200x896 JPEG at 1K. The plain request (no imageConfig) is a fallback if a future model rejects it.
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const attempts = [
    { url, body: { contents, generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3", imageSize: "1K" } } } },
    { url, body: { contents, generationConfig: { responseModalities: ["TEXT", "IMAGE"] } } },
  ];
  let last = "";
  for (const a of attempts) {
    const res = await fetch(a.url, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify(a.body),
    });
    const text = await res.text();
    if (res.status === 400 || res.status === 404) {
      // The model didn't accept this request shape: try the next one.
      last = `${res.status} ${text.slice(0, 500)}`;
      console.warn("gemini attempt failed", a.url, last);
      if (/API key not valid|API_KEY_INVALID/i.test(text)) throw new PictureError("The picture maker isn't set up yet (the Gemini API key was rejected).", 500);
      continue;
    }
    if (res.status === 429) throw new PictureError("The picture maker is busy or out of allowance. Try again in a minute.", 429);
    if (res.status === 401 || res.status === 403) {
      console.error("gemini auth", res.status, text.slice(0, 500));
      throw new PictureError("The picture maker isn't set up yet (the Gemini API key was rejected).", 500);
    }
    if (!res.ok) {
      console.error("gemini", res.status, text.slice(0, 500));
      throw new PictureError("The picture maker had a hiccup. Please try again.");
    }
    const data = JSON.parse(text) as {
      candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    const um = data.usageMetadata ?? {};
    // Billed on success or not, so log before looking for the picture.
    logUsage("picture", "google", model, um.promptTokenCount ?? 0, (um.candidatesTokenCount ?? 0) + (um.thoughtsTokenCount ?? 0));
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    for (const p of parts) {
      const b64 = p.inlineData?.data ?? p.inline_data?.data;
      if (b64) {
        const mimeType = p.inlineData?.mimeType ?? p.inline_data?.mime_type ?? "image/png";
        return { bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), mimeType };
      }
    }
    console.error("gemini returned no image", data.candidates?.[0]?.finishReason, text.slice(0, 500));
    throw new PictureError("The picture maker didn't come back with a picture. Try again?");
  }
  console.error("gemini all attempts failed", last);
  throw new PictureError("The picture maker had a hiccup. Please try again.");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData } = await supabase.auth.getUser(authHeader.replace(/^Bearer\s+/i, ""));
  if (!userData?.user) return json({ error: "Please sign in first." }, 401);
  const { data: isEditor } = await supabase.rpc("oma_is_editor");
  if (!isEditor) return json({ error: "This account isn't on the family list yet. Ask Ken to add you." }, 403);

  // Daily caps keep Claude and Gemini costs in check (public.oma_take_ai_quota records the call).
  const { data: allowed, error: quotaError } = await supabase.rpc("oma_take_ai_quota", { p_kind: "picture" });
  if (quotaError) console.error("quota", quotaError);
  if (allowed === false) {
    return json({ error: "That's a lot of pictures for one day! The helper has a rest now and is back tomorrow." }, 429);
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "That request didn't look right." }, 400);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "The recipe helper isn't set up yet (missing Claude API key)." }, 500);

  try {
    const prompt = await writeBrief(parsed.data);
    const { bytes, mimeType } = await paint(prompt);
    const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
    const path = `generated/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    // Uploaded as the signed-in editor, so the bucket's own editor-only policies apply.
    const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: mimeType, upsert: false });
    if (error) {
      console.error("upload", error);
      throw new PictureError("The picture was made but couldn't be saved. Please try again.");
    }
    // Put it on the saved recipe too (as the signed-in editor, so the table's own policies apply).
    if (parsed.data.slug) {
      const { error: setError } = await supabase.from("oma_recipes").update({ photo_path: path })
        .eq("slug", parsed.data.slug).is("photo_path", null);
      if (setError) console.error("set photo", setError);
    }
    return json({ path, prompt });
  } catch (err) {
    if (err instanceof PictureError) return json({ error: err.message }, err.status);
    console.error(err);
    return json({ error: "The picture maker had a hiccup. Please try again." }, 502);
  }
});
