"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiPicture } from "@/components/AiPicture";
import { HoldToTalk } from "@/components/HoldToTalk";
import { askForRecipe, type AskQuestion, createRecipe, cropDishPhoto, makePicture, photoUrl, shrinkImage, tidyRecipe, uploadImage } from "@/lib/data";
import { RecipeFields } from "@/components/RecipeFields";
import type { RecipeDraft } from "@/lib/recipe";
import { useUnsavedWarning } from "@/lib/useUnsavedWarning";

// Work in progress is kept on this device, so a closed tab or a lost signal doesn't lose Oma's typing.
const WIP_KEY = "oma-cookbook:v1:add-draft";
type Meta = { original_text: string | null; card_image_path: string | null; ai_generated?: boolean };
type Wip = { text: string; draft: RecipeDraft | null; picture: string | null; meta: Meta };
const NO_META: Meta = { original_text: null, card_image_path: null, ai_generated: false };

/** Questions the recipe helper wants answered before it writes a new recipe. */
type Asking = { request: string; photo: Blob | null; questions: AskQuestion[]; answers: string[] };

/** The three ways in. Each one is a different job, so the page only shows the one picked. */
type Mode = "card" | "ask" | "dish";
const MODES: { id: Mode; icon: string; title: string; blurb: string }[] = [
  { id: "card", icon: "📖", title: "Oma's own recipe", blurb: "Photograph a recipe card or page, or type it in. I'll tidy it up." },
  { id: "ask", icon: "🎙", title: "Ask for a recipe", blurb: "Say what you're making and I'll write a new recipe for it." },
  { id: "dish", icon: "🍽", title: "Copy a dish", blurb: "Snap a dish you're enjoying and I'll work out how to make it." },
];

