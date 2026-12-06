"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiPicture } from "@/components/AiPicture";
import { createRecipe, cropDishPhoto, makePicture, photoUrl, shrinkImage, tidyRecipe, uploadImage } from "@/lib/data";
import { RecipeFields } from "@/components/RecipeFields";
import type { RecipeDraft } from "@/lib/recipe";
import { useUnsavedWarning } from "@/lib/useUnsavedWarning";

// Work in progress is kept on this device, so a closed tab or a lost signal doesn't lose Oma's typing.
const WIP_KEY = "oma-cookbook:v1:add-draft";
type Wip = { text: string; draft: RecipeDraft | null; picture: string | null; meta: { original_text: string | null; card_image_path: string | null } };

// Minimal typing for the browser's built-in dictation (Chrome, Edge, Safari).
type SpeechRec = {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
function getSpeech(): (new () => SpeechRec) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function AddRecipe() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [cards, setCards] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const recRef = useRef<SpeechRec | null>(null);

  const [busy, setBusy] = useState<"tidy" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecipeDraft | null>(null);
  const [meta, setMeta] = useState<{ original_text: string | null; card_image_path: string | null }>({ original_text: null, card_image_path: null });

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

  async function paint(recipe: RecipeDraft, wish = "") {
    const run = ++picRun.current;
    setPicBusy(true);
    setPicError(null);
    try {
      const path = await makePicture(recipe, wish);
      if (run !== picRun.current) return;
      setPicture(path);
      setPhotoChoice("picture");
    } catch (e) {
      if (run === picRun.current) setPicError((e as Error).message);
    } finally {
      if (run === picRun.current) setPicBusy(false);
    }
  }

  useEffect(() => setCanSpeak(Boolean(getSpeech())), []);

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
    setMeta({ original_text: null, card_image_path: null });
  }
  useEffect(() => {
    const urls = cards.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach(URL.revokeObjectURL);
  }, [cards]);

  function addCards(files: FileList | null) {
    const picked = Array.from(files ?? []);
    if (!picked.length) return;
    setCards((c) => [...c, ...picked]);
    setDish(null);
    setMeta((m) => ({ ...m, card_image_path: null }));
  }

  function toggleListening() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const Rec = getSpeech();
    if (!Rec) return;
    const rec = new Rec();
    rec.lang = "en-IE";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      let said = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) said += e.results[i][0].transcript;
      if (said) setText((t) => (t ? t.trimEnd() + " " : "") + said.trim());
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e) => {
      setListening(false);
      if (e.error === "not-allowed") setError("The microphone is turned off for Oma's Cookbook. Allow it in your phone or browser settings to speak a recipe.");
      else if (e.error === "service-not-allowed") setError("Speaking a recipe isn't available here. Type it or snap a photo of the card instead.");
    };
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  async function tidy() {
    setBusy("tidy");
    setError(null);
    try {
      const small = await Promise.all(cards.map((c) => shrinkImage(c)));
      const { draft: result, dishPhoto } = await tidyRecipe(text, small);
      const found = dishPhoto && small[dishPhoto.card] ? await cropDishPhoto(small[dishPhoto.card], dishPhoto).catch(() => null) : null;
      setDish(found ? { blob: found, url: URL.createObjectURL(found) } : null);
      // The card photo is only used for the tidy-up; it isn't stored on the recipe.
      setDraft(result);
      setMeta({ original_text: text.trim() || null, card_image_path: null });
      setPicture(null);
      setPhotoChoice("picture");
      void paint(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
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
      const slug = await createRecipe(cleaned, { ...meta, photo_path });
      try { localStorage.removeItem(WIP_KEY); } catch { /* ignore */ }
      // With the card's own photo in place, go straight to the recipe; otherwise on to the photo studio.
      router.push(`${photo_path ? "/recipe/" : "/recipe/photo/"}?slug=${encodeURIComponent(slug)}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }


  const ready = text.trim().length > 0 || cards.length > 0;
  const waitingForPicture = picBusy && photoChoice === "picture";
  const willHavePhoto = (photoChoice === "picture" && Boolean(picture)) || (photoChoice === "card" && Boolean(dish));

  return (
    <div className="add">
      <section className="panel" aria-labelledby="in-h">
        <h1 id="in-h" style={{ fontSize: 30 }}>Add a recipe</h1>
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
              <button type="button" className="btn alt small" onClick={() => { setCards([]); setDish(null); setMeta((m) => ({ ...m, card_image_path: null })); }}>Remove photos</button>
            )}
          </div>
        </div>

        <div className="field">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <label htmlFor="recipe-text">{cards.length ? "Anything to add? (optional)" : "Or type, paste or say it"}</label>
            {canSpeak && (
              <button type="button" className={`btn small ${listening ? "butter" : "alt"}`} onClick={toggleListening}>
                {listening ? "● Listening… tap to stop" : "🎙 Speak it"}
              </button>
            )}
          </div>
          <textarea
            id="recipe-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={listening ? "Tell it the way you'd tell one of the grandchildren…" : "Apple tart. 8oz plain flour, 4oz butter, pinch of salt, a little cold water…\n\nWrite it any way you like. I'll tidy it up."}
            style={cards.length ? { minHeight: 100 } : undefined}
          />
        </div>

        <button type="button" className="btn" onClick={tidy} disabled={!ready || busy !== null}>
          {busy === "tidy" ? <><span className="spinner" /> Reading your recipe…</> : draft ? "Tidy it up again" : "✦ Tidy it up"}
        </button>
        {error && <div className="error" role="alert">{error}</div>}
        {(text.trim() || draft) && busy === null && (
          <button type="button" className="btn alt small" style={{ justifySelf: "start" }} onClick={() => { if (window.confirm("Clear this recipe and start again?")) startOver(); }}>
            Start over
          </button>
        )}
      </section>

      <section className="panel" aria-labelledby="out-h" style={{ background: draft ? "#fff" : "var(--sand)" }}>
        {!draft ? (
          <div style={{ display: "grid", gap: 10, padding: "30px 0", textAlign: "center" }}>
            <h2 id="out-h" style={{ fontSize: 24 }}>Your tidy recipe appears here</h2>
            <p className="muted" style={{ margin: 0 }}>Ingredients, steps, times and oven temperature, sorted. Ounces and gas marks are kept and converted.</p>
            <p className="hand" style={{ fontSize: 24, margin: "8px 0 0" }}>Don&apos;t worry about the layout!</p>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="ai">✦ Tidied up. Check it over</span>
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
                  <img src={dish.url} alt="Photo of the dish, taken from the card" />
                  <div style={{ display: "grid", gap: 6, alignContent: "center" }}>
                    <b style={{ fontSize: 15 }}>Using the photo from the card</b>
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
                      <button type="button" className="btn alt small" onClick={() => setPhotoChoice("card")}>Use the photo from the card</button>
                    )}
                    {photoChoice !== "own" && (
                      <button type="button" className="btn alt small" onClick={() => setPhotoChoice("own")}>I&apos;ll take my own photo</button>
                    )}
                  </div>
                </AiPicture>
              )}
            </div>

            <RecipeFields draft={draft} setDraft={setDraft} />

            <button type="button" className="btn" onClick={save} disabled={busy !== null || !draft.title.trim() || waitingForPicture}>
              {busy === "save" ? <><span className="spinner" /> Saving…</> : waitingForPicture ? <><span className="spinner" /> Waiting for the picture…</> : willHavePhoto ? "Save recipe" : "Save and add a photo"}
            </button>
          </>
        )}
      </section>
    </div>
  );
}
