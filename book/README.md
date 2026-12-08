# Oma's Cookbook: the print book (Amazon KDP)

`node book/build.mjs` builds the book from the published recipes in Supabase.
`node book/build.mjs --samples` uses the sample recipes in `lib/samples.ts` (no network), for layout work.
On GitHub, run **Actions → Print book (KDP) → Run workflow** and download the `kdp-book` artifact.

Output in `book/out/`:

| File | What it is |
|---|---|
| `interior.pdf` | The pages: 8 × 10 in trim with bleed (8.25 × 10.25 in pages) |
| `cover.pdf` | Back, spine and front in one wrap, sized for the page count |
| `kdp.json` | Page count, cover size, and which recipes need the AI-text disclosure |
| `preview/` | PNGs of a few pages and the cover |

Words that are not recipes (title, subtitle, Oma's note, dedication, back-cover blurb, chapter lines) live in `book.json`.

## KDP settings to choose when uploading

- Hardcover (`hardcover-interior.pdf`, `hardcover-cover.pdf`, from `node book/build.mjs --hardcover`): **Premium color ink,
  white paper**, trim **8.25 × 11 in** (KDP has no 8 × 10 hardback), **Bleed** on, case laminate, Glossy.
  The wrap follows KDP's calculator: boards 0.197 in wider and 0.236 in taller than the trim, 0.591 in wrap,
  spine = pages × 0.002347 + 0.189 in, 0.4 in hinge kept clear. Check it against KDP's own cover template.
- Paperback, **Premium color ink, white paper**, trim **8 × 10 in**, **Bleed** on, cover finish Glossy (or Matte).
- ISBN: KDP's free ISBN (imprint "Independently published").
- AI-generated content: **Yes**. Images: all dish pictures are AI-generated.
  Text: AI-assisted for recipes tidied from Oma's handwriting (no disclosure needed); AI-generated for any recipe
  listed under `ai_generated_recipes` in `kdp.json`.
- KDP prints the barcode in the white box at the bottom right of the back cover.

## Before publishing for real

- Dish pictures come from the app at 1024 px wide, about 130 DPI across a full page. KDP asks for 300 DPI,
  so redraw them at 2K–4K for print first.
- Leave out or rewrite in Oma's words any recipe copied from a published book or website.
