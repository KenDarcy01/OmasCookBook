// Cover designs for the KDP paperback wrap: back | spine | front, 0.125 in bleed on all outer edges.
// Each style returns a full HTML document; build.mjs picks one with book.json "coverStyle".
// Keep text 0.5 in from the outer paper edge (0.375 in inside the trim) and clear of the barcode box.

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Fine grain for paper and cloth, drawn in SVG so it prints sharp at any size.
const grain = (freq, opacity, tint = "0 0 0") => `url("data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${tint.split(" ")[0]} 0 0 0 0 ${tint.split(" ")[1]} 0 0 0 0 ${tint.split(" ")[2]} 0 0 0 ${opacity} 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`)}")`;
const linen = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8'><path d='M0 .5H8M0 4.5H8' stroke='#000' stroke-opacity='.10' stroke-width='.6'/><path d='M.5 0V8M4.5 0V8' stroke='#fff' stroke-opacity='.06' stroke-width='.6'/></svg>`)}")`;

export function coverHtml(style, { book, recipes, photos, pages, trimW, trimH, bleed, spine, fontsCss }) {
  const W = 2 * trimW + spine + 2 * bleed, H = trimH + 2 * bleed;
  const panel = trimW + bleed;
  const pick = (slugs) => slugs.map((s) => photos[s]).filter(Boolean);
  const withPhoto = recipes.filter((r) => photos[r.slug]);
  const hero = photos[book.coverPhoto] || photos[withPhoto[0]?.slug];
  const others = withPhoto.filter((r) => r.slug !== book.coverPhoto);
  const featured = pick(book.coverPhotos || []).concat(others.map((r) => photos[r.slug])).filter((v, i, a) => a.indexOf(v) === i);
  const count = recipes.length;
  const spineText = pages >= 80; // KDP only allows spine text from 80 pages up
  const S = (o) => Object.entries(o).map(([k, v]) => `${k}:${v}`).join(";");

  const base = `${fontsCss}
@page { size: ${W}in ${H}in; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-family: "Figtree", sans-serif; }
.wrap { position: relative; width: ${W}in; height: ${H}in; overflow: hidden; }
.back { position: absolute; left: 0; top: 0; width: ${panel}in; height: ${H}in; overflow: hidden; }
.spine { position: absolute; left: ${panel}in; top: 0; width: ${spine}in; height: ${H}in; overflow: hidden; display: flex; align-items: center; justify-content: center; }
.front { position: absolute; right: 0; top: 0; width: ${panel}in; height: ${H}in; overflow: hidden; }
.spine .t { writing-mode: vertical-rl; white-space: nowrap; font-family: "Young Serif", serif; font-size: ${Math.min(18, spine * 72 * 0.55)}pt; }
.spine .t i { font-family: "Caveat", cursive; font-style: normal; margin-left: .3in; }
.barcode { position: absolute; right: .5in; bottom: ${bleed + 0.375}in; width: 2in; height: 1.2in; background: #fff; }
.hand { font-family: "Caveat", cursive; }
.serif { font-family: "Young Serif", serif; font-weight: 400; }
.ph { background-size: cover; background-position: center; }
`;
  const spineHtml = spineText ? `<div class="t">${esc(book.title)}<i>${esc(book.author)}</i></div>` : "";
  const doc = (css, back, front) => `<!doctype html><html><head><meta charset="utf-8"><style>${base}${css}</style></head><body><div class="wrap">
<div class="back">${back}<div class="barcode"></div></div><div class="spine">${spineHtml}</div><div class="front">${front}</div></div></body></html>`;
  const blurb = book.blurb.map((p) => `<p>${esc(p)}</p>`).join("");
  const quote = book.coverQuote || "Make it with love and it will taste right.";

  // A: the cover of a well-kept cloth notebook, with a cream label and an oval photograph.
  if (style === "heirloom") {
    const css = `
.cloth { position: absolute; inset: 0; background-color: #6c2750; background-image: ${grain(0.9, 0.35)}, ${linen}, radial-gradient(120% 90% at 50% 40%, #84345f 0%, #6c2750 55%, #4e1a3a 100%); }
.spine { background: #4e1a3a; color: #f3e6c8; }
.corner { position: absolute; width: 1.15in; height: 1.15in; background: linear-gradient(135deg, #c9a46a, #8d6a36); clip-path: polygon(0 0, 100% 0, 0 100%); opacity: .9; }
.front .corner.tl { left: 0; top: 0; } .front .corner.bl { left: 0; bottom: 0; transform: scaleY(-1); }
.front .corner.tr { right: 0; top: 0; transform: scaleX(-1); } .front .corner.br { right: 0; bottom: 0; transform: scale(-1,-1); }
.label { position: absolute; left: ${0.95}in; right: ${0.95 + bleed}in; top: ${bleed + 0.95}in; bottom: ${bleed + 0.95}in; background: #f8efdc; background-image: ${grain(0.75, 0.18, "0.35 0.2 0.05")}; border-radius: 6px; box-shadow: 0 2px 0 #00000030, 0 12px 30px -10px #00000080, inset 0 0 40px #c9a46a33; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: .5in; color: #3a2132; }
.label::before { content: ""; position: absolute; inset: .16in; border: 1.5px solid #7a2e5a; border-radius: 3px; }
.label::after { content: ""; position: absolute; inset: .23in; border: .6px solid #7a2e5a88; border-radius: 2px; }
.oval { width: 3.7in; height: 4.4in; border-radius: 50%; box-shadow: 0 0 0 5px #f8efdc, 0 0 0 6.5px #c9a46a, 0 10px 24px -8px #3a213280; position: relative; z-index: 1; }
.kicker { margin-top: .32in; font-size: 9pt; font-weight: 700; letter-spacing: .32em; text-transform: uppercase; color: #8d6a36; }
.label h1 { margin: .1in 0 0; font-size: 48pt; line-height: 1; color: #7a2e5a; }
.flour { display: flex; align-items: center; gap: .14in; margin: .14in 0 0; color: #c9a46a; font-size: 12pt; }
.flour::before, .flour::after { content: ""; width: .9in; height: 1px; background: currentColor; }
.label .by { font-size: 40pt; color: #7a2e5a; line-height: .9; margin-top: .04in; }
.back .label { top: ${bleed + 0.95}in; bottom: ${bleed + 2.1}in; padding: .65in .6in; text-align: left; align-items: stretch; justify-content: space-between; }
.back .label h2 { margin: 0; font-size: 22pt; color: #7a2e5a; }
.back .label p { font-size: 11pt; line-height: 1.6; margin: .14in 0 0; }
.back .label .q { margin-top: 0; font-size: 22pt; color: #7a2e5a; line-height: 1.1; }
.back .strip { display: flex; gap: .2in; margin: 0 .15in; }
.back .strip div { flex: 1; aspect-ratio: 1; border-radius: 50%; box-shadow: 0 0 0 3px #f8efdc, 0 0 0 4px #c9a46a; }
.back .corner.tl { left: 0; top: 0; } .back .corner.bl { left: 0; bottom: 0; transform: scaleY(-1); }
.back .site { position: absolute; left: ${bleed + 0.6}in; bottom: ${bleed + 0.55}in; color: #f3e6c8; font-size: 10pt; font-weight: 600; letter-spacing: .08em; }
`;
    const back = `<div class="cloth"></div><div class="corner tl"></div><div class="corner bl"></div>
      <div class="label"><div><h2 class="serif">${esc(book.backTitle || "From Oma's kitchen to yours")}</h2>${blurb}</div>
      <div class="strip">${featured.slice(0, 3).map((p) => `<div class="ph" style="background-image:url('${p}')"></div>`).join("")}</div>
      <div class="hand q">“${esc(quote)}”</div></div><div class="site">omascookbook.app</div>`;
    const front = `<div class="cloth"></div><div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>
      <div class="label"><div class="oval ph" style="background-image:url('${hero}')"></div>
      <div class="kicker">${esc(book.kicker || "Cakes · Puddings · Sunday dinners")}</div>
      <h1 class="serif">${esc(book.title)}</h1><div class="flour">✦</div><div class="hand by">${esc(book.author)}</div></div>`;
    return { html: doc(css, back, front), W, H };
  }

  // B: one big kitchen-table photograph, with a hand-lettered title.
  if (style === "table") {
    const css = `
.front .ph.big { position: absolute; inset: 0; }
.front .shade { position: absolute; inset: 0; background: linear-gradient(to bottom, #1f1218e6 0%, #1f1218a0 26%, #1f121800 52%, #1f121800 70%, #1f1218b0 100%); }
.lock { position: absolute; left: .6in; right: ${0.6 + bleed}in; top: ${bleed + 0.6}in; color: #fffaf2; text-align: center; }
.lock .omas { font-size: 104pt; line-height: .8; color: #f3c853; transform: rotate(-5deg); text-shadow: 0 3px 18px #0007; display: block; margin-bottom: -.08in; }
.lock h1 { margin: 0; font-size: 64pt; line-height: 1; letter-spacing: .02em; text-shadow: 0 3px 22px #0008; }
.lock .tag { margin-top: .18in; font-size: 10pt; font-weight: 700; letter-spacing: .34em; text-transform: uppercase; color: #fffaf2e6; }
.foot { position: absolute; left: .6in; right: ${0.6 + bleed}in; bottom: ${bleed + 0.5}in; display: flex; align-items: flex-end; justify-content: space-between; color: #fffaf2; }
.foot .n { font-size: 11pt; font-weight: 600; letter-spacing: .06em; max-width: 4in; line-height: 1.4; text-shadow: 0 1px 8px #0008; }
.seal { width: 1.35in; height: 1.35in; border-radius: 50%; background: #7a2e5a; display: grid; place-items: center; text-align: center; color: #fffaf2; box-shadow: 0 0 0 3px #f3c853, 0 8px 20px #0006; transform: rotate(8deg); }
.seal b { display: block; font-family: "Young Serif", serif; font-weight: 400; font-size: 26pt; line-height: 1; color: #f3c853; }
.seal span { font-size: 7.5pt; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; }
.spine { background: #241820; color: #f3c853; }
.back { background: #241820; color: #f4ebe0; }
.back .in { position: absolute; left: ${bleed + 0.6}in; right: .6in; top: ${bleed + 0.65}in; }
.back h2 { margin: 0; font-size: 26pt; color: #f3c853; line-height: 1.1; }
.back p { font-size: 11.5pt; line-height: 1.65; margin: .16in 0 0; color: #f4ebe0dd; }
.back .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: .1in; margin-top: .4in; }
.back .grid div { aspect-ratio: 1; border-radius: 4px; }
.back .q { margin-top: .35in; font-size: 24pt; color: #f3c853; line-height: 1.1; }
.back .site { position: absolute; left: ${bleed + 0.6}in; bottom: ${bleed + 0.55}in; font-size: 10pt; font-weight: 600; letter-spacing: .08em; color: #f4ebe0aa; }
`;
    const back = `<div class="in"><h2 class="serif">${esc(book.backTitle || "From Oma's kitchen to yours")}</h2>${blurb}
      <div class="grid">${featured.slice(0, 6).map((p) => `<div class="ph" style="background-image:url('${p}')"></div>`).join("")}</div>
      <div class="hand q">“${esc(quote)}”</div></div><div class="site">omascookbook.app</div>`;
    const front = `<div class="ph big" style="background-image:url('${hero}')"></div><div class="shade"></div>
      <div class="lock"><span class="hand omas">${esc(book.author)}'s</span><h1 class="serif">Cookbook</h1><div class="tag">${esc(book.kicker || "Cakes · Puddings · Sunday dinners")}</div></div>
      <div class="foot"><div class="n">${esc(book.subtitle)}</div><div class="seal"><div><b>${count}</b><span>family<br>recipes</span></div></div></div>`;
    return { html: doc(css, back, front), W, H };
  }

  // C: photographs taped into the front of a lined recipe notebook, title written in by hand.
  const css = `
.paper { position: absolute; inset: 0; background-color: #fbf5e9; background-image: ${grain(0.8, 0.16, "0.35 0.22 0.08")}, repeating-linear-gradient(to bottom, transparent 0 .34in, #9fb7c955 .34in calc(.34in + 1px)); }
.front .margin { position: absolute; top: 0; bottom: 0; left: 1.05in; width: 1.5px; background: #d9727c99; }
.back .margin { position: absolute; top: 0; bottom: 0; right: 1.05in; width: 1.5px; background: #d9727c99; }
.spine { background: #7a2e5a; color: #fbf5e9; }
.print { position: absolute; background: #fff; padding: .12in .12in .42in; box-shadow: 0 1px 2px #0003, 0 10px 22px -8px #0006; }
.print .ph { width: 100%; height: 100%; }
.print .cap { position: absolute; left: .14in; right: .14in; bottom: .07in; font-size: 15pt; color: #4a3a44; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tape { position: absolute; width: 1.1in; height: .32in; background: #f3e3a8b8; box-shadow: 0 1px 2px #0002; }
.title { position: absolute; left: 1.35in; right: ${0.6 + bleed}in; bottom: ${bleed + 0.6}in; color: #7a2e5a; }
.title .omas { font-size: 100pt; line-height: .8; display: block; }
.title h1 { margin: 0; font-size: 60pt; line-height: 1; color: #2a2236; }
.title .u { width: 3.2in; height: .16in; margin: .08in 0 0; background: url("data:image/svg+xml;utf8,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 14'><path d='M3 9 C 60 2, 120 13, 180 6 S 270 4, 297 8' fill='none' stroke='#f3c853' stroke-width='5' stroke-linecap='round'/></svg>")}") no-repeat left / contain; }
.title .sub { margin-top: .14in; font-size: 11.5pt; color: #4a3a44; max-width: 5.2in; line-height: 1.45; }
.back .in { position: absolute; left: ${bleed + 0.6}in; right: 1.35in; top: ${bleed + 0.75}in; color: #2a2236; }
.back h2 { margin: 0; font-size: 34pt; color: #7a2e5a; line-height: 1; font-family: "Caveat", cursive; font-weight: 700; }
.back p { font-size: 11.5pt; line-height: 1.62; margin: .14in 0 0; }
.back .q { margin-top: .3in; font-size: 24pt; color: #7a2e5a; line-height: 1.1; }
.back .site { position: absolute; left: ${bleed + 0.6}in; bottom: ${bleed + 0.55}in; font-size: 10pt; font-weight: 600; letter-spacing: .08em; color: #7a2e5a; }
`;
  const fp = featured;
  const card = (p, cap, s, tape) => `<div class="print" style="${S(s)}"><div class="ph" style="background-image:url('${p}')"></div><div class="hand cap">${esc(cap)}</div>${tape ? `<div class="tape" style="${S(tape)}"></div>` : ""}</div>`;
  const capOf = (p) => (withPhoto.find((r) => photos[r.slug] === p) || {}).title || "";
  const front = `<div class="paper"></div><div class="margin"></div>
    ${card(hero, capOf(hero), { left: "1.35in", top: `${bleed + 0.6}in`, width: "4.4in", height: "3.75in", transform: "rotate(-3deg)", "z-index": 2 }, { left: "1.75in", top: "-.16in", transform: "rotate(-8deg)" })}
    ${fp[0] ? card(fp[0], capOf(fp[0]), { left: "5.3in", top: `${bleed + 0.85}in`, width: "2.35in", height: "2.6in", transform: "rotate(5deg)", "z-index": 3 }, { left: ".75in", top: "-.16in", transform: "rotate(4deg)" }) : ""}
    ${fp[1] ? card(fp[1], capOf(fp[1]), { left: "4.7in", top: `${bleed + 3.75}in`, width: "2.85in", height: "2.4in", transform: "rotate(-2.5deg)", "z-index": 4 }, { right: "-.3in", top: ".5in", transform: "rotate(70deg)" }) : ""}
    ${fp[2] ? card(fp[2], capOf(fp[2]), { left: "1.6in", top: `${bleed + 4.3}in`, width: "2.55in", height: "2.1in", transform: "rotate(3.5deg)", "z-index": 1 }, null) : ""}
    <div class="title"><span class="hand omas">${esc(book.author)}'s</span><h1 class="serif">Cookbook</h1><div class="u"></div><div class="sub">${esc(book.subtitle)}</div></div>`;
  const back = `<div class="paper"></div><div class="margin"></div>
    <div class="in"><h2>${esc(book.backTitle || "From Oma's kitchen to yours")}</h2>${blurb}<div class="hand q">“${esc(quote)}”</div></div>
    ${fp[3] ? card(fp[3], capOf(fp[3]), { left: `${bleed + 0.7}in`, top: `${bleed + 5.0}in`, width: "3.0in", height: "2.55in", transform: "rotate(-4deg)" }, { left: "1in", top: "-.16in", transform: "rotate(-5deg)" }) : ""}
    ${fp[4] ? card(fp[4], capOf(fp[4]), { left: `${bleed + 3.55}in`, top: `${bleed + 4.55}in`, width: "2.7in", height: "2.3in", transform: "rotate(3deg)" }, { right: ".7in", top: "-.16in", transform: "rotate(6deg)" }) : ""}
    <div class="site">omascookbook.app</div>`;
  return { html: doc(css, back, front), W, H };
}

export const COVER_STYLES = ["heirloom", "table", "notebook"];
