"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiPicture } from "@/components/AiPicture";
import { AskForRecipe, type WrittenRecipe } from "@/components/AskForRecipe";
import { handOverPicture } from "@/lib/pendingPicture";
import { createRecipe, cropDishPhoto, makePicture, photoUrl, shrinkImage, tidyRecipe, uploadImage } from "@/lib/data";
import { RecipeFields } from "@/components/RecipeFields";
import type { RecipeDraft } from "@/lib/recipe";
import { useUnsavedWarning } from "@/lib/useUnsavedWarning";

// Work in progress is kept on this device, so a closed tab or a lost signal doesn't lose Oma's typing.
const WIP_KEY = "oma-cookbook:v1:add-draft";
// `from`: "dish" when the AI worked the recipe out from a photo of a dish (so it's marked as written by AI unless Oma says not).
type Meta = { original_text: string | null; card_image_path: string | null; ai_generated?: boolean; from?: "card" | "dish" };
type Wip = { text: string; draft: RecipeDraft | null; picture: string | null; meta: Meta };
const NO_META: Meta = { original_text: null, card_image_path: null, ai_generated: false };

/** The three ways in. Each one is a different job, so the page only shows the one picked. */
type Mode = "card" | "ask" | "dish";
const MODES: { id: Mode; icon: string; title: string; blurb: string }[] = [
  { id: "card", icon: "📖", title: "Oma's own recipe", blurb: "Photograph a recipe card or page, or type it in. I'll tidy it up." },
  { id: "ask", icon: "🎙", title: "Ask for a recipe", blurb: "Say what you're making and I'll write a new recipe and save it." },
  { id: "dish", icon: "🍽", title: "Copy a dish", blurb: "Snap a dish you're enjoying and I'll work out a recipe for you to check." },
];