export function AddRecipe() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [cards, setCards] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const [mode, setMode] = useState<Mode | null>(null);
  // Asking the AI for a brand-new recipe: hold the mic and say "I'm making…", or type it.
  const [askText, setAskText] = useState("");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [askBusy, setAskBusy] = useState(false);
  // A photo of a dish to work out the recipe for (e.g. something lovely in a restaurant).
  const [askPhoto, setAskPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => () => { if (askPhoto) URL.revokeObjectURL(askPhoto.url); }, [askPhoto]);
  async function pickAskPhoto(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    try {
      const blob = await shrinkImage(f, 1280);
      setAskPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError((e as Error).message);
    }
  }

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
        setMode(wip.meta?.ai_generated ? "ask" : "card");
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
    setAsking(null);
    setAskText("");
    setAskPhoto(null);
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

  /** Send a request (and any answers) to the recipe helper. It asks questions first, or returns a draft. */
  async function ask(request: string, photo: Blob | null, answers: string[] = [], questions: AskQuestion[] = [], final = false) {
    const req = request.trim();
    if (!req && !photo) return;
    if (draft && !asking && !window.confirm("Replace the recipe you're working on with a new one?")) return;
    setAskBusy(true);
    setError(null);
    try {
      const qa = questions.map((q, i) => ({ question: q.question, answer: answers[i] ?? "" }));
      const result = await askForRecipe(req, qa, final, photo);
      if ("questions" in result) {
        setAsking({ request: req, photo, questions: result.questions, answers: result.questions.map(() => "") });
        return;
      }
      const asked = [photo ? `Worked out from a photo of the dish${req ? `: ${req}` : ""}` : `Asked for: ${req}`, ...qa.filter((x) => x.answer.trim()).map((x) => `${x.question} ${x.answer.trim()}`)].join("\n");
      setAsking(null);
      setAskText("");
      setAskPhoto(null);
      setDish(null);
      setDraft(result.draft);
      setMeta({ original_text: asked, card_image_path: null, ai_generated: true });
      setPicture(null);
      setPhotoChoice("picture");
      void paint(result.draft);
      // On a phone the draft is below the fold, so bring it into view.
      setTimeout(() => document.getElementById("draft-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAskBusy(false);
    }
  }

  async function tidy() {
    if (draft && meta.ai_generated && !window.confirm("Replace the recipe you're working on with this one?")) return;
    setBusy("tidy");
    setError(null);
    try {
      const small = await Promise.all(cards.map((c) => shrinkImage(c)));
      const { draft: result, dishPhoto } = await tidyRecipe(text, small);
      const found = dishPhoto && small[dishPhoto.card] ? await cropDishPhoto(small[dishPhoto.card], dishPhoto).catch(() => null) : null;
      setDish(found ? { blob: found, url: URL.createObjectURL(found) } : null);
      // The card photo is only used for the tidy-up; it isn't stored on the recipe.
      setDraft(result);
      setMeta({ original_text: text.trim() || null, card_image_path: null, ai_generated: false });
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
      const slug = await createRecipe(cleaned, { ...meta, ai_generated: Boolean(meta.ai_generated), photo_path });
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

        <div className={`modes${mode ? " picked" : ""}`} role="radiogroup" aria-label="How would you like to add it?">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              className={`mode${mode === m.id ? " on" : ""}`}
              disabled={askBusy || busy !== null}
              onClick={() => { setMode(m.id); setError(null); if (asking) setAsking(null); }}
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
                <button type="button" className="btn alt small" onClick={() => { setCards([]); setDish(null); setMeta((m) => ({ ...m, card_image_path: null })); }}>Remove photos</button>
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

          <button type="button" className="btn" onClick={tidy} disabled={!ready || busy !== null}>
            {busy === "tidy" ? <><span className="spinner" /> Reading your recipe…</> : draft && !meta.ai_generated ? "Tidy it up again" : "✦ Tidy it up"}
          </button>
          </>
        )}

        {(mode === "ask" || mode === "dish") && asking && (
          <div className="ask" aria-labelledby="qs-h">
            <h2 id="qs-h">A few quick questions first</h2>
            <p className="small" style={{ margin: 0 }}>
              {asking.request ? <>You asked for: <i>{asking.request}</i>. </> : null}
              Tap an answer, type your own, or hold the mic. Leave any you don&apos;t mind about and I&apos;ll decide.
            </p>
            {asking.questions.map((q, i) => {
              const setAnswer = (v: string) => setAsking((a) => a && { ...a, answers: a.answers.map((x, j) => (j === i ? v : x)) });
              return (
                <div className="ask-q" key={i} role="group" aria-labelledby={`ask-q-${i}`}>
                  <b id={`ask-q-${i}`}>{i + 1}. {q.question}</b>
                  {q.options.length > 0 && (
                    <div className="chips">
                      {q.options.map((o) => (
                        <button key={o} type="button" className={`pill${asking.answers[i] === o ? " on" : ""}`} aria-pressed={asking.answers[i] === o}
                          onClick={() => setAnswer(asking.answers[i] === o ? "" : o)}>{o}</button>
                      ))}
                    </div>
                  )}
                  <div className="ask-row">
                    <input type="text" aria-label={`Your own answer to: ${q.question}`} value={q.options.includes(asking.answers[i]) ? "" : asking.answers[i]}
                      placeholder="Or your own answer" onChange={(e) => setAnswer(e.target.value)} />
                    <HoldToTalk label="Hold to answer" showHeard={false} disabled={askBusy} onDone={(said) => setAnswer(said)} />
                  </div>
                </div>
              );
            })}
            <div className="ask-row">
              <button type="button" className="btn" disabled={askBusy} onClick={() => ask(asking.request, asking.photo, asking.answers, asking.questions, true)}>
                {askBusy ? <><span className="spinner" /> Writing your recipe…</> : "✦ Write the recipe"}
              </button>
              <button type="button" className="btn alt small" disabled={askBusy} onClick={() => setAsking(null)}>Back</button>
            </div>
          </div>
        )}

        {mode === "ask" && !asking && (
          <div className="ask">
            <h2>What are you making?</h2>
            <p className="small" style={{ margin: 0 }}>
              Hold the button down and say it, like &ldquo;I&apos;m making a beef stew for six&rdquo;. Let go when you&apos;re done and I&apos;ll get going.
              If I need to know more, I&apos;ll ask before I write anything.
            </p>
            {askBusy ? (
              <p role="status" style={{ margin: 0 }}><span className="spinner" /> Thinking about <i>{askText}</i>…</p>
            ) : (
              <HoldToTalk big label="Hold to ask" disabled={busy !== null} onDone={(said) => { setAskText(said); void ask(said, null); }} />
            )}
            <div className="ask-row">
              <input type="text" aria-label="Or type what you're making" value={askText} placeholder="Or type it: I'm making…"
                onChange={(e) => setAskText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void ask(askText, null); } }} />
              <button type="button" className="btn alt small" disabled={!askText.trim() || askBusy || busy !== null} onClick={() => ask(askText, null)}>Ask</button>
            </div>
          </div>
        )}

        {mode === "dish" && !asking && (
          <div className="ask">
            <h2>Which dish?</h2>
            {askPhoto ? (
              <div className="ask-row" style={{ alignItems: "start" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={askPhoto.url} alt="Your photo of the dish" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 12 }} />
                <div style={{ display: "grid", gap: 6, flex: "1 1 180px" }}>
                  <span className="small">Anything I can&apos;t see? Hold the mic or type it, like &ldquo;it had a whiskey cream sauce&rdquo;. Or just tap Work out the recipe.</span>
                  <button type="button" className="btn alt small" style={{ justifySelf: "start" }} disabled={askBusy} onClick={() => setAskPhoto(null)}>Use a different photo</button>
                </div>
              </div>
            ) : (
              <>
                <p className="small" style={{ margin: 0 }}>Take a photo of the plate in front of you, or pick one you took earlier. This is for food, not recipe cards.</p>
                <div className="photo-btns">
                  <label className="btn take-photo">
                    <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void pickAskPhoto(e.target.files); e.target.value = ""; }} />
                    📷 Take a photo
                  </label>
                  <label className="btn alt">
                    <input type="file" accept="image/*" hidden onChange={(e) => { void pickAskPhoto(e.target.files); e.target.value = ""; }} />
                    🖼 Choose from photos
                  </label>
                </div>
              </>
            )}
            {askPhoto && (
              <>
                <div className="ask-row">
                  <input type="text" aria-label="Anything to add about the dish" value={askText} placeholder="Anything to add? (optional)"
                    onChange={(e) => setAskText(e.target.value)} />
                  <HoldToTalk label="Hold to tell me" showHeard={false} disabled={askBusy} onDone={(said) => setAskText((t) => (t ? t.trimEnd() + " " : "") + said)} />
                </div>
                <button type="button" className="btn" disabled={askBusy || busy !== null} onClick={() => ask(askText, askPhoto.blob)}>
                  {askBusy ? <><span className="spinner" /> Looking at your dish…</> : "✦ Work out the recipe"}
                </button>
              </>
            )}
          </div>
        )}

        {error && <div className="error" role="alert">{error}</div>}
        {mode === "card" && text.trim() && !draft && busy === null && (
          <button type="button" className="btn alt small" style={{ justifySelf: "start" }} onClick={() => { if (window.confirm("Clear this recipe and start again?")) startOver(); }}>
            Start over
          </button>
        )}
      </section>

      <section id="draft-panel" className="panel" aria-labelledby="out-h" style={{ background: draft ? "#fff" : "var(--sand)" }}>
        {!draft ? (
          <div style={{ display: "grid", gap: 10, padding: "30px 0", textAlign: "center" }}>
            <h2 id="out-h" style={{ fontSize: 24 }}>{mode === "card" || !mode ? "Your tidy recipe appears here" : "Your new recipe appears here"}</h2>
            <p className="muted" style={{ margin: 0 }}>
              {mode === "card" || !mode
                ? "Ingredients, steps, times and oven temperature, sorted. Ounces and gas marks are kept and converted."
                : "As a draft first: change anything you like, then save it to the cookbook or throw it away. It's marked as written by AI."}
            </p>
            <p className="hand" style={{ fontSize: 24, margin: "8px 0 0" }}>{mode === "card" || !mode ? "Don't worry about the layout!" : "Nothing is saved until you say so."}</p>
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

            <RecipeFields draft={draft} setDraft={setDraft} aiWritten={Boolean(meta.ai_generated)} />

            <div className="ask-row">
              <button type="button" className="btn" onClick={save} disabled={busy !== null || !draft.title.trim() || waitingForPicture}>
                {busy === "save" ? <><span className="spinner" /> Saving…</> : waitingForPicture ? <><span className="spinner" /> Waiting for the picture…</> : willHavePhoto ? "Save recipe" : "Save and add a photo"}
              </button>
              <button type="button" className="btn alt" disabled={busy !== null} onClick={() => { if (window.confirm("Throw this recipe away? It won't be saved.")) startOver(); }}>
                Discard
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
