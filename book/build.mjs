#!/usr/bin/env node
// Builds the print book for Amazon KDP from the live recipes:
//   book/out/interior.pdf  8 x 10 in trim with 0.125 in bleed (8.25 x 10.25 in pages), premium colour
//   book/out/cover.pdf     back + spine + front wrap, sized from the interior page count
//   book/out/preview/*.png a few pages to look at
// Usage: node book/build.mjs            (reads published recipes from Supabase)
//        node book/build.mjs --samples  (uses lib/samples.ts, no network; for layout work)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { coverHtml, COVER_STYLES } from "./covers.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const OUT = path.join(HERE, "out");
const CACHE = path.join(HERE, ".cache");
const SUPABASE_URL = "https://fpgrghfzlpfxoshlamjo.supabase.co";
// Public by design: row-level security only allows reading published recipes with this key.
const KEY = "sb_publishable_NPOaC0P4Yx5KfJ2f7NHKtQ_oK317wRY";

const book = JSON.parse(await readFile(path.join(HERE, "book.json"), "utf8"));
const useSamples = process.argv.includes("--samples");
// --hardcover builds the case-laminate hardback (KDP has no 8 x 10 hardback, so 8.25 x 11);
// its files are prefixed "hardcover-". The default is the 8 x 10 paperback.
// --lulu builds the family gift edition for Lulu: 8.5 x 11 casewrap hardback, bleed on all four page edges,
// and book.json giftDedication in place of the public dedication. Its files are prefixed "lulu-".
const LULU = process.argv.includes("--lulu");
// --a4 builds the gift edition as plain A4 pages with no bleed, for office-style print-and-bind shops
// (front and back covers come out as a two-panel cover PDF; files are prefixed "a4-").
const A4 = process.argv.includes("--a4");
// --gift swaps in book.json giftDedication for any build (e.g. "--hardcover --gift" for a short-lived
// family run on KDP); its files get "gift-" after the edition prefix.
const GIFT = LULU || A4 || process.argv.includes("--gift");
const HARD = LULU || process.argv.includes("--hardcover");
const PRE = (A4 ? "a4-" : LULU ? "lulu-" : HARD ? "hardcover-" : "") + (GIFT && !LULU && !A4 ? "gift-" : "");
if (GIFT && book.giftDedication) book.dedication = book.giftDedication;
// KDP: premium colour on white paper, spine = pages x 0.002347 in (hardcover adds 0.189 in of board).
const TRIM_W = A4 ? 8.268 : LULU ? 8.5 : HARD ? 8.25 : 8, TRIM_H = A4 ? 11.693 : HARD ? 11 : 10, BLEED = A4 ? 0 : 0.125, SPINE_PER_PAGE = 0.002347;
const PAGE_W = TRIM_W + (LULU ? 2 : 1) * BLEED;
// Hardcover wrap (KDP cover calculator rules): each board is the trim plus 0.197 in wide and 0.236 in tall,
// the printed paper wraps 0.591 in round the board edges, and a 0.4 in hinge beside the spine stays clear of text.
// Lulu casewrap (Lulu book creation guide): 0.75 in wrap plus 0.125 in bleed round the boards, spine 0.5 in
// for 85-140 pages, hinge about 0.25 in. Lulu shows the exact size at upload; change it here if it differs.
const COVER = A4
  ? { panelW: TRIM_W, panelH: TRIM_H, edge: 0, hinge: 0, spine: () => 0 }
  : LULU
  ? { panelW: TRIM_W, panelH: TRIM_H, edge: 0.875, hinge: 0.25, spine: (n) => (n <= 84 ? 0.25 : n <= 140 ? 0.5 : n <= 168 ? 0.625 : 0.75) }
  : HARD
  ? { panelW: TRIM_W + 0.197, panelH: TRIM_H + 0.236, edge: 0.591, hinge: 0.4, spine: (n) => n * SPINE_PER_PAGE + 0.189 }
  : { panelW: TRIM_W, panelH: TRIM_H, edge: BLEED, hinge: 0, spine: (n) => n * SPINE_PER_PAGE };

async function exists(p) { try { await access(p); return true; } catch { return false; } }

