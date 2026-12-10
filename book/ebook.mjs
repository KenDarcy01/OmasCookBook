#!/usr/bin/env node
// Builds the Kindle eBook from the live recipes, as a reflowable EPUB 3 that KDP converts for Kindle:
//   book/out/kindle.epub        upload as the eBook manuscript
//   book/out/kindle-cover.jpg   upload as the eBook cover (2000 x 2500 px, the front of the print cover)
// Usage: node book/ebook.mjs [--samples]
// Reflowable, so the reader can change the type size: one file per recipe, no fixed page layout,
// and the public dedication from book.json (never giftDedication).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
import { mkdir, readFile, writeFile, rm, copyFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { coverHtml } from "./covers.mjs";
import { exists, loadRecipes, photoFile, esc, prettyCount, formatAmount, formatMinutes } from "./recipes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const OUT = path.join(HERE, "out");
const DIR = path.join(OUT, "epub");
const useSamples = process.argv.includes("--samples");
const book = JSON.parse(await readFile(path.join(HERE, "book.json"), "utf8"));

const recipes = (await loadRecipes(useSamples)).map((r) => ({ ...r, category: (book.categoryOf || {})[r.slug] || r.category }));
const order = Object.keys(book.chapters);
const cats = [...new Set(recipes.map((r) => r.category))].sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
const chapters = cats.map((name, i) => ({ name, id: `chapter-${i + 1}`, recipes: recipes.filter((r) => r.category === name).sort((a, b) => a.title.localeCompare(b.title)) }));
console.log(`${recipes.length} recipes in ${chapters.length} chapters`);

await rm(DIR, { recursive: true, force: true });
await mkdir(path.join(DIR, "META-INF"), { recursive: true });
await mkdir(path.join(DIR, "OEBPS/images"), { recursive: true });

// Dish pictures: 1000 px wide JPEGs keep the file small (KDP charges delivery per MB at 70% royalty).
let sharp = null;
try { sharp = require("sharp"); } catch { console.warn("sharp not found: pictures are copied as they are"); }
const images = [];
for (const r of recipes) {
  const url = await photoFile(r, useSamples);
  if (!url) continue;
  const name = `${r.slug}.jpg`, dest = path.join(DIR, "OEBPS/images", name);
  if (sharp) await sharp(fileURLToPath(url)).rotate().resize({ width: 1000, withoutEnlargement: true }).jpeg({ quality: 78, mozjpeg: true }).toFile(dest);
  else await copyFile(fileURLToPath(url), dest);
  r.image = `images/${name}`;
  images.push(name);
}

// Cover: the front panel of the print cover, rendered on its own.
const photos = {};
for (const r of recipes) photos[r.slug] = await photoFile(r, useSamples);
if (book.coverImage && (await exists(path.join(ROOT, book.coverImage)))) photos[book.coverPhoto] = pathToFileURL(path.join(ROOT, book.coverImage)).href;
const fontUrl = (p) => pathToFileURL(path.join(ROOT, "node_modules", p)).href;
const FONTS = `
@font-face { font-family: "Young Serif"; src: url("${fontUrl("@fontsource/young-serif/files/young-serif-latin-400-normal.woff2")}"); }
@font-face { font-family: "Caveat"; font-weight: 400; src: url("${fontUrl("@fontsource/caveat/files/caveat-latin-400-normal.woff2")}"); }
@font-face { font-family: "Caveat"; font-weight: 700; src: url("${fontUrl("@fontsource/caveat/files/caveat-latin-700-normal.woff2")}"); }
@font-face { font-family: "Figtree"; font-weight: 300 900; src: url("${fontUrl("@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2")}"); }`;
const TRIM_W = 8, TRIM_H = 10, PX_W = 2000;
const c = coverHtml(book.coverStyle || "table", { book, recipes, photos, pages: 0, trimW: TRIM_W, trimH: TRIM_H, bleed: 0, spine: 0, barcode: false, fontsCss: FONTS });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Math.round(c.W * 96), height: Math.round(c.H * 96) }, deviceScaleFactor: PX_W / (TRIM_W * 96) });
const coverFile = path.join(OUT, "kindle-cover.html");
await writeFile(coverFile, c.html);
await page.goto(pathToFileURL(coverFile).href);
await page.evaluate("document.fonts.ready");
await page.waitForLoadState("networkidle");
const coverJpg = path.join(OUT, "kindle-cover.jpg");
await page.screenshot({ path: coverJpg, type: "jpeg", quality: 92, clip: { x: TRIM_W * 96, y: 0, width: TRIM_W * 96, height: TRIM_H * 96 } });
await browser.close();
await copyFile(coverJpg, path.join(DIR, "OEBPS/images/cover.jpg"));
console.log(`kindle-cover.jpg: ${PX_W} x ${Math.round(PX_W * TRIM_H / TRIM_W)} px`);

