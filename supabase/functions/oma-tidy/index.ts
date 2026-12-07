// Oma's Cookbook: turns what Oma typed, said, or photographed into a tidy recipe draft.
// With mode "ask", it writes a brand-new recipe from a spoken request ("I'm making an apple tart for eight"),
// asking a few questions first when it needs to. Those recipes are saved marked as AI-written.
// Runs as a Supabase Edge Function so the Claude API key never reaches the browser.
// Only signed-in family editors (public.oma_editors) may call it.
import Anthropic from "npm:@anthropic-ai/sdk@1.3.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.3.0/helpers/beta/zod";
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { z } from "npm:zod@4.6.7";

// Keep in sync with lib/recipe.ts (RecipeDraftSchema).
const CATEGORIES = ["Cakes", "Cupcakes & muffins", "Traybakes & biscuits", "Desserts", "Savoury bakes"] as const;
const Ingredient = z.object({
  name: z.string().describe("Ingredient name in plain English, e.g. 'Bramley apples' or 'Plain flour'"),
  amount: z.number().nullable().describe("Metric amount as a number (grams, ml) or a count. Null for 'to taste' or 'a pinch'."),
  unit: z.string().describe("Unit for amount: g, kg, ml, l, tsp, tbsp, or a count word such as 'large', or '' for plain counts"),
  original: z.string().nullable().describe("The amount exactly as Oma wrote or said it, e.g. '8oz', 'a good handful'. Null if same as metric."),
  note: z.string().nullable().describe("Short prep note, e.g. 'peeled and sliced', or null"),
  needs_check: z.boolean().describe("True when the amount was a guess from a vague phrase and Oma should confirm it"),
});
const RecipeDraft = z.object({
  title: z.string(),
  subtitle: z.string().nullable().describe("A short description line, e.g. 'Plate tart with Bramleys'"),
  category: z.enum(CATEGORIES),
  season: z.string().nullable().describe("Spring, Summer, Autumn, Winter, Christmas, Easter, Halloween or null"),
  yield_amount: z.number().nullable().describe("How many it makes, e.g. 8"),
  yield_unit: z.string().nullable().describe("slices, servings, scones, loaves, bowls ..."),
  total_minutes: z.number().int().nullable(),
  oven_c: z.number().int().nullable().describe("Oven temperature in °C (conventional, not fan)"),
  gas_mark: z.string().nullable().describe("Gas mark, e.g. '6'"),
  difficulty: z.enum(["Easy", "Medium", "A bit of a project"]).nullable(),
  ingredients: z.array(Ingredient),
  steps: z.array(z.string()).describe("Clear numbered steps in Oma's voice, one action each"),
  tip: z.string().nullable().describe("Oma's personal tip or margin note, kept in her own words"),
  questions: z.array(z.string()).describe("Gentle questions for Oma about anything missing or unclear, e.g. 'How long in the oven?'"),
});
// Where a printed or stuck-on photo of the finished dish sits on one of the card images, so the app can cut it out.
// Edges are on a 0-1000 scale of that image's width (left, right) and height (top, bottom).
const DishPhoto = z.object({
  card: z.number().int().describe("Which image the photo is in, counting from 0 in the order given"),
  left: z.number().int(),
  top: z.number().int(),
  right: z.number().int(),
  bottom: z.number().int(),
});
const TidyOutput = RecipeDraft.extend({
  dish_photo: DishPhoto.nullable().describe(
    "The photo of the finished dish on the card or page, if there is one: its edges on a 0-1000 scale of that image. Null if there's no dish photo (handwriting, drawings and the card itself don't count).",
  ),
});

const SYSTEM = `You help Oma, an Irish grandmother, put her family recipes into a cookbook app for her children and grandchildren. The cookbook is her cakes, bakes and desserts.

You receive what she typed, what she said aloud (a voice transcript), and/or photos of her handwritten recipe cards. Turn it into one tidy recipe.

- Keep her voice. Steps should read like she's explaining it at the kitchen table, but clear and one action per step.
- Her margin notes, warnings and asides ("never both!", "better the next day") become the tip, in her exact words.
- Older Irish cards use ounces, pints, cups, "a knob of butter", and gas marks. Give metric amounts (g, ml) as numbers, and keep what she wrote in "original". Convert gas marks to °C and keep the gas mark too.
- Vague amounts ("a good handful", "a little") get your best metric guess with needs_check true. Never invent ingredients or steps she didn't give.
- If the oven temperature, time, or yield is missing, leave it null and ask about it in questions. Ask at most three short, warm questions.
- Use Irish and British names (plain flour, caster sugar, bread soda, buttermilk).
- If an image includes a photo of the finished dish (say a magazine cutting or a printed recipe card), give its edges in dish_photo, tight to the photo itself, leaving out text, borders and the table around it. Otherwise dish_photo is null.`;