async function loadRecipes() {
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

async function photoFile(r) {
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

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Same rules as lib/recipe.ts formatAmount, kept here so the book has no build step.
const FRACTIONS = [[0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"]];
function prettyCount(v) {
  const whole = Math.floor(v), frac = v - whole;
  if (frac < 0.08) return String(whole);
  if (frac > 0.92) return String(whole + 1);
  let best = FRACTIONS[0];
  for (const f of FRACTIONS) if (Math.abs(f[0] - frac) < Math.abs(best[0] - frac)) best = f;
  return (whole ? String(whole) : "") + best[1];
}
function formatAmount(amount, unit) {
  const u = (unit || "").trim();
  if (amount == null) return "";
  if (u === "g" || u === "ml") {
    if (amount >= 1000) return `${Math.round(amount / 100) / 10} ${u === "g" ? "kg" : "l"}`;
    const step = amount >= 100 ? 5 : 1;
    return `${Math.round(amount / step) * step} ${u}`;
  }
  return `${prettyCount(Number(amount))}${u ? " " + u : ""}`;
}
function formatMinutes(min) {
  if (!min) return null;
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} hr${m ? ` ${m} min` : ""}` : `${m} min`;
}

function ingredientHtml(i) {
  const amt = formatAmount(i.amount, i.unit) || i.original || "";
  const extra = i.note ? `, <span class="note">${esc(i.note)}</span>` : "";
  return `<li><b>${esc(amt)}</b> ${esc(i.name)}${extra}</li>`;
}

function metaHtml(r) {
  const bits = [];
  if (r.yield_amount) bits.push(`<span><i>Makes</i> ${esc(prettyCount(Number(r.yield_amount)))} ${esc(r.yield_unit || "")}</span>`);
  if (r.oven_c) bits.push(`<span><i>Oven</i> ${r.oven_c}°C${r.gas_mark ? ` · gas ${esc(r.gas_mark)}` : ""}</span>`);
  const t = formatMinutes(r.total_minutes);
  if (t) bits.push(`<span><i>Time</i> ${t}</span>`);
  if (r.difficulty) bits.push(`<span><i>Effort</i> ${esc(r.difficulty)}</span>`);
  return bits.join("");
}

const fontUrl = (p) => pathToFileURL(path.join(ROOT, "node_modules", p)).href;
const FONTS = `
@font-face { font-family: "Young Serif"; src: url("${fontUrl("@fontsource/young-serif/files/young-serif-latin-400-normal.woff2")}"); }
@font-face { font-family: "Caveat"; font-weight: 400; src: url("${fontUrl("@fontsource/caveat/files/caveat-latin-400-normal.woff2")}"); }
@font-face { font-family: "Caveat"; font-weight: 700; src: url("${fontUrl("@fontsource/caveat/files/caveat-latin-700-normal.woff2")}"); }
@font-face { font-family: "Figtree"; font-weight: 300 900; src: url("${fontUrl("@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2")}"); }
@font-face { font-family: "Figtree"; font-style: italic; font-weight: 300 900; src: url("${fontUrl("@fontsource-variable/figtree/files/figtree-latin-wght-italic.woff2")}"); }`;

const BASE_CSS = `${FONTS}
:root { --plum:#7a2e5a; --plum-soft:#f7e6ef; --butter:#f3c853; --paper:#fffaf2; --sand:#f4ebe0; --line:#eadfd2; --ink:#2a2236; --muted:#685e6d; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Figtree", sans-serif; color: var(--ink); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1, h2, h3, .display { font-family: "Young Serif", Georgia, serif; font-weight: 400; margin: 0; }
.hand { font-family: "Caveat", cursive; color: var(--plum); }
`;

// ---------- interior ----------
function interiorHtml(recipes) {
  const css = `${BASE_CSS}
@page { size: ${PAGE_W}in ${TRIM_H + 2 * BLEED}in; margin: 0; }
.page { position: relative; width: ${PAGE_W}in; height: ${TRIM_H + 2 * BLEED}in; overflow: hidden; background: var(--paper); break-after: page; }
.page:last-child { break-after: auto; }
/* The trim box: recto pages bleed on the right, verso pages on the left (the spine side has none). */
.trim { position: absolute; top: ${BLEED}in; width: ${TRIM_W}in; height: ${TRIM_H}in; }
.recto .trim { left: ${LULU ? BLEED : 0}in; }
.verso .trim { left: ${BLEED}in; }
/* Text area: 0.75 in at the spine, 0.6 in outside (KDP minimum is 0.375 / 0.25). */
.body { position: absolute; top: 0.7in; bottom: 0.8in; }
.recto .body { left: 0.75in; right: 0.6in; }
.verso .body { left: 0.6in; right: 0.75in; }
.folio { position: absolute; bottom: 0.4in; font-size: 9pt; letter-spacing: .08em; color: var(--muted); }
.recto .folio { right: 0.6in; text-align: right; }
.verso .folio { left: 0.6in; }
.folio b { color: var(--plum); font-weight: 700; margin: 0 .5em; }

/* title page */
.titlepage .body { display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; }
.titlepage h1 { font-size: 54pt; color: var(--plum); line-height: 1.05; }
.titlepage .sub { font-size: 14pt; color: var(--muted); margin-top: .25in; max-width: 4.5in; line-height: 1.4; }
.titlepage .hand { font-size: 40pt; margin-top: .6in; }
.rule { width: 1.2in; height: 3px; background: var(--butter); border-radius: 2px; margin: .35in auto 0; }

/* copyright */
.small-print .body { display: flex; flex-direction: column; justify-content: flex-end; font-size: 8.5pt; line-height: 1.55; color: var(--muted); }
.small-print p { margin: 0 0 .9em; }

/* intro */
.intro .body { display: flex; flex-direction: column; justify-content: center; }
.intro h2 { font-size: 26pt; color: var(--plum); margin-bottom: .3in; }
.intro p { font-size: 12.5pt; line-height: 1.65; margin: 0 0 1em; }
.intro .sign { font-size: 30pt; margin-top: .2in; }
.dedication .body { display: flex; align-items: center; justify-content: center; text-align: center; }
.dedication .hand { font-size: 28pt; max-width: 4.5in; line-height: 1.2; }
.dedication .hand { white-space: pre-line; }
.dedication .hand.long { font-size: 21pt; max-width: 5.2in; line-height: 1.25; }
.dedication .hand.letter { font-size: 16.5pt; max-width: 5.6in; line-height: 1.22; text-align: left; }
.letter-page .body { align-items: flex-start; padding-top: 0.6in; }
.letter-page .hand.letter { font-size: 19pt; max-width: 5.8in; line-height: 1.25; }

/* contents */
.contents h2 { font-size: 30pt; color: var(--plum); margin-bottom: .35in; }
.contents h3 { font-size: 13pt; margin: .25in 0 .08in; color: var(--plum); }
.contents .toc { column-count: 2; column-gap: .4in; }
.contents .toc section { break-inside: avoid-column; }
.contents .toc h3:first-child { margin-top: 0; }
.contents ol { list-style: none; margin: 0; padding: 0; }
.contents li { display: flex; align-items: baseline; font-size: 9.5pt; padding: .035in 0; break-inside: avoid; }
.contents li .dots { flex: 1; border-bottom: 1.5px dotted var(--line); margin: 0 .1in; transform: translateY(-3px); }
.contents li .n { font-weight: 700; color: var(--plum); }

/* kitchen notes (conversions) */
.kitchen h2 { font-size: 24pt; color: var(--plum); margin-bottom: .25in; }
.kitchen p { font-size: 10.5pt; line-height: 1.55; margin: 0 0 .8em; }
.kitchen table { border-collapse: collapse; font-size: 10pt; margin: .1in 0 .25in; width: 100%; }
.kitchen th, .kitchen td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); }
.kitchen th { font-size: 8.5pt; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); }
.kitchen .two { display: grid; grid-template-columns: 1fr 1fr; gap: .35in; }

/* chapter opener: full-bleed colour */
.chapter { background: var(--plum); color: #fff; }
.chapter .body { display: flex; flex-direction: column; justify-content: flex-end; padding-bottom: 1.2in; }
.chapter .eyebrow { font-size: 10pt; letter-spacing: .2em; text-transform: uppercase; color: var(--butter); font-weight: 700; }
.chapter h2 { font-size: 56pt; line-height: 1; margin: .15in 0 .2in; }
.chapter .hand { color: #f2eaee; font-size: 26pt; }
.chapter .list { margin-top: .5in; font-size: 11pt; line-height: 1.8; color: #ebe0e6; }

/* recipe photo page (verso) */
.photo-page .photo { position: absolute; left: 0; right: 0; top: 0; height: var(--photo-h, ${(0.56 * TRIM_H).toFixed(2)}in); background: var(--sand) center/cover no-repeat; }
.photo-page .photo.ph { background: radial-gradient(circle at 30% 30%, #fbeab0, #e9c46f 55%, #c98f3a); }
.photo-page .head { position: absolute; left: ${BLEED + 0.6}in; right: 0.75in; top: calc(var(--photo-h, ${(0.56 * TRIM_H).toFixed(2)}in) + .3in); bottom: ${BLEED + 0.8}in; display: flex; flex-direction: column; }
.photo-page .cat { font-size: 8.5pt; letter-spacing: .18em; text-transform: uppercase; color: var(--plum); font-weight: 700; }
.photo-page h2 { font-size: 27pt; line-height: 1.1; margin: .06in 0 .06in; }
.photo-page .subtitle { font-size: 11.5pt; color: var(--muted); line-height: 1.4; }
.meta { display: flex; flex-wrap: wrap; gap: .06in .25in; margin-top: .14in; font-size: 9.5pt; font-weight: 600; }
.meta i { font-style: normal; font-weight: 700; font-size: 7.5pt; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); margin-right: .05in; }
/* Never let the head's parts shrink, or a long ingredient list overflows unseen into the page number. */
.photo-page .head > * { flex-shrink: 0; }
.ingredients { margin-top: .2in; padding-top: .14in; border-top: 2px solid var(--butter); }
.ingredients h3, .method h3 { font-family: "Figtree", sans-serif; font-size: 8.5pt; font-weight: 800; letter-spacing: .18em; text-transform: uppercase; color: var(--plum); margin: 0 0 .08in; }
.ingredients ul { list-style: none; margin: 0; padding: 0; column-count: 2; column-gap: .3in; font-size: 9.5pt; line-height: 1.35; }
.ingredients li { break-inside: avoid; padding: .025in 0; }
.ingredients li b { font-weight: 700; color: var(--plum); }
.ingredients .note { color: var(--muted); }
.ai-tag { display: inline-block; margin-left: .08in; font-family: "Figtree", sans-serif; font-size: 7pt; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--plum); background: var(--plum-soft); padding: 2px 6px; border-radius: 99px; vertical-align: middle; }

/* recipe method page */
.method-page .running { font-size: 8.5pt; letter-spacing: .16em; text-transform: uppercase; color: var(--muted); font-weight: 700; margin-bottom: .18in; }
.method { height: var(--method-h, 7.5in); column-count: 2; column-gap: .35in; column-fill: auto; overflow: hidden; }
.method.balanced { column-fill: balance; height: auto; max-height: var(--method-h, 7.5in); }
.method ol { list-style: none; margin: 0; padding: 0; counter-reset: s var(--start, 0); }
/* Grid, not an absolute number, so a step and its number can never land in different columns. */
.method li { counter-increment: s; display: grid; grid-template-columns: .3in 1fr; font-size: var(--step-size, 10.5pt); line-height: 1.5; margin-bottom: .1in; break-inside: avoid; }
.method li::before { content: counter(s); font-family: "Young Serif", serif; color: var(--plum); font-size: 11pt; }
.tip { margin-top: .25in; background: var(--plum-soft); border-radius: 14px; padding: .16in .22in; break-inside: avoid; }
.tip .label { font-size: 7.5pt; font-weight: 800; letter-spacing: .18em; text-transform: uppercase; color: var(--plum); }
.tip .hand { font-size: 17pt; line-height: 1.15; margin-top: .04in; }

/* notes */
.notes h2 { font-family: "Caveat", cursive; color: var(--plum); font-size: 30pt; margin-bottom: .2in; }
.notes .lines { position: absolute; top: .9in; bottom: 0; left: 0; right: 0; background: repeating-linear-gradient(to bottom, var(--paper) 0, var(--paper) calc(.36in - 1px), var(--line) calc(.36in - 1px), var(--line) .36in); }
`;

  // Content is laid out page by page in the browser (see PAGINATE below); each recipe arrives as a
  // photo page + one method page, and the script splits long methods onto more pages.
  const blocks = [];
  blocks.push({ kind: "titlepage", html: `<h1>${esc(book.title)}</h1><div class="sub">${esc(book.subtitle)}</div><div class="rule"></div><div class="hand">${esc(book.author)}</div>` });
  const aiCount = recipes.filter((r) => r.ai_generated).length;
  blocks.push({ kind: "small-print", html: `
    <p><b>${esc(book.title)}</b><br>by ${esc(book.author)}</p>
    <p>Copyright © ${book.year} ${esc(book.author)}. All rights reserved. No part of this book may be reproduced in any form without permission, except for short quotations in reviews.</p>
    <p>The recipes come from ${esc(book.author)}'s own handwritten recipe book. They were typed up and tidied with the help of an AI assistant.${aiCount ? ` ${aiCount === 1 ? "One recipe, marked “AI recipe”, was" : `${aiCount} recipes, marked “AI recipe”, were`} written with an AI assistant at ${esc(book.author)}'s request.` : ""}</p>
    <p>The dish pictures are illustrations made with AI image tools from each recipe. They show how a dish might look, not a photograph of ${esc(book.author)}'s own baking.</p>
    <p>Oven temperatures are for conventional ovens. For a fan oven, turn the heat down by 20°C. Always check that ingredients are suitable for anyone with allergies.</p>
    <p>Recipes, an app and more at omascookbook.app</p>
    <p>Independently published</p>` });
  if (book.dedication.length > 1100) {
    // A long letter: split it at the paragraph break nearest the middle and use the
    // page after it (normally blank) for the rest, so it stays at a readable size.
    const paras = book.dedication.split(/\n\n/);
    let best = 1, bestDiff = Infinity, run = 0;
    for (let i = 0; i < paras.length - 1; i++) {
      run += paras[i].length;
      const diff = Math.abs(run - book.dedication.length / 2);
      if (diff < bestDiff) { bestDiff = diff; best = i + 1; }
    }
    for (const part of [paras.slice(0, best), paras.slice(best)]) {
      blocks.push({ kind: "dedication letter-page", html: `<div class="hand letter">${esc(part.join("\n\n"))}</div>` });
    }
  } else {
    blocks.push({ kind: "dedication", html: `<div class="hand${book.dedication.length > 500 ? " letter" : book.dedication.length > 120 ? " long" : ""}">${esc(book.dedication)}</div>` });
    blocks.push({ kind: "blank" });
  }
  blocks.push({ kind: "contents" }); // filled in after pagination
  blocks.push({ kind: "intro", html: `<h2>A note from ${esc(book.author)}</h2>${book.intro.map((p) => `<p>${esc(p)}</p>`).join("")}<div class="hand sign">— ${esc(book.author)}</div>` });
  blocks.push({ kind: "kitchen", html: `
    <h2>In Oma's kitchen</h2>
    <p>Amounts are given in grams and millilitres. Where Oma wrote something else, like “8oz” or “a good handful”, the recipe says so.</p>
    <div class="two"><div>
      <table><tr><th>°C</th><th>Fan °C</th><th>Gas</th><th>°F</th></tr>
      ${[[140, 120, 1, 275], [150, 130, 2, 300], [160, 140, 3, 325], [180, 160, 4, 350], [190, 170, 5, 375], [200, 180, 6, 400], [220, 200, 7, 425], [230, 210, 8, 450]].map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>
    </div><div>
      <table><tr><th>Spoons and cups</th><th></th></tr>
      ${[["1 tsp", "5 ml"], ["1 tbsp", "15 ml"], ["1 cup", "240 ml"], ["1 oz", "28 g"], ["4 oz", "110 g"], ["8 oz", "225 g"], ["1 lb", "450 g"], ["1 pint", "570 ml"]].map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join("")}</table>
    </div></div>
    <p>“Effort” on each recipe says how much time and care it takes: <b>Easy</b>, <b>Medium</b>, or <b>A bit of a project</b> for the ones worth saving for a quiet afternoon.</p>` });

  const order = Object.keys(book.chapters);
  const cats = [...new Set(recipes.map((r) => r.category))].sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
  return { css, blocks, cats };
}

const PAGINATE = String.raw`
(async ({ blocks, minPages }) => {
  await document.fonts.ready;
  const book = document.getElementById("book");
  const pages = [];
  const contents = [];
  const toc = [];
  function page(kind) {
    const n = pages.length + 1;
    const el = document.createElement("section");
    el.className = "page " + (n % 2 ? "recto" : "verso") + " " + kind;
    el.innerHTML = '<div class="trim"><div class="body"></div></div>';
    book.appendChild(el);
    pages.push(el);
    return { el, n, body: el.querySelector(".body"), trim: el.querySelector(".trim") };
  }
  function folio(p, label) {
    const f = document.createElement("div");
    f.className = "folio";
    f.innerHTML = p.n % 2 ? (label ? label + "<b>" + p.n + "</b>" : "<b>" + p.n + "</b>") : "<b>" + p.n + "</b>" + (label || "");
    p.trim.appendChild(f);
  }
  function notes() { const p = page("notes"); p.body.innerHTML = '<h2>Notes</h2><div class="lines"></div>'; folio(p, ""); }
  // Next page should be recto (odd) or verso (even): fill the gap with a notes page.
  function padTo(odd) { if (((pages.length + 1) % 2 === 1) !== odd) notes(); }
  const imgs = [];
  for (const b of blocks) {
    if (b.kind === "blank") { page("blank"); continue; }
    if (b.kind === "contents") { padTo(true); const p = page("contents"); contents.push(p); continue; }
    if (b.kind === "chapter") {
      padTo(true);
      const p = page("chapter");
      p.body.innerHTML = b.html;
      toc.push({ name: b.name, recipes: [] });
      continue;
    }
    if (b.kind === "recipe") {
      padTo(false); // photo on the left, method on the right
      const r = b;
      const p = page("photo-page");
      p.el.innerHTML = '<div class="photo' + (r.photo ? "" : " ph") + '"></div><div class="head">' + r.head + '</div><div class="trim"></div>';
      p.trim = p.el.querySelector(".trim");
      if (r.photo) { p.el.querySelector(".photo").style.backgroundImage = "url('" + r.photo + "')"; imgs.push(r.photo); }
      // Shrink the photo until the title and ingredients fit under it.
      const head = p.el.querySelector(".head");
      let h = p.el.querySelector(".photo").getBoundingClientRect().height / 96;
      // Keep 0.3 in spare: print can balance the two ingredient columns a line differently from screen.
      const over = () => { const hb = head.getBoundingClientRect().bottom; return head.scrollHeight > head.clientHeight + 1 || [...head.querySelectorAll("li")].some((li) => li.getBoundingClientRect().bottom > hb - 29); };
      while (over() && h > 3.2) { h -= 0.1; p.el.style.setProperty("--photo-h", h.toFixed(2) + "in"); }
      if (over()) console.warn("ingredients overflow: " + r.title);
      folio(p, "");
      toc[toc.length - 1].recipes.push({ title: r.titleEsc, page: p.n });
      // Method pages: fill two columns, carry on to more pages, then Oma's tip at the end.
      let steps = r.steps.slice(), start = 0, first = true, tipLeft = !!r.tip;
      // First try to fit the whole method and tip on one page, with slightly smaller type if needed.
      let pre = page("method-page");
      for (const size of [10.5, 10, 9.5]) {
        pre.body.innerHTML = '<div class="running">' + r.titleEsc + '</div><div class="method balanced"><h3>Method</h3><ol>' + steps.map((x) => "<li>" + x.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]) + "</li>").join("") + "</ol>" + (r.tip ? '<div class="tip"><div class="label">' + r.tipLabel + '</div><div class="hand">' + r.tip + "</div></div>" : "") + "</div>";
        const box = pre.body.querySelector(".method");
        box.style.setProperty("--method-h", (pre.body.clientHeight - pre.body.querySelector(".running").offsetHeight - 18) + "px");
        box.style.setProperty("--step-size", size + "pt");
        box.classList.remove("balanced");
        if (box.scrollWidth <= box.clientWidth + 1) { box.classList.add("balanced"); if (box.scrollWidth > box.clientWidth + 1) box.classList.remove("balanced"); folio(pre, ""); steps = []; tipLeft = false; first = false; pre = null; break; }
      }
      while (steps.length || tipLeft || first) {
        const m = pre || page("method-page");
        pre = null;
        m.body.innerHTML = '<div class="running">' + r.titleEsc + (first ? "" : " · continued") + '</div><div class="method">' + (first ? "<h3>Method</h3>" : "") + '<ol></ol></div>';
        const box = m.body.querySelector(".method");
        const ol = box.querySelector("ol");
        box.style.setProperty("--method-h", (m.body.clientHeight - m.body.querySelector(".running").offsetHeight - 18) + "px");
        ol.style.setProperty("--start", start);
        // Keep 0.3 in spare: print can balance the two ingredient columns a line differently from screen.
      const over = () => box.scrollWidth > box.clientWidth + 1;
        let placed = 0;
        for (const s of steps) {
          const li = document.createElement("li"); li.textContent = s; ol.appendChild(li);
          if (over()) { li.remove(); break; }
          placed++;
        }
        if (!placed && steps.length) { console.warn("step too long: " + r.title); placed = 1; }
        steps = steps.slice(placed); start += placed;
        if (!steps.length && tipLeft) {
          const t = document.createElement("div"); t.className = "tip";
          t.innerHTML = '<div class="label">' + r.tipLabel + '</div><div class="hand">' + r.tip + '</div>';
          box.appendChild(t);
          if (over() && placed) t.remove(); else tipLeft = false;
        }
        if (!steps.length && !tipLeft) { box.classList.add("balanced"); if (over()) box.classList.remove("balanced"); }
        folio(m, "");
        first = false;
      }
      continue;
    }
    const p = page(b.kind);
    p.body.innerHTML = b.html || "";
    if (b.kind === "kitchen" || b.kind === "intro") folio(p, "");
  }
  while (pages.length < minPages || pages.length % 2) notes();
  // Contents, now that page numbers are known.
  for (const p of contents) {
    let html = '<h2>Contents</h2><div class="toc">';
    for (const c of toc) {
      html += '<section><h3>' + c.name + '</h3><ol>' + c.recipes.map((r) => '<li><span>' + r.title + '</span><span class="dots"></span><span class="n">' + r.page + '</span></li>').join("") + "</ol></section>";
    }
    html += "</div>";
    p.body.innerHTML = html;
    if (p.body.scrollHeight > p.body.clientHeight + 1) console.warn("contents overflow: split it");
  }
  await Promise.all(imgs.map((src) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = src; })));
  return pages.length;
})`;

// ---------- main ----------
// book.json categoryOf can place a recipe in a different chapter for the book only.
const recipes = (await loadRecipes()).map((r) => ({ ...r, category: (book.categoryOf || {})[r.slug] || r.category }));
console.log(`${recipes.length} recipes`);
const photos = {};
for (const r of recipes) photos[r.slug] = await photoFile(r);
// A print-resolution cover photo (book/cover-art.mjs), if one has been made, replaces the hero's app picture.
if (book.coverImage && (await exists(path.join(ROOT, book.coverImage)))) photos[book.coverPhoto] = pathToFileURL(path.join(ROOT, book.coverImage)).href;

const { css, blocks, cats } = interiorHtml(recipes);
const chapters = cats.map((name) => ({ name, recipes: recipes.filter((r) => r.category === name).sort((a, b) => a.title.localeCompare(b.title)) }));
for (const c of chapters) {
  blocks.push({ kind: "chapter", name: esc(c.name), html: `<div class="eyebrow">Chapter</div><h2>${esc(c.name)}</h2><div class="hand">${esc(book.chapters[c.name] || "")}</div><div class="list">${c.recipes.map((r) => esc(r.title)).join("<br>")}</div>` });
  for (const r of c.recipes) {
    blocks.push({
      kind: "recipe", title: r.title, titleEsc: esc(r.title), photo: photos[r.slug],
      steps: r.steps || [], tip: r.tip ? esc(r.tip) : null, tipLabel: `${esc(book.author)}'s tip`,
      head: `<div class="cat">${esc(r.category)}${r.season ? " · " + esc(r.season) : ""}</div>
        <h2>${esc(r.title)}${r.ai_generated ? '<span class="ai-tag">AI recipe</span>' : ""}</h2>
        ${r.subtitle ? `<div class="subtitle">${esc(r.subtitle)}</div>` : ""}
        <div class="meta">${metaHtml(r)}</div>
        <div class="ingredients"><h3>Ingredients</h3><ul>${(r.ingredients || []).map(ingredientHtml).join("")}</ul></div>`,
    });
  }
}

await mkdir(path.join(OUT, "preview"), { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 } });
const page = await ctx.newPage();
page.on("console", (m) => console.log("[page]", m.text()));
// file:// fonts and photos need a file:// origin.
const htmlFile = path.join(OUT, "interior.html");
await writeFile(htmlFile, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><main id="book"></main></body></html>`);
await page.goto(pathToFileURL(htmlFile).href);
const pageCount = await page.evaluate(`${PAGINATE}(${JSON.stringify({ blocks, minPages: book.minPages })})`);
await page.pdf({ path: path.join(OUT, PRE + "interior.pdf"), width: `${PAGE_W}in`, height: `${TRIM_H + 2 * BLEED}in`, printBackground: true, preferCSSPageSize: true });
console.log(`${PRE}interior.pdf: ${pageCount} pages`);

// Previews: a few pages and a spread.
await page.setViewportSize({ width: Math.round(PAGE_W * 96), height: Math.round((TRIM_H + 2 * BLEED) * 96) });
const sections = await page.$$("section.page");
const want = [0, 4, 5, 6, ...Array.from({ length: Math.min(6, sections.length - 7) }, (_, i) => 7 + i)];
for (const i of want) if (sections[i]) await sections[i].screenshot({ path: path.join(OUT, "preview", `${PRE}page-${String(i + 1).padStart(2, "0")}.png`) });

// Covers: the chosen style as cover.pdf, and every style as a preview to compare.
const spine = COVER.spine(pageCount);
let cover;
for (const style of COVER_STYLES) {
  const c = coverHtml(style, { book, recipes, photos, pages: pageCount, trimW: COVER.panelW, trimH: COVER.panelH, bleed: COVER.edge, hinge: COVER.hinge, barcode: !LULU && !A4, spine, fontsCss: FONTS });
  const file = path.join(OUT, `${PRE}cover-${style}.html`);
  await writeFile(file, c.html);
  await page.setViewportSize({ width: Math.round(c.W * 96), height: Math.round(c.H * 96) });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate("document.fonts.ready");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(OUT, "preview", `${PRE}cover-${style}.png`) });
  if (style === (book.coverStyle || COVER_STYLES[0])) {
    await page.pdf({ path: path.join(OUT, PRE + "cover.pdf"), width: `${c.W}in`, height: `${c.H}in`, printBackground: true, preferCSSPageSize: true });
    cover = { ...c, spine, style };
  }
}
console.log(`${PRE}cover.pdf (${cover.style}): ${cover.W.toFixed(3)} x ${cover.H.toFixed(3)} in, spine ${spine.toFixed(3)} in`);
await writeFile(path.join(OUT, PRE + "kdp.json"), JSON.stringify({ format: HARD ? "Hardcover, case laminate, glossy" : "Paperback", pages: pageCount, trim: `${TRIM_W} x ${TRIM_H} in`, bleed: true, ink: "Premium color, white paper", cover: { width_in: +cover.W.toFixed(3), height_in: +cover.H.toFixed(3), spine_in: +cover.spine.toFixed(3) }, ai_generated_recipes: recipes.filter((r) => r.ai_generated).map((r) => r.title) }, null, 2));
await browser.close();
