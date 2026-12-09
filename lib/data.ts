"use client";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import type { Recipe, RecipeDraft } from "./recipe";
import { slugify } from "./recipe";
import { SAMPLE_RECIPES } from "./samples";
import { requireAiConsent } from "./aiConsent";

/**
 * Everything runs in the browser (the site is static on GitHub Pages):
 * - anyone can read published recipes with the publishable key,
 * - signed-in family editors (public.oma_editors) can add recipes and upload photos (enforced by RLS),
 * - Claude's tidy-up runs in the `oma-tidy` Supabase Edge Function, which holds the API key.
 * Without the Supabase env vars, the site shows the example recipes read-only (handy for design work).
 */

const TABLE = "oma_recipes";
const BUCKET = "oma-photos";
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const usingSupabase = Boolean(URL && KEY);
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!usingSupabase) throw new Error("Supabase isn't configured for this site.");
  client ??= createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

/**
 * A picture's address. With a width, Supabase resizes and compresses it on the fly (and sends WebP to
 * browsers that take it): a dish picture is ~850 KB at full size but ~100 KB at 600 px wide.
 * Stick to the two widths below, since each new size of a picture counts as a transformation.
 */
export const PHOTO_WIDTH = { card: 600, large: 1200 } as const;
export function photoUrl(p: string | null, width?: number): string | null {
  if (!p) return null;
  if (width) return `${URL}/storage/v1/render/image/public/${BUCKET}/${p}?width=${width}&quality=75`;
  return `${URL}/storage/v1/object/public/${BUCKET}/${p}`;
}

// ---------- reading ----------
/**
 * Turn a network or database error into something Oma can act on.
 * A dropped connection shows up as a TypeError ("Failed to fetch", "Load failed", "NetworkError…").
 */
export function friendlyError(e: unknown, what = "the cookbook"): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (typeof navigator !== "undefined" && !navigator.onLine) return `You're offline. Check the Wi-Fi or mobile data, then try again.`;
  if (/failed to fetch|failed to send a request|load failed|networkerror|network request failed|timed out|aborted/i.test(msg)) {
    return `Couldn't reach ${what}. The internet may be slow. Please try again.`;
  }
  return msg || "Something went wrong. Please try again.";
}

/** Reject if a request takes longer than `ms`, so a bad connection doesn't spin forever. */
function withTimeout<T>(p: PromiseLike<T>, ms = 20000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("The request timed out")), ms);
    Promise.resolve(p).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

