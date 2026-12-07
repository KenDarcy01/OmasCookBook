#!/usr/bin/env node
// Paints the front-cover photo for the print book at print resolution (Gemini, 4K, portrait 3:4)
// and saves it as book/art/cover.jpg, which build.mjs uses for the cover in place of the app's 1K picture.
// Needs GEMINI_API_KEY (a GitHub Actions secret). Run from Actions: Print book → cover_art.
// The prompt is in book.json "coverArtPrompt".
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const book = JSON.parse(await readFile(path.join(HERE, "book.json"), "utf8"));
const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error("Add the GEMINI_API_KEY repository secret first.");
const model = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image";
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
  method: "POST",
  headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
  body: JSON.stringify({
    contents: [{ parts: [{ text: book.coverArtPrompt }] }],
    generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "3:4", imageSize: "4K" } },
  }),
});
const data = await res.json();
if (!res.ok) throw new Error(`Gemini ${res.status}: ${JSON.stringify(data).slice(0, 500)}`);
const part = (data.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
if (!part) throw new Error(`No image: ${JSON.stringify(data).slice(0, 500)}`);
await mkdir(path.join(HERE, "art"), { recursive: true });
const buf = Buffer.from(part.inlineData.data, "base64");
await writeFile(path.join(HERE, "art", "cover.jpg"), buf);
console.log(`book/art/cover.jpg: ${buf.length} bytes (${part.inlineData.mimeType})`);