export function AddRecipe() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [cards, setCards] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState<"tidy" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecipeDraft | null>(null);
  const [meta, setMeta] = useState<Meta>(NO_META);

  // A photo of the dish found on the card, if there was one.
  const [dish, setDish] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => () => { if (dish) URL.revokeObjectURL(dish.url); }, [dish]);

  // A picture of the finished dish made from the recipe (Claude + Gemini). It's the recipe's photo by default;
  // Oma can use the card's photo instead, or take her own in the photo studio after saving.
  const [picture, setPicture] = useState<string | null>(null);
  const [picBusy, setPicBusy] = useState(false);
  const [picError, setPicError] = useState<string | null>(null);
  const [photoChoice, setPhotoChoice] = useState<"picture" | "card" | "own">("picture");
  const picRun = useRef(0);

  const picPromise = useRef<Promise<string | null> | null>(null);
  async function paint(recipe: RecipeDraft, wish = ""): Promise<string | null> {
    const run = ++picRun.current;
    setPicBusy(true);
    setPicError(null);
    try {
      const path = await makePicture(recipe, wish);
      if (run !== picRun.current) return path;
      setPicture(path);
      setPhotoChoice("picture");
      return path;
    } catch (e) {
      if (run === picRun.current) setPicError((e as Error).message);
      return null;
    } finally {
      if (run === picRun.current) setPicBusy(false);
    }
  }

  // Bring back unfinished work from last time, then keep saving it as Oma goes.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const wip = JSON.parse(localStorage.getItem(WIP_KEY) ?? "null") as Wip | null;
      if (wip && (wip.text || wip.draft)) {
        setText(wip.text);
        setDraft(wip.draft);
        setPicture(wip.picture);
        setMeta(wip.meta);
        setMode("card");
      }
    } catch { /* nothing saved */ }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      if (!text.trim() && !draft) localStorage.removeItem(WIP_KEY);
      else localStorage.setItem(WIP_KEY, JSON.stringify({ text, draft, picture, meta } satisfies Wip));
    } catch { /* storage full or blocked */ }
  }, [restored, text, draft, picture, meta]);
  useUnsavedWarning(Boolean(text.trim() || draft) && busy !== "save");

  function startOver() {
    setText("");
    setDraft(null);
    setPicture(null);
    setPicError(null);
    setCards([]);
    setDish(null);
    setMeta(NO_META);
  }
  useEffect(() => {
    const urls = cards.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach(URL.revokeObjectURL);
  }, [cards]);

  // A photo of the recipe starts the tidy-up straight away. Adding the back of the card starts it again
  // with both photos, and the older run's answer is thrown away.
  function addCards(files: FileList | null) {
    const picked = Array.from(files ?? []);
    if (!picked.length) return;
    const all = [...cards, ...picked];
    setCards(all);
    setDish(null);
    setMeta((m) => ({ ...m, card_image_path: null }));
    void tidy(all);
  }

  const tidyRun = useRef(0);
  async function tidy(photos: File[] = cards) {
    const run = ++tidyRun.current;
    setBusy("tidy");
    setError(null);
    try {
      const small = await Promise.all(photos.map((c) => shrinkImage(c)));
      const { draft: result, dishPhoto } = await tidyRecipe(text, small);
      if (run !== tidyRun.current) return;
      const found = dishPhoto && small[dishPhoto.card] ? await cropDishPhoto(small[dishPhoto.card], dishPhoto).catch(() => null) : null;
      setDish(found ? { blob: found, url: URL.createObjectURL(found) } : null);
      // The card photo is only used for the tidy-up; it isn't stored on the recipe.
      setDraft(result);
      setMeta({ original_text: text.trim() || null, card_image_path: null, ai_generated: false });
      setPicture(null);
      setPhotoChoice("picture");
      picPromise.current = paint(result);
    } catch (e) {
      if (run === tidyRun.current) setError((e as Error).message);
    } finally {
      if (run === tidyRun.current) setBusy(null);
    }
  }

  // Copy a dish: the recipe comes back as a draft to check, with its own picture on the way and the
  // photo of the dish offered as the recipe's photo instead.
  function written(w: WrittenRecipe) {
    setDraft(w.draft);
    setMeta({ original_text: w.asked, card_image_path: null, ai_generated: true, from: "dish" });
    setDish(w.photo ? { blob: w.photo, url: URL.createObjectURL(w.photo) } : null);
    setPicture(null);
    setPhotoChoice("picture");
    picPromise.current = paint(w.draft);
    requestAnimationFrame(() => document.getElementById("draft-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function save() {
    if (!draft) return;
    setBusy("save");
    setError(null);
    const rest: Omit<RecipeDraft, "questions"> & { questions?: string[] } = { ...draft };
    delete rest.questions;
    const cleaned = { ...rest, ingredients: rest.ingredients.filter((i) => i.name.trim()), steps: rest.steps.filter((s) => s.trim()) };
    try {
      const photo_path =
        photoChoice === "picture" ? picture : photoChoice === "card" && dish ? await uploadImage("photos", dish.blob) : null;
      const { from: _from, ...stored } = meta;
      void _from;
      const slug = await createRecipe(cleaned, { ...stored, ai_generated: Boolean(meta.ai_generated), photo_path });
      try { localStorage.removeItem(WIP_KEY); } catch { /* ignore */ }
      // The picture is still being made: save now and let the recipe page put it on when it's ready.
      if (!photo_path && waitingForPicture && picPromise.current) {
        handOverPicture(slug, picPromise.current);
        router.push(`/recipe/?slug=${encodeURIComponent(slug)}&new=1`);
        return;
      }
      // With the card's own photo in place, go straight to the recipe; otherwise on to the photo studio.
      router.push(`${photo_path ? "/recipe/" : "/recipe/photo/"}?slug=${encodeURIComponent(slug)}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }


  const ready = text.trim().length > 0 || cards.length > 0;
  const fromDish = meta.from === "dish";
  const waitingForPicture = picBusy && photoChoice === "picture";
  const willHavePhoto = (photoChoice === "picture" && Boolean(picture)) || (photoChoice === "card" && Boolean(dish));

  return (
    <div className={`add${mode === "ask" || (mode === "dish" && !draft) ? " single" : ""}`}>
      <section className="panel" aria-labelledby="in-h">
        <h1 id="in-h" style={{ fontSize: 30 }}>Add a recipe</h1>

        <div className={`modes${mode ? " picked" : ""}`} role="radiogroup" aria-label="How would you like to add it?">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              className={`mode${mode === m.id ? " on" : ""}`}
              disabled={busy !== null}
              onClick={() => { setMode(m.id); setError(null); }}
            >
              <span className="mode-icon" aria-hidden>{m.icon}</span>
              <b>{m.title}</b>
              <span className="mode-blurb">{m.blurb}</span>
            </button>
          ))}
        </div>

        {!mode && <p className="muted" style={{ margin: 0 }}>Pick one to start. You can check and change everything before it&apos;s saved.</p>}

        {mode === "card" && (
          <>
          <div className={`drop${cards.length ? " has" : ""}`}>
            {cards.length ? (
              <>
                <div className="thumbs">{previews.map((u, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={u} alt={`Card photo ${i + 1}`} />
                ))}</div>
                <span className="small">{cards.length === 1 ? "Got it. Add the back of the card too if there is one." : `${cards.length} photos ready.`}</span>
              </>
            ) : (
              <>
                <b>Snap a photo of the recipe</b>
                <span className="small">A card, a cookbook page, both sides are fine. The card is kept as a keepsake.</span>
              </>
            )}
            <div className="photo-btns">
              <label className="btn take-photo">
                <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addCards(e.target.files); e.target.value = ""; }} />
                📷 {cards.length ? "Take another" : "Take a photo"}
              </label>
              <label className="btn alt">
                <input type="file" accept="image/*" multiple hidden onChange={(e) => { addCards(e.target.files); e.target.value = ""; }} />
                🖼 Choose from photos
              </label>
              {cards.length > 0 && (
                <button type="button" className="btn alt small" onClick={() => { tidyRun.current++; setBusy(null); setCards([]); setDish(null); setMeta((m) => ({ ...m, card_image_path: null })); }}>Remove photos</button>
              )}
            </div>
          </div>

          <div className="field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <label htmlFor="recipe-text">{cards.length ? "Anything to add? (optional)" : "Or type or paste it"}</label>
            </div>
            <textarea
              id="recipe-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"Apple tart. 8oz plain flour, 4oz butter, pinch of salt, a little cold water…\n\nWrite it any way you like. I'll tidy it up."}
              style={cards.length ? { minHeight: 100 } : undefined}
            />
          </div>

          <button type="button" className="btn" onClick={() => tidy()} disabled={!ready || busy !== null}>
            {busy === "tidy" ? <><span className="spinner" /> Reading your recipe…</> : draft && !meta.ai_generated ? "Tidy it up again" : "✦ Tidy it up"}
          </button>
          </>
        )}

        {mode === "ask" && <AskForRecipe kind="ask" />}
        {mode === "dish" && <AskForRecipe kind="dish" onWritten={written} />}

        {mode === "card" && error && <div className="error" role="alert">{error}</div>}
        {mode === "card" && text.trim() && !draft && busy === null && (
          <button type="button" className="btn alt small" style={{ justifySelf: "start" }} onClick={() => { if (window.confirm("Clear this recipe and start again?")) startOver(); }}>
            Start over
          </button>
        )}
      </section>

      {(mode === "card" || !mode || (mode === "dish" && draft)) && <section id="draft-panel" className={`panel${draft ? "" : " placeholder"}`} aria-labelledby="out-h" style={{ background: draft ? "#fff" : "var(--sand)" }}>
        {!draft ? (
          <div style={{ display: "grid", gap: 10, padding: "30px 0", textAlign: "center" }}>
            <h2 id="out-h" style={{ fontSize: 24 }}>Your tidy recipe appears here</h2>
            <p className="muted" style={{ margin: 0 }}>
              Ingredients, steps, times and oven temperature, sorted. Ounces and gas marks are kept and converted.
            </p>
            <p className="hand" style={{ fontSize: 24, margin: "8px 0 0" }}>Don&apos;t worry about the layout!</p>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="ai">{meta.ai_generated ? "✦ Written by AI. Change anything you like" : "✦ Tidied up. Check it over"}</span>
              <span className="small">Draft</span>
            </div>
            <h2 id="out-h" className="sr-only" style={{ position: "absolute", left: -9999 }}>Recipe preview</h2>

            {draft.questions.length > 0 && (
              <div className="questions">
                <b style={{ fontSize: 14 }}>A couple of questions</b>
                {draft.questions.map((q, i) => <span key={i} style={{ fontSize: 15 }}>• {q}</span>)}
              </div>
            )}

            <div className="field">
              <span className="label">Picture of the dish</span>
              {photoChoice === "card" && dish ? (
                <div className="dish-found">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={dish.url} alt={fromDish ? "Your photo of the dish" : "Photo of the dish, taken from the card"} />
                  <div style={{ display: "grid", gap: 6, alignContent: "center" }}>
                    <b style={{ fontSize: 15 }}>{fromDish ? "Using your photo of the dish" : "Using the photo from the card"}</b>
                    <span className="small">You can change it later.</span>
                    <button type="button" className="btn alt small" style={{ justifySelf: "start" }} onClick={() => setPhotoChoice(picture ? "picture" : "own")}>
                      {picture ? "Use the new picture instead" : "Don't use it"}
                    </button>
                  </div>
                </div>
              ) : (
                <AiPicture
                  url={photoUrl(picture)}
                  busy={picBusy}
                  error={picError}
                  dim={photoChoice === "own"}
                  onRetry={(wish) => draft && paint(draft, wish)}
                >
                  <span className="small">
                    {photoChoice === "own"
                      ? "You'll take your own photo after saving."
                      : picture
                        ? "This will be the recipe's photo. You can change it any time."
                        : "Made from the recipe, so it looks like the finished dish."}
                  </span>
                  <div className="ai-pic-choices">
                    {picture && photoChoice === "own" && (
                      <button type="button" className="btn alt small" onClick={() => setPhotoChoice("picture")}>Use this picture</button>
                    )}
                    {dish && (
                      <button type="button" className="btn alt small" onClick={() => setPhotoChoice("card")}>{fromDish ? "Use my photo of the dish" : "Use the photo from the card"}</button>
                    )}
                    {photoChoice !== "own" && (
                      <button type="button" className="btn alt small" onClick={() => setPhotoChoice("own")}>I&apos;ll take my own photo</button>
                    )}
                  </div>
                </AiPicture>
              )}
            </div>

            <RecipeFields draft={draft} setDraft={setDraft} aiWritten={Boolean(meta.ai_generated)} />

            {fromDish && (
              <label className="check-row">
                <input type="checkbox" checked={Boolean(meta.ai_generated)} onChange={(e) => setMeta((m) => ({ ...m, ai_generated: e.target.checked }))} />
                <span>Show &ldquo;Recipe written by AI&rdquo; on it <span className="small">(untick if it&apos;s really your own recipe)</span></span>
              </label>
            )}

            <div className="ask-row">
              <button type="button" className="btn" onClick={save} disabled={busy !== null || !draft.title.trim()}>
                {busy === "save" ? <><span className="spinner" /> Saving…</> : willHavePhoto || waitingForPicture ? "Save recipe" : "Save and add a photo"}
              </button>
              <button type="button" className="btn alt" disabled={busy !== null} onClick={() => { if (window.confirm("Throw this recipe away? It won't be saved.")) startOver(); }}>
                Discard
              </button>
            </div>
          </>
        )}
      </section>}
    </div>
  );
}