// Recipes Oma has already opened are kept on the device, so she can still read them with no signal.
const CACHE = "oma-cookbook:v1:";
function remember(key: string, value: unknown) {
  try { localStorage.setItem(CACHE + key, JSON.stringify(value)); } catch { /* storage full or blocked: fine */ }
}
function recall<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(CACHE + key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function forget(key: string) {
  try { localStorage.removeItem(CACHE + key); } catch { /* ignore */ }
}

/** The recipe list saved on this device last time it loaded (null if never). */
export function savedRecipes(category?: string): Recipe[] | null {
  const all = recall<Recipe[]>("list");
  if (!all) return null;
  return all
    .filter((r) => !category || r.category === category)
    .sort((a, b) => a.created_at.localeCompare(b.created_at)); // oldest first, like the live list

}
/** A recipe saved on this device last time it was opened (null if never). */
export function savedRecipe(slug: string): Recipe | null {
  return recall<Recipe>(`recipe:${slug}`) ?? savedRecipes()?.find((r) => r.slug === slug) ?? null;
}

export async function listRecipes(category?: string): Promise<Recipe[]> {
  if (!usingSupabase) {
    return SAMPLE_RECIPES.filter((r) => !category || r.category === category).sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  let q = supabase().from(TABLE).select("*").order("created_at", { ascending: true }); // oldest first: the order Oma added them
  if (category) q = q.eq("category", category);
  const { data, error } = await withTimeout(q);
  if (error) throw new Error(error.message);
  if (!category) remember("list", data);
  return data as Recipe[];
}

export async function getRecipe(slug: string): Promise<Recipe | null> {
  if (!usingSupabase) return SAMPLE_RECIPES.find((r) => r.slug === slug) ?? null;
  const { data, error } = await withTimeout(supabase().from(TABLE).select("*").eq("slug", slug).maybeSingle());
  if (error) throw new Error(error.message);
  if (data) remember(`recipe:${slug}`, data);
  else forget(`recipe:${slug}`);
  return (data as Recipe) ?? null;
}

// ---------- signing in ----------
/**
 * isDemo: the App Review demo admin. It can add recipes (saved as hidden drafts) and change only
 * the ones it added; the database enforces this, so the app just hides the buttons it can't use.
 */
export type Editor = { session: Session | null; isEditor: boolean; isDemo: boolean; loading: boolean };

/** Can this editor change this recipe? (Demo accounts only their own.) */
export function canChange(editor: Editor, recipe: { created_by?: string | null }): boolean {
  if (!editor.isEditor) return false;
  return !editor.isDemo || (Boolean(recipe.created_by) && recipe.created_by === editor.session?.user.id);
}

export function useEditor(): Editor {
  const [state, setState] = useState<Editor>({ session: null, isEditor: false, isDemo: false, loading: usingSupabase });
  useEffect(() => {
    if (!usingSupabase) return;
    const sb = supabase();
    let alive = true;
    async function check(session: Session | null) {
      let isEditor = false;
      let isDemo = false;
      if (session) {
        const [editor, demo] = await Promise.all([sb.rpc("oma_is_editor"), sb.rpc("oma_is_demo_editor")]);
        isEditor = editor.data === true;
        isDemo = isEditor && demo.data === true;
      }
      if (alive) setState({ session, isEditor, isDemo, loading: false });
    }
    sb.auth.getSession().then(({ data }) => check(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => {
      check(session);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (error.message === "Invalid login credentials") throw new Error("That email and password don't match. Try again, or tap “Forgot your password?”.");
    throw new Error(friendlyError(error));
  }
}

export async function signOut(): Promise<void> {
  await supabase().auth.signOut();
}

/** Email a link for choosing a new password. The link opens /reset/ on this site.
 *  Inside the phone app the page's own address (capacitor://localhost) can't open from an email,
 *  so the link goes to the website instead. */
export async function sendPasswordReset(email: string): Promise<void> {
  const origin = process.env.NEXT_PUBLIC_NATIVE_APP ? "https://omascookbook.app" : `${window.location.origin}${BASE_PATH}`;
  const redirectTo = `${origin}/reset/`;
  const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) throw new Error(/rate limit/i.test(error.message) ? "An email was sent very recently. Please wait a few minutes and check your inbox." : friendlyError(error));
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase().auth.updateUser({ password });
  if (error) {
    if (/should be different/i.test(error.message)) throw new Error("That's the same as the old password. Choose a new one.");
    if (/at least|weak|short/i.test(error.message)) throw new Error("That password is too short or too easy to guess. Try a longer one.");
    throw new Error(friendlyError(error));
  }
}

/**
 * Delete the signed-in person's cookbook account (oma-delete-account Edge Function).
 * "account": the sign-in is gone. "cookbook_access": the sign-in is also used by another family app, so only
 * cookbook access was removed.
 */
export async function deleteAccount(): Promise<"account" | "cookbook_access"> {
  const { data, error } = await supabase().functions.invoke("oma-delete-account", { body: {} });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error(body?.error ?? friendlyError(error));
  }
  await supabase().auth.signOut().catch(() => undefined);
  return (data as { deleted: "account" | "cookbook_access" }).deleted;
}

// ---------- writing (editors only; RLS enforces it) ----------
async function uniqueSlug(title: string): Promise<string> {
  const base = slugify(title);
  let slug = base;
  for (let i = 2; await getRecipe(slug); i++) slug = `${base}-${i}`;
  return slug;
}

export async function createRecipe(
  draft: Omit<RecipeDraft, "questions">,
  extra: { original_text: string | null; card_image_path: string | null; photo_path?: string | null; ai_generated?: boolean },
): Promise<string> {
  const slug = await uniqueSlug(draft.title);
  const { error } = await supabase().from(TABLE).insert({ ...draft, ...extra, slug });
  if (error) throw new Error(error.code === "42501" ? "This account isn't allowed to add recipes yet." : friendlyError(error));
  return slug;
}

export async function uploadImage(folder: string, blob: Blob): Promise<string> {
  const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  const name = `${folder}/${Date.now()}.${ext}`;
  const { error } = await supabase().storage.from(BUCKET).upload(name, blob, { contentType: blob.type, upsert: false });
  if (error) throw new Error(friendlyError(error, "the photo store"));
  return name;
}

export async function updateRecipe(slug: string, patch: Partial<Omit<Recipe, "id" | "slug" | "created_at">>): Promise<void> {
  const { data, error } = await supabase().from(TABLE).update(patch).eq("slug", slug).select("slug");
  if (error) throw new Error(error.code === "42501" ? "This account isn't allowed to change recipes." : friendlyError(error));
  if (!data?.length) throw new Error("That recipe couldn't be saved. It may have been deleted, or this account may not be allowed to change it.");
  forget(`recipe:${slug}`);
}

/** Delete a recipe and its photos (the dish photo and the card). */
export async function deleteRecipe(slug: string): Promise<void> {
  const { data, error } = await supabase().from(TABLE).delete().eq("slug", slug).select("photo_path, card_image_path");
  if (error) throw new Error(friendlyError(error));
  if (!data?.length) throw new Error("That recipe couldn't be deleted. This account may not be allowed to.");
  const paths = data.flatMap((r) => [r.photo_path, r.card_image_path]).filter((p): p is string => Boolean(p));
  if (paths.length) await supabase().storage.from(BUCKET).remove(paths).catch(() => undefined);
  forget(`recipe:${slug}`);
  const list = recall<Recipe[]>("list");
  if (list) remember("list", list.filter((r) => r.slug !== slug));
}

export async function setRecipePhoto(slug: string, photoPath: string): Promise<void> {
  const { error } = await supabase().from(TABLE).update({ photo_path: photoPath }).eq("slug", slug);
  if (error) throw new Error(friendlyError(error));
  forget(`recipe:${slug}`);
}

/** Shrink a photo to at most `max` px on its long side, as JPEG, so uploads and Claude requests stay small. */
export async function shrinkImage(file: Blob, max = 1600, quality = 0.85): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't read that photo."))), "image/jpeg", quality));
}

/** Where Claude found a photo of the dish on a card image: edges on a 0-1000 scale of that image. */
export type DishPhoto = { card: number; left: number; top: number; right: number; bottom: number };

/** Cut the dish photo out of a card image. Returns null when the box is missing or too small to be a real photo. */
export async function cropDishPhoto(card: Blob, b: DishPhoto): Promise<Blob | null> {
  const bmp = await createImageBitmap(card);
  const clamp = (v: number) => Math.min(1000, Math.max(0, v)) / 1000;
  const x0 = clamp(Math.min(b.left, b.right)), x1 = clamp(Math.max(b.left, b.right));
  const y0 = clamp(Math.min(b.top, b.bottom)), y1 = clamp(Math.max(b.top, b.bottom));
  if (x1 - x0 < 0.1 || y1 - y0 < 0.1) return null;
  // Trim a sliver off each edge so a loose box doesn't pull in the photo's border or the text beside it.
  const inset = 0.01;
  const sx = Math.round((x0 + inset) * bmp.width), sy = Math.round((y0 + inset) * bmp.height);
  const sw = Math.round((x1 - x0 - 2 * inset) * bmp.width), sh = Math.round((y1 - y0 - 2 * inset) * bmp.height);
  const c = document.createElement("canvas");
  c.width = sw;
  c.height = sh;
  c.getContext("2d")!.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  return new Promise((res) => c.toBlob((out) => res(out), "image/jpeg", 0.9));
}

async function toBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Ask Claude (via the oma-tidy Edge Function) to turn text and/or card photos into a recipe draft.
 * When a card has a photo of the finished dish on it, dishPhoto says where.
 */
export async function tidyRecipe(text: string, cards: Blob[]): Promise<{ draft: RecipeDraft; dishPhoto: DishPhoto | null }> {
  await requireAiConsent();
  const images = await Promise.all(cards.map(async (c) => ({ media_type: "image/jpeg", data: await toBase64(c) })));
  const { data, error } = await supabase().functions.invoke("oma-tidy", { body: { text, images } });
  if (error) {
    // FunctionsHttpError carries the function's JSON body in `context`.
    const ctx = (error as { context?: Response }).context;
    const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error(body?.error ?? (error.name === "FunctionsHttpError" ? "The recipe helper had a hiccup. Please try again." : friendlyError(error, "the recipe helper")));
  }
  const out = data as { draft: RecipeDraft; dish_photo?: DishPhoto | null };
  return { draft: out.draft, dishPhoto: out.dish_photo ?? null };
}

/** One question the recipe helper asked, with the answer given (blank means "you decide"). */
export type AskAnswer = { question: string; answer: string };
/** A question from the recipe helper, with a few likely answers to tap. */
export type AskQuestion = { question: string; options: string[] };

/**
 * Ask the AI helper (oma-tidy, mode "ask") for a brand-new recipe from a request such as "I'm making an apple crumble for six".
 * With `dishPhoto` (a photo of a dish, say in a restaurant), it works out a recipe that recreates it.
 * It either asks a few questions first or returns the draft. With `final`, or once answers are given, it always writes the draft.
 */
export async function askForRecipe(
  request: string,
  answers: AskAnswer[] = [],
  final = false,
  dishPhoto: Blob | null = null,
): Promise<{ questions: AskQuestion[] } | { draft: RecipeDraft }> {
  await requireAiConsent();
  const image = dishPhoto ? { media_type: "image/jpeg", data: await toBase64(dishPhoto) } : null;
  const { data, error } = await supabase().functions.invoke("oma-tidy", { body: { mode: "ask", request, image, answers, final } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error(body?.error ?? (error.name === "FunctionsHttpError" ? "The recipe helper had a hiccup. Please try again." : friendlyError(error, "the recipe helper")));
  }
  const out = data as { questions?: AskQuestion[]; draft?: RecipeDraft };
  if (out.draft) return { draft: out.draft };
  if (out.questions?.length) return { questions: out.questions };
  throw new Error("The recipe helper had a hiccup. Please try again.");
}

/** What the picture maker needs to know about a recipe. */
export type PictureRecipe = Pick<RecipeDraft, "title" | "subtitle" | "category" | "season" | "ingredients" | "steps" | "tip">;

/**
 * Ask for a photo of the finished dish (oma-picture Edge Function: Claude writes the brief, Gemini paints it).
 * The picture is already saved in the photo folder; the returned path can be used as a recipe's photo_path.
 * `wish` is Oma's optional note on how it should look, e.g. "on the blue willow plate".
 */
/** Make a picture of the dish. With `slug` (a saved recipe that has no photo yet), the server puts it on the recipe too. */
export async function makePicture(recipe: PictureRecipe, wish?: string, slug?: string): Promise<string> {
  await requireAiConsent();
  const body = {
    title: recipe.title.trim() || "Oma's dish",
    subtitle: recipe.subtitle,
    category: recipe.category,
    season: recipe.season,
    ingredients: recipe.ingredients
      .filter((i) => i.name.trim())
      .map((i) => [formatAmountPlain(i.amount, i.unit), i.name, i.note ? `(${i.note})` : ""].filter(Boolean).join(" ")),
    steps: recipe.steps.filter((s) => s.trim()),
    tip: recipe.tip,
    wish: wish?.trim() || null,
    slug: slug ?? null,
  };
  const { data, error } = await supabase().functions.invoke("oma-picture", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const res = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error(res?.error ?? (error.name === "FunctionsHttpError" ? "The picture maker had a hiccup. Please try again." : friendlyError(error, "the picture maker")));
  }
  return (data as { path: string }).path;
}

function formatAmountPlain(amount: number | null, unit: string): string {
  if (amount == null) return "";
  return `${amount}${unit ? (/^(g|kg|ml|l)$/.test(unit.trim()) ? "" : " ") + unit.trim() : ""}`;
}