// ---------- text ----------
const CSS = `
body { font-family: serif; line-height: 1.5; margin: 0 4%; }
h1, h2, h3 { font-weight: normal; color: #7a2e5a; line-height: 1.2; }
h1 { font-size: 2.2em; text-align: center; margin: 2em 0 .3em; }
h2 { font-size: 1.7em; margin: .6em 0 .2em; }
h3 { font-size: 1.15em; margin: 1.2em 0 .4em; text-transform: uppercase; letter-spacing: .06em; }
p { margin: 0 0 .8em; text-indent: 0; }
.center { text-align: center; }
.sub { text-align: center; font-style: italic; color: #685e6d; }
.author { text-align: center; font-size: 1.6em; color: #7a2e5a; margin-top: 2em; }
.small { font-size: .85em; color: #685e6d; }
.dedication { font-style: italic; margin-top: 3em; }
.sign { font-style: italic; color: #7a2e5a; font-size: 1.2em; }
.chapter { text-align: center; page-break-before: always; margin-top: 3em; }
.chapter .eyebrow { text-transform: uppercase; letter-spacing: .2em; font-size: .8em; color: #685e6d; }
.chapter .line { font-style: italic; color: #7a2e5a; }
.recipe { page-break-before: always; }
.cat { text-transform: uppercase; letter-spacing: .12em; font-size: .75em; color: #685e6d; margin: 0; }
.recipe .subtitle { font-style: italic; color: #685e6d; margin-top: 0; }
.pic { margin: .8em 0; text-align: center; }
.pic img { width: 100%; height: auto; }
.meta { font-size: .9em; color: #685e6d; }
.meta b { color: #2a2236; }
ul.ing { padding-left: 1.2em; margin: 0; }
ul.ing li { margin: .25em 0; }
ol.method { padding-left: 1.4em; margin: 0; }
ol.method li { margin: .5em 0; }
.tip { margin: 1.4em 0 0; padding: .6em .9em; border-left: 4px solid #f3c853; background: #fff6dc; }
.tip .label { font-size: .8em; text-transform: uppercase; letter-spacing: .1em; color: #7a2e5a; font-weight: bold; margin-bottom: .2em; }
.ai { font-size: .7em; color: #7a2e5a; border: 1px solid #7a2e5a; padding: 0 .3em; vertical-align: middle; }
table { border-collapse: collapse; margin: .5em 0 1.2em; }
th, td { border-bottom: 1px solid #eadfd2; padding: .25em .8em .25em 0; text-align: left; }
nav ol { list-style: none; padding-left: 0; }
nav ol ol { padding-left: 1.2em; }
`;
const xhtml = (title, body, extra = "") => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en-GB" lang="en-GB">
<head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/>${extra}</head>
<body>
${body}
</body>
</html>`;
const paras = (text) => text.split(/\n\n/).map((p) => `<p>${esc(p).replace(/\n/g, "<br/>")}</p>`).join("\n");

const files = []; // { id, href, title, body, props }
const add = (id, title, body, opts = {}) => files.push({ id, href: `${id}.xhtml`, title, body, ...opts });

add("cover", book.title, `<div class="center"><img src="images/cover.jpg" alt="${esc(book.title)}" style="max-width:100%;height:auto"/></div>`, { linear: true });
add("title", book.title, `<h1>${esc(book.title)}</h1><p class="sub">${esc(book.subtitle)}</p><p class="author">${esc(book.author)}</p>`);
const aiCount = recipes.filter((r) => r.ai_generated).length;
add("copyright", "Copyright", `<div class="small">
<p><b>${esc(book.title)}</b><br/>by ${esc(book.author)}</p>
<p>Copyright © ${book.year} ${esc(book.author)}. All rights reserved. No part of this book may be reproduced in any form without permission, except for short quotations in reviews.</p>
<p>The recipes come from ${esc(book.author)}'s own handwritten recipe book. They were typed up and tidied with the help of an AI assistant.${aiCount ? ` ${aiCount === 1 ? "One recipe, marked “AI recipe”, was" : `${aiCount} recipes, marked “AI recipe”, were`} written with an AI assistant at ${esc(book.author)}'s request.` : ""}</p>
<p>The dish pictures are illustrations made with AI image tools from each recipe. They show how a dish might look, not a photograph of ${esc(book.author)}'s own baking.</p>
<p>Oven temperatures are for conventional ovens. For a fan oven, turn the heat down by 20°C. Always check that ingredients are suitable for anyone with allergies.</p>
<p>Recipes, an app and more at omascookbook.app</p>
<p>Independently published</p></div>`);
add("dedication", "Dedication", `<div class="dedication">${paras(book.dedication)}</div>`);
add("intro", `A note from ${book.author}`, `<h2>A note from ${esc(book.author)}</h2>${book.intro.map((p) => `<p>${esc(p)}</p>`).join("\n")}<p class="sign">— ${esc(book.author)}</p>`);
add("kitchen", `In ${book.author}'s kitchen`, `<h2>In ${esc(book.author)}'s kitchen</h2>
<p>Amounts are given in grams and millilitres. Where ${esc(book.author)} wrote something else, like “8oz” or “a good handful”, the recipe says so.</p>
<h3>Oven temperatures</h3>
<table><tr><th>°C</th><th>Fan °C</th><th>Gas</th><th>°F</th></tr>
${[[140, 120, 1, 275], [150, 130, 2, 300], [160, 140, 3, 325], [180, 160, 4, 350], [190, 170, 5, 375], [200, 180, 6, 400], [220, 200, 7, 425], [230, 210, 8, 450]].map((r) => `<tr>${r.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("\n")}</table>
<h3>Spoons and cups</h3>
<table>${[["1 tsp", "5 ml"], ["1 tbsp", "15 ml"], ["1 cup", "240 ml"], ["1 oz", "28 g"], ["4 oz", "110 g"], ["8 oz", "225 g"], ["1 lb", "450 g"], ["1 pint", "570 ml"]].map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join("\n")}</table>
<p>“Effort” on each recipe says how much time and care it takes: <b>Easy</b>, <b>Medium</b>, or <b>A bit of a project</b> for the ones worth saving for a quiet afternoon.</p>`);

function recipeBody(r) {
  const meta = [];
  if (r.yield_amount) meta.push(`<b>Makes</b> ${esc(prettyCount(Number(r.yield_amount)))} ${esc(r.yield_unit || "")}`);
  if (r.oven_c) meta.push(`<b>Oven</b> ${r.oven_c}°C${r.gas_mark ? `, gas ${esc(r.gas_mark)}` : ""}`);
  const t = formatMinutes(r.total_minutes);
  if (t) meta.push(`<b>Time</b> ${t}`);
  if (r.difficulty) meta.push(`<b>Effort</b> ${esc(r.difficulty)}`);
  const ing = (r.ingredients || []).map((i) => {
    const amt = formatAmount(i.amount, i.unit) || i.original || "";
    return `<li>${amt ? `<b>${esc(amt)}</b> ` : ""}${esc(i.name)}${i.note ? `, <i>${esc(i.note)}</i>` : ""}</li>`;
  }).join("\n");
  return `<div class="recipe">
<p class="cat">${esc(r.category)}${r.season ? " · " + esc(r.season) : ""}</p>
<h2>${esc(r.title)}${r.ai_generated ? ' <span class="ai">AI recipe</span>' : ""}</h2>
${r.subtitle ? `<p class="subtitle">${esc(r.subtitle)}</p>` : ""}
${r.image ? `<div class="pic"><img src="${r.image}" alt="${esc(r.title)}"/></div>` : ""}
${meta.length ? `<p class="meta">${meta.join(" · ")}</p>` : ""}
<h3>Ingredients</h3>
<ul class="ing">
${ing}
</ul>
<h3>Method</h3>
<ol class="method">
${(r.steps || []).map((s) => `<li>${esc(s)}</li>`).join("\n")}
</ol>
${r.tip ? `<div class="tip"><div class="label">${esc(book.author)}'s tip</div>${esc(r.tip)}</div>` : ""}
</div>`;
}
for (const ch of chapters) {
  add(ch.id, ch.name, `<div class="chapter"><p class="eyebrow">Chapter</p><h1>${esc(ch.name)}</h1><p class="line">${esc(book.chapters[ch.name] || "")}</p></div>`);
  for (const r of ch.recipes) add(`r-${r.slug}`, r.title, recipeBody(r), { chapter: ch.id });
}

// Contents: an EPUB 3 nav (also shown in the book as a page) and an NCX for older Kindle readers.
const navList = `<ol>
<li><a href="intro.xhtml">A note from ${esc(book.author)}</a></li>
<li><a href="kitchen.xhtml">In ${esc(book.author)}'s kitchen</a></li>
${chapters.map((ch) => `<li><a href="${ch.id}.xhtml">${esc(ch.name)}</a>
<ol>${ch.recipes.map((r) => `<li><a href="r-${r.slug}.xhtml">${esc(r.title)}</a></li>`).join("\n")}</ol></li>`).join("\n")}
</ol>`;
const navBody = `<nav epub:type="toc" id="toc"><h2>Contents</h2>${navList}</nav>
<nav epub:type="landmarks" hidden="hidden"><ol>
<li><a epub:type="cover" href="cover.xhtml">Cover</a></li>
<li><a epub:type="toc" href="nav.xhtml">Contents</a></li>
<li><a epub:type="bodymatter" href="intro.xhtml">Start</a></li>
</ol></nav>`;

const uid = "urn:uuid:7b1f3c1e-6f1a-4d1e-9a51-0a4d0e0b0c01"; // stays the same across rebuilds
const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const spineFiles = [files[0], files[1], files[2], files[3], { id: "nav", href: "nav.xhtml" }, ...files.slice(4)];
const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en-GB">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${uid}</dc:identifier>
<dc:title>${esc(book.title)}</dc:title>
<dc:creator>${esc(book.author)}</dc:creator>
<dc:language>en-GB</dc:language>
<dc:description>${esc(book.blurb.join(" "))}</dc:description>
<dc:date>${book.year}</dc:date>
<meta property="dcterms:modified">${now}</meta>
<meta name="cover" content="cover-image"/>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
<item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
${images.map((n, i) => `<item id="img-${i + 1}" href="images/${n}" media-type="image/jpeg"/>`).join("\n")}
${files.map((f) => `<item id="${f.id}" href="${f.href}" media-type="application/xhtml+xml"/>`).join("\n")}
</manifest>
<spine toc="ncx">
${spineFiles.map((f) => `<itemref idref="${f.id}"/>`).join("\n")}
</spine>
<guide><reference type="cover" title="Cover" href="cover.xhtml"/><reference type="toc" title="Contents" href="nav.xhtml"/><reference type="text" title="Start" href="intro.xhtml"/></guide>
</package>`;
let play = 0;
const np = (id, label, href, kids = "") => `<navPoint id="${id}" playOrder="${++play}"><navLabel><text>${esc(label)}</text></navLabel><content src="${href}"/>${kids}</navPoint>`;
const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="2"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>${esc(book.title)}</text></docTitle>
<navMap>
${np("n-intro", `A note from ${book.author}`, "intro.xhtml")}
${np("n-kitchen", `In ${book.author}'s kitchen`, "kitchen.xhtml")}
${chapters.map((ch) => np(`n-${ch.id}`, ch.name, `${ch.id}.xhtml`, ch.recipes.map((r) => np(`n-${r.slug}`, r.title, `r-${r.slug}.xhtml`)).join(""))).join("\n")}
</navMap>
</ncx>`;

await writeFile(path.join(DIR, "mimetype"), "application/epub+zip");
await writeFile(path.join(DIR, "META-INF/container.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
await writeFile(path.join(DIR, "OEBPS/content.opf"), opf);
await writeFile(path.join(DIR, "OEBPS/toc.ncx"), ncx);
await writeFile(path.join(DIR, "OEBPS/style.css"), CSS);
await writeFile(path.join(DIR, "OEBPS/nav.xhtml"), xhtml("Contents", navBody));
for (const f of files) await writeFile(path.join(DIR, "OEBPS", f.href), xhtml(f.title, f.body));

// The mimetype file must come first and uncompressed.
const epub = path.join(OUT, "kindle.epub");
await rm(epub, { force: true });
execFileSync("zip", ["-X0q", epub, "mimetype"], { cwd: DIR });
execFileSync("zip", ["-X9rqD", epub, "META-INF", "OEBPS"], { cwd: DIR });
const { size } = await import("node:fs").then((fs) => fs.promises.stat(epub));
console.log(`kindle.epub: ${files.length} sections, ${images.length} pictures, ${(size / 1048576).toFixed(1)} MB`);
