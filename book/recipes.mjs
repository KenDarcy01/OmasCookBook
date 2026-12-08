// Recipe data and formatting shared by the print book (build.mjs) and the Kindle eBook (ebook.mjs).
import { mkdir, writeFile, access } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const CACHE = path.join(HERE, ".cache");
export const SUPABASE_URL = "https://fpgrghfzlpfxoshlamjo.supabase.co";
// Public by design: row-level security only allows reading published recipes with this key.
const KEY = "sb_publishable_NPOaC0P4Yx5KfJ2f7NHKtQ_oK317wRY";

export async function exists(p) { try { await access(p); return true; } catch { return false; } }

export async function loadRecipes(useSamples = false) {
  if (useSamples) {
    const { SAMPLE_RECIPES } = await import(pathToFileURL(path.join(ROOT, "lib/samples.ts")).href);
    // Repeat the samples with a long method so overflow pages get exercised.
    const long = { ...SAMPLE_RECIPES[0], slug: "long-test", title: "A Very Long Test Recipe", steps: Array.from({ length: 30 }, (_, i) => `Step ${i + 1}: ` + "Beat the butter and sugar together until pale and fluffy, then add the eggs one at a time. ".repeat(1 + (i % 2))) };
    return [...SAMPLE_RECIPES, long, ...SAMPLE_RECIPES.map((r) => ({ ...r, slug: r.slug + "-2", title: r.title + " Again" }))];
  }
  const cols = "slug,title,subtitle,category,season,yield_amount,yield_unit,total_minutes,oven_c,gas_mark,difficulty,ingredients,steps,tip,photo_path,ai_generated,created_at";
  const res = await fetch(`${SUPABASE_URL}/rest/v1/oma_recipes?select=${cols}&published=eq.true&order=title.asc`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function photoFile(r, useSamples = false) {
  if (!r.photo_path) return null;
  await mkdir(CACHE, { recursive: true });
  const file = path.join(CACHE, r.photo_path.replace(/[^a-z0-9.]+/gi, "_"));
  if (!(await exists(file))) {
    if (useSamples) return null;
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/public/oma-photos/${r.photo_path}`);
    if (!res.ok) { console.warn(`photo ${r.photo_path}: ${res.status}`); return null; }
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  return pathToFileURL(file).href;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Same rules as lib/recipe.ts formatAmount, kept here so the book has no build step.
const FRACTIONS = [[0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"]];
export function prettyCount(v) {
  const whole = Math.floor(v), frac = v - whole;
  if (frac < 0.08) return String(whole);
  if (frac > 0.92) return String(whole + 1);
  let best = FRACTIONS[0];
  for (const f of FRACTIONS) if (Math.abs(f[0] - frac) < Math.abs(best[0] - frac)) best = f;
  return (whole ? String(whole) : "") + best[1];
}
export function formatAmount(amount, unit) {
  const u = (unit || "").trim();
  if (amount == null) return "";
  if (u === "g" || u === "ml") {
    if (amount >= 1000) return `${Math.round(amount / 100) / 10} ${u === "g" ? "kg" : "l"}`;
    const step = amount >= 100 ? 5 : 1;
    return `${Math.round(amount / step) * step} ${u}`;
  }
  return `${prettyCount(Number(amount))}${u ? " " + u : ""}`;
}
export function formatMinutes(min) {
  if (!min) return null;
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} hr${m ? ` ${m} min` : ""}` : `${m} min`;
}