// A new recipe from a request: either a few questions first, or the recipe.
const AskOutput = z.object({
  questions: z
    .array(z.object({
      question: z.string().describe("One short, friendly question, e.g. 'What kind of cake?'"),
      options: z.array(z.string()).describe("2 to 4 likely answers they can tap, each a few words, e.g. 'Chocolate', 'Lemon drizzle', 'Victoria sponge'"),
    }))
    .describe("Up to 3 questions to ask before writing the recipe. Empty when you're writing the recipe now."),
  recipe: RecipeDraft.omit({ questions: true }).nullable().describe("The recipe, or null when you're asking questions first."),
});

const ASK_SYSTEM = `You help an Irish family's cookbook app, "Oma's Cookbook". A family member has asked for a recipe for something they're making, usually by speaking (a voice transcript, so allow for small transcription slips). Write one good, reliable home recipe in the cookbook's format. The cookbook is cakes, bakes and desserts.

- Irish home baking and desserts, with Irish names (plain flour, caster sugar, bread soda, buttermilk). Call sweet dishes desserts, never puddings.
- Metric amounts as numbers (g, ml, tsp, tbsp, or counts). Set original to null and needs_check to false.
- Oven temperature in °C (conventional, not fan) with the gas mark. Fill in total_minutes, yield, difficulty and the closest category; season only if the dish really belongs to one.
- Steps are clear, warm and practical, one action each. tip is one genuinely useful tip, or null.
- This is a new recipe written by you, not one of Oma's: don't say it's hers or a family tradition, and don't copy any published recipe.
- Follow whatever they told you: how many it's for, what they have in, time, equipment, dietary needs, a twist.

Questions: only when the answer would really change the recipe and you can't sensibly assume it (for example "a cake" with no kind, or "a dessert" with nothing else), ask up to three short, friendly questions and set recipe to null. Give each question 2 to 4 likely answers they can just tap. For an ordinary request ("I'm making scones", "an apple crumble for six") don't ask: assume the classic version and write it. If you are told to write it now, always write the recipe and leave questions empty, assuming anything still unknown. If the request isn't about food, ask what they'd like to cook.

Photo of a dish: sometimes they send a photo of a dish they enjoyed (say in a restaurant or at a friend's) and want to make it at home. Work out what the dish is from what you can see, and write a home recipe that recreates it as closely as you can, with ingredients from an ordinary Irish supermarket. Use the subtitle to say what it's a version of. If you can't tell what the dish is, or a key part is hidden (the filling, the sauce), ask about it first. If the photo isn't food, ask what they'd like to cook.`;

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];
const AskBody = z.object({
  mode: z.literal("ask"),
  request: z.string().trim().max(4000).default(""),
  image: z.object({ media_type: z.enum(IMAGE_TYPES), data: z.string().max(8_000_000) }).nullable().default(null),
  answers: z.array(z.object({ question: z.string().max(500), answer: z.string().max(2000) })).max(5).default([]),
  final: z.boolean().default(false),
});
const Body = z.object({
  mode: z.literal("tidy").default("tidy"),
  text: z.string().max(20000).default(""),
  images: z.array(z.object({ media_type: z.enum(IMAGE_TYPES), data: z.string().max(8_000_000) })).max(4).default([]),
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Created on first use from the ANTHROPIC_API_KEY secret. An organization-wide key (not scoped to a
// workspace) must name the workspace to bill, so ANTHROPIC_WORKSPACE_ID is sent when it is set.
let anthropic: Anthropic | null = null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  // Who is asking? Check the signed-in user and that they're on the family editors list.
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
  const { data: allowed, error: quotaError } = await supabase.rpc("oma_take_ai_quota", { p_kind: "tidy" });
  if (quotaError) console.error("quota", quotaError);
  if (allowed === false) {
    return json({ error: "That's a lot of recipes for one day! The helper has a rest now and is back tomorrow." }, 429);
  }

  const raw = await req.json().catch(() => null);

  if (!Deno.env.get("ANTHROPIC_API_KEY")) {
    return json({ error: "The recipe helper isn't set up yet (missing Claude API key)." }, 500);
  }
  const workspaceId = Deno.env.get("ANTHROPIC_WORKSPACE_ID")?.trim();
  anthropic ??= new Anthropic(workspaceId ? { defaultHeaders: { "anthropic-workspace-id": workspaceId } } : {});

  if (raw && typeof raw === "object" && (raw as { mode?: unknown }).mode === "ask") {
    const ask = AskBody.safeParse(raw);
    if (!ask.success || (!ask.data.request && !ask.data.image)) return json({ error: "Say or type what you're making first." }, 400);
    return await askForRecipe(ask.data);
  }

  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: "That request didn't look right." }, 400);
  const { text, images } = parsed.data;
  if (!text.trim() && images.length === 0) return json({ error: "Type or paste the recipe, or add a photo of the card." }, 400);

  const content: Anthropic.Beta.BetaContentBlockParam[] = images.map((im) => ({
    type: "image",
    source: { type: "base64", media_type: im.media_type as ImageType, data: im.data },
  }));
  content.push({
    type: "text",
    text: text.trim()
      ? `Here is the recipe as Oma gave it:\n\n<recipe>\n${text.trim()}\n</recipe>`
      : "Here is a photo of Oma's handwritten recipe card. Read it carefully and tidy it up.",
  });

  try {
    const message = await anthropic.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: "medium", format: betaZodOutputFormat(TidyOutput) },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content }],
    });
    if (message.stop_reason === "refusal" || !message.parsed_output) {
      return json({ error: "I couldn't make sense of that one. Could you try typing it out, or a clearer photo?" }, 422);
    }
    const { dish_photo, ...draft } = message.parsed_output;
    return json({ draft, dish_photo: images.length && dish_photo && dish_photo.card < images.length ? dish_photo : null });
  } catch (err) {
    return apiError(err);
  }
});

