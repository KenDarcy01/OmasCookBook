"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { HoldToTalk } from "@/components/HoldToTalk";
import { askForRecipe, type AskQuestion, createRecipe, shrinkImage } from "@/lib/data";
import type { RecipeDraft } from "@/lib/recipe";

/** A recipe the helper wrote, handed back for checking before it's saved, with the dish photo it was worked out from. */
export type WrittenRecipe = { draft: RecipeDraft; asked: string; photo: Blob | null };

/** Questions the recipe helper wants answered before it writes a new recipe. */
type Asking = { request: string; photo: Blob | null; questions: AskQuestion[]; answers: string[] };

/**
 * Ask the AI for a new recipe and save it straight into the cookbook (admins only; the page that shows this is gated).
 * kind "ask": hold the mic and say what you're making. kind "dish": a photo of a plate, to work out how to make it.
 * If the helper needs to know more, it asks first. Once written, the recipe is saved (flagged ai_generated for the book; nothing is shown in the app)
 * and opened, where it can be edited or deleted; its picture is made there.
 * `compact` is the slimmer version on the recipe list: just the mic.
 * With `onWritten`, nothing is saved here: the written recipe is handed back as a draft to check first.
 */
export function AskForRecipe({ kind, compact = false, onWritten }: { kind: "ask" | "dish"; compact?: boolean; onWritten?: (w: WrittenRecipe) => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState<null | "thinking" | "writing" | "saving">(null);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  async function pickPhoto(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    try {
      const blob = await shrinkImage(f, 1280);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function ask(request: string, pic: Blob | null, questions: AskQuestion[] = [], answers: string[] = [], final = false) {
    const req = request.trim();
    if (!req && !pic) return;
    setBusy(final ? "writing" : "thinking");
    setError(null);
    try {
      const qa = questions.map((q, i) => ({ question: q.question, answer: answers[i] ?? "" }));
      const result = await askForRecipe(req, qa, final, pic);
      if ("questions" in result) {
        setAsking({ request: req, photo: pic, questions: result.questions, answers: result.questions.map(() => "") });
        setBusy(null);
        return;
      }
      const asked = [
        pic ? `Worked out from a photo of the dish${req ? `: ${req}` : ""}` : `Asked for: ${req}`,
        ...qa.filter((x) => x.answer.trim()).map((x) => `${x.question} ${x.answer.trim()}`),
      ].join("\n");
      if (onWritten) {
        setBusy(null);
        setAsking(null);
        onWritten({ draft: result.draft, asked, photo: pic });
        return;
      }
      setBusy("saving");
      const { questions: _unused, ...recipe } = result.draft;
      void _unused;
      const slug = await createRecipe(
        { ...recipe, ingredients: recipe.ingredients.filter((i) => i.name.trim()), steps: recipe.steps.filter((s) => s.trim()) },
        { original_text: asked, card_image_path: null, photo_path: null, ai_generated: true },
      );
      // "new" tells the recipe page to make the picture and say it was saved.
      router.push(`/recipe/?slug=${encodeURIComponent(slug)}&new=1`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  const working =
    busy === "thinking" ? (kind === "dish" ? "Looking at your dish…" : "Thinking about your recipe…")
      : busy === "writing" ? "Writing your recipe…"
        : busy === "saving" ? "Saving it to the cookbook…" : null;

  if (asking) {
    const setAnswer = (i: number, v: string) => setAsking((a) => a && { ...a, answers: a.answers.map((x, j) => (j === i ? v : x)) });
    const one = asking.questions.length === 1;
    // With one question, an answer is all it needs: go straight on.
    const answer = (i: number, v: string) => {
      setAnswer(i, v);
      if (one && v) void ask(asking.request, asking.photo, asking.questions, [v], true);
    };
    return (
      <div className="ask" aria-labelledby="qs-h">
        <h2 id="qs-h">{one ? "One quick question" : "A few quick questions"}</h2>
        <p className="small" style={{ margin: 0 }}>
          {asking.request ? <>You asked for: <i>{asking.request}</i>. </> : null}
          {one ? "Tap an answer, type your own or hold the mic, and I'll write it." : "Tap an answer, type your own, or hold the mic. Leave any you don't mind about and I'll decide."}
        </p>
        {asking.questions.map((q, i) => (
          <div className="ask-q" key={i} role="group" aria-labelledby={`ask-q-${i}`}>
            <b id={`ask-q-${i}`}>{one ? "" : `${i + 1}. `}{q.question}</b>
            {q.options.length > 0 && (
              <div className="chips">
                {q.options.map((o) => (
                  <button key={o} type="button" className={`pill${asking.answers[i] === o ? " on" : ""}`} aria-pressed={asking.answers[i] === o}
                    disabled={busy !== null} onClick={() => answer(i, asking.answers[i] === o ? "" : o)}>{o}</button>
                ))}
              </div>
            )}
            <div className="ask-row">
              <input type="text" aria-label={`Your own answer to: ${q.question}`} value={q.options.includes(asking.answers[i]) ? "" : asking.answers[i]}
                placeholder="Or your own answer" disabled={busy !== null} onChange={(e) => setAnswer(i, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && one && asking.answers[0].trim()) { e.preventDefault(); answer(0, asking.answers[0]); } }} />
              <HoldToTalk iconOnly label="Hold to answer by voice" showHeard={false} disabled={busy !== null} onDone={(said) => answer(i, said)} />
            </div>
          </div>
        ))}
        {working ? (
          <p role="status" style={{ margin: 0 }}><span className="spinner" /> {working}</p>
        ) : (
          <div className="ask-row">
            {!one && (
              <button type="button" className="btn" onClick={() => ask(asking.request, asking.photo, asking.questions, asking.answers, true)}>
                ✦ Write the recipe
              </button>
            )}
            {one && asking.answers[0].trim() && !asking.questions[0].options.includes(asking.answers[0]) && (
              <button type="button" className="btn" onClick={() => answer(0, asking.answers[0])}>✦ Write the recipe</button>
            )}
            <button type="button" className="btn alt small" onClick={() => setAsking(null)}>Start again</button>
          </div>
        )}
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    );
  }

  if (kind === "ask" && compact) {
    return (
      <div className="ask ask-compact">
        {working ? (
          <p role="status" style={{ margin: 0 }}><span className="spinner" /> {working} {text && <i>({text})</i>}</p>
        ) : (
          <>
            <HoldToTalk big label="Hold to ask for a recipe" onDone={(said) => { setText(said); void ask(said, null); }} />
            <span className="small">Say what you&apos;re making. It goes straight into the cookbook.</span>
          </>
        )}
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    );
  }

  if (kind === "ask") {
    return (
      <div className="ask">
        <h2>What are you making?</h2>
        <p className="small" style={{ margin: 0 }}>
          Hold the button and say it, like &ldquo;I&apos;m making an apple crumble for six&rdquo;. Let go when you&apos;re done and the new recipe goes
          straight into the cookbook. You can change it after.
        </p>
        {working ? (
          <p role="status" style={{ margin: 0 }}><span className="spinner" /> {working} {text && <i>({text})</i>}</p>
        ) : (
          <HoldToTalk big label="Hold to ask for a recipe" onDone={(said) => { setText(said); void ask(said, null); }} />
        )}
        {(
          <div className="ask-row">
            <input type="text" aria-label="Or type what you're making" value={text} placeholder="Or type it: I'm making…" disabled={busy !== null}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void ask(text, null); } }} />
            <button type="button" className="btn alt small" disabled={!text.trim() || busy !== null} onClick={() => ask(text, null)}>Ask</button>
          </div>
        )}
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    );
  }

  return (
    <div className="ask">
      <h2>Which dish?</h2>
      {photo ? (
        <div className="ask-row" style={{ alignItems: "start" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt="Your photo of the dish" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 12 }} />
          <div style={{ display: "grid", gap: 6, flex: "1 1 180px" }}>
            <span className="small">Anything I can&apos;t see? Hold the mic or type it, like &ldquo;it had a whiskey cream sauce&rdquo;. Or just tap Work out the recipe.</span>
            <button type="button" className="btn alt small" style={{ justifySelf: "start" }} disabled={busy !== null} onClick={() => setPhoto(null)}>Use a different photo</button>
          </div>
        </div>
      ) : (
        <>
          <p className="small" style={{ margin: 0 }}>Take a photo of the plate in front of you, or pick one you took earlier. This is for food, not recipe cards.</p>
          <div className="photo-btns">
            <label className="btn take-photo">
              <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void pickPhoto(e.target.files); e.target.value = ""; }} />
              📷 Take a photo
            </label>
            <label className="btn alt">
              <input type="file" accept="image/*" hidden onChange={(e) => { void pickPhoto(e.target.files); e.target.value = ""; }} />
              🖼 Choose from photos
            </label>
          </div>
        </>
      )}
      {photo && (
        <>
          <div className="ask-row">
            <input type="text" aria-label="Anything to add about the dish" value={text} placeholder="Anything to add? (optional)" disabled={busy !== null}
              onChange={(e) => setText(e.target.value)} />
            <HoldToTalk iconOnly label="Hold to tell me about it" showHeard={false} disabled={busy !== null} onDone={(said) => setText((t) => (t ? t.trimEnd() + " " : "") + said)} />
          </div>
          {working ? (
            <p role="status" style={{ margin: 0 }}><span className="spinner" /> {working}</p>
          ) : (
            <button type="button" className="btn" onClick={() => ask(text, photo.blob)}>✦ Work out the recipe</button>
          )}
          <p className="small" style={{ margin: 0 }}>
            {onWritten ? "You'll get to check it over, with a picture, before anything is saved." : "It goes straight into the cookbook. You can change it after."}
          </p>
        </>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}
