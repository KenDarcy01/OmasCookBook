"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Ingredients } from "@/components/Ingredients";
import { AiPicture } from "@/components/AiPicture";
import { RecipeImage } from "@/components/RecipeImage";
import { canChange, friendlyError, getRecipe, makePicture, photoUrl, savedRecipe, setRecipePhoto, useEditor } from "@/lib/data";
import { formatMinutes, type Recipe } from "@/lib/recipe";

/** A clear way back to the list. The native apps have no browser back button, so this is the only way out. */
function BackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="back-btn"
      aria-label="Back to all recipes"
      onClick={() => {
        // Go back if there's somewhere to go (keeps the list's filters and scroll); a shared link opened fresh goes to the list.
        if (window.history.length > 1) router.back();
        else router.push("/recipes/");
      }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span>Recipes</span>
    </button>
  );
}

export function RecipeView() {
  const slug = useSearchParams().get("slug") ?? "";
  const editor = useEditor();
  const [recipe, setRecipe] = useState<Recipe | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // "New picture": make a picture of the dish, and only swap it in when Oma says so.
  const [picOpen, setPicOpen] = useState(false);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [picBusy, setPicBusy] = useState(false);
  const [picError, setPicError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function paint(r: Recipe, wish = "") {
    setPicOpen(true);
    setPicBusy(true);
    setPicError(null);
    try {
      setCandidate(await makePicture(r, wish));
    } catch (e) {
      setPicError((e as Error).message);
    } finally {
      setPicBusy(false);
    }
  }

  async function choosePicture(r: Recipe, path: string) {
    setSaving(true);
    setPicError(null);
    try {
      await setRecipePhoto(r.slug, path);
      setRecipe({ ...r, photo_path: path });
      setPicOpen(false);
      setCandidate(null);
    } catch (e) {
      setPicError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    let alive = true;
    setLoadError(null);
    getRecipe(slug).then(
      (r) => alive && setRecipe(r),
      (e) => {
        if (!alive) return;
        setLoadError(friendlyError(e));
        // With no signal, show the copy saved on this device last time, if there is one.
        setRecipe((current) => current ?? savedRecipe(slug) ?? undefined);
      },
    );
    return () => { alive = false; };
  }, [slug, attempt]);
  useEffect(() => {
    if (recipe) document.title = `${recipe.title} · Oma's Cookbook`;
  }, [recipe]);

  const retry = (
    <button type="button" className="btn alt small" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
  );
  if (recipe === undefined && loadError) {
    return (
      <div className="wrap empty">
        <p className="hand" style={{ fontSize: 30 }}>Couldn&apos;t open the recipe.</p>
        <div className="error notice" role="alert"><span>{loadError}</span>{retry}</div>
        <Link href="/recipes/" className="btn alt">Back to all recipes</Link>
      </div>
    );
  }
  if (recipe === undefined) return <p className="wrap muted" role="status" style={{ padding: "60px 20px" }}>Finding the recipe…</p>;
  if (recipe === null) {
    return (
      <div className="wrap empty">
        <p className="hand" style={{ fontSize: 30 }}>That recipe isn&apos;t in the box.</p>
        <Link href="/recipes/" className="btn">See all recipes</Link>
      </div>
    );
  }
  const card = photoUrl(recipe.card_image_path);
  const isEditor = canChange(editor, recipe);

  return (
    <article>
      {loadError && (
        <div className="wrap" style={{ paddingTop: 12 }}>
          <div className="error notice" role="alert"><span>{loadError} Showing the copy saved on this device.</span>{retry}</div>
        </div>
      )}
      <div className="r-hero">
        <RecipeImage recipe={recipe} priority />
        <BackButton />
      </div>
      <div className="r-body">
        <div className="wrap">
          <div className="r-title" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "start" }}>
            <div>
              <p className="eyebrow" style={{ margin: "0 0 6px" }}>{recipe.category}{recipe.season ? ` · ${recipe.season}` : ""}</p>
              <h1>{recipe.title}</h1>
              {recipe.subtitle && <p className="muted" style={{ margin: "6px 0 0" }}>{recipe.subtitle}</p>}
              {recipe.published === false && <p className="muted" style={{ margin: "6px 0 0", fontWeight: 600 }}>Hidden draft: only admins can see this recipe.</p>}
            </div>
            {isEditor && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Link href={`/recipe/edit/?slug=${encodeURIComponent(recipe.slug)}`} className="btn alt small">
                  ✎ Edit recipe
                </Link>
                <button type="button" className="btn alt small" disabled={picBusy} onClick={() => paint(recipe)}>
                  ✦ New picture
                </button>
                <Link href={`/recipe/photo/?slug=${encodeURIComponent(recipe.slug)}`} className="btn alt small">
                  {recipe.photo_path ? "Use my own photo" : "Add my own photo"}
                </Link>
              </div>
            )}
          </div>
          {isEditor && picOpen && (
            <div style={{ maxWidth: 560, margin: "16px 0" }}>
              <AiPicture url={photoUrl(candidate)} busy={picBusy} error={picError} onRetry={(wish) => paint(recipe, wish)}>
                <div className="ai-pic-choices">
                  <button type="button" className="btn small" disabled={!candidate || picBusy || saving} onClick={() => candidate && choosePicture(recipe, candidate)}>
                    {saving ? <><span className="spinner" /> Saving…</> : "Use this picture"}
                  </button>
                  <button type="button" className="btn alt small" disabled={saving} onClick={() => { setPicOpen(false); setCandidate(null); }}>
                    Keep the current photo
                  </button>
                </div>
              </AiPicture>
            </div>
          )}
          <div className="meta">
            {recipe.total_minutes ? <div><b>{formatMinutes(recipe.total_minutes)}</b>total</div> : null}
            {recipe.oven_c ? <div><b>{recipe.oven_c} °C</b>{recipe.gas_mark ? `Gas ${recipe.gas_mark} · fan ${recipe.oven_c - 20} °C` : `fan ${recipe.oven_c - 20} °C`}</div> : null}
            {recipe.difficulty ? <div><b>{recipe.difficulty}</b>level</div> : null}
          </div>

          <div className="r-layout">
            <section aria-labelledby="ing-h">
              <h2 id="ing-h" style={{ fontSize: 24, marginBottom: 12 }}>Ingredients</h2>
              <Ingredients ingredients={recipe.ingredients} yieldAmount={recipe.yield_amount} yieldUnit={recipe.yield_unit} />
            </section>
            <section aria-labelledby="method-h">
              <h2 id="method-h" style={{ fontSize: 24, marginBottom: 14 }}>Method</h2>
              <ol className="steps">
                {recipe.steps.map((s, i) => <li key={i}><span>{s}</span></li>)}
              </ol>
              {recipe.tip && (
                <div className="tip">
                  <div className="hand">{recipe.tip}</div>
                  <div className="small">Oma&apos;s tip</div>
                </div>
              )}
              {card && (
                <details style={{ marginTop: 24 }}>
                  <summary className="small" style={{ cursor: "pointer" }}>See Oma&apos;s original card</summary>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={card} alt={`Oma's handwritten card for ${recipe.title}`} style={{ marginTop: 12, borderRadius: 8, maxHeight: 520 }} />
                </details>
              )}
            </section>
          </div>
        </div>
      </div>
    </article>
  );
}