function apiError(err: unknown): Response {
  console.error(err);
  if (err instanceof Anthropic.RateLimitError) return json({ error: "Lots of cooking going on. Try again in a minute." }, 429);
  if (err instanceof Anthropic.AuthenticationError) return json({ error: "The recipe helper isn't set up yet (the Claude API key was rejected)." }, 500);
  if (err instanceof Anthropic.BadRequestError && /usage limit/i.test(err.message)) {
    return json({ error: "The recipe helper has used up its Claude allowance for now. Ask Ken to raise the limit in the Anthropic Console." }, 503);
  }
  if (err instanceof Anthropic.BadRequestError && /workspace/i.test(err.message)) {
    return json({ error: "The recipe helper isn't set up yet: the Claude API key needs a workspace." }, 500);
  }
  return json({ error: "The recipe helper had a hiccup. Please try again." }, 502);
}

async function askForRecipe({ request, image, answers, final }: z.infer<typeof AskBody>): Promise<Response> {
  let prompt = image
    ? `Here is a photo of a dish they'd like to make at home.${request ? `\n\nWhat they said about it:\n\n<request>\n${request}\n</request>` : ""}`
    : `Here is what they asked for:\n\n<request>\n${request}\n</request>`;
  if (answers.length) {
    prompt += `\n\nYou asked some questions first. Their answers:\n\n<answers>\n${answers
      .map((a) => `Q: ${a.question}\nA: ${a.answer.trim() || "(no answer: assume something sensible)"}`)
      .join("\n\n")}\n</answers>`;
  }
  if (final || answers.length) prompt += "\n\nWrite the recipe now. Don't ask any more questions.";
  try {
    const message = await anthropic!.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system: ASK_SYSTEM,
      output_config: { effort: "medium", format: betaZodOutputFormat(AskOutput) },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{
        role: "user",
        content: [
          ...(image ? [{ type: "image" as const, source: { type: "base64" as const, media_type: image.media_type as ImageType, data: image.data } }] : []),
          { type: "text" as const, text: prompt },
        ],
      }],
    });
    const out = message.parsed_output;
    if (message.stop_reason === "refusal" || !out) {
      return json({ error: "I couldn't come up with a recipe for that. Try asking another way." }, 422);
    }
    const mustWrite = final || answers.length > 0;
    if (out.recipe && (mustWrite || out.questions.length === 0)) {
      return json({ draft: { ...out.recipe, questions: [] } });
    }
    if (!mustWrite && out.questions.length) {
      return json({ questions: out.questions.slice(0, 3).map((q) => ({ question: q.question, options: q.options.slice(0, 4) })) });
    }
    return json({ error: "I couldn't come up with a recipe for that. Try asking another way." }, 422);
  } catch (err) {
    return apiError(err);
  }
}
