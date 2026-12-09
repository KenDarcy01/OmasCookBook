"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Ingredients } from "@/components/Ingredients";
import { AiPicture } from "@/components/AiPicture";
import { CookMode } from "@/components/CookMode";
import { RecipeImage } from "@/components/RecipeImage";
import { takePendingPicture } from "@/lib/pendingPicture";
import { canChange, deleteRecipe, friendlyError, getRecipe, makePicture, photoUrl, savedRecipe, setRecipePhoto, useEditor } from "@/lib/data";
import { arrivedFromList, listHref, listIsBehind, markReturningToList } from "@/lib/listReturn";
import { shareRecipe } from "@/lib/share";
import { formatMinutes, type Recipe } from "@/lib/recipe";

/** A clear way back to the list. The native apps have no browser back button, so this is the only way out. */
function BackButton({ slug }: { slug: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="back-btn"
      aria-label="Back to all recipes"
      onClick={() => {
        // Step back when the list is right behind us; otherwise (a shared link, or after editing) open the list.
        // Either way the list shows straight from memory and scrolls back to where it was.
        markReturningToList();
        if (listIsBehind(slug)) router.back();
        else router.push(listHref(), { scroll: false }); // the list puts its own scroll back
      }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span>Recipes</span>
    </button>
  );
}

export function RecipeView() {
  const params = useSearchParams();
  const slug = params.get("slug") ?? "";
  const isNew = params.get("new") === "1";
  const router = useRouter();
  const editor = useEditor();
  const [recipe, setRecipe] = useState<Recipe | null | undefined>(undefined);
  // Demo (App Review) admins only get the editing buttons on recipes they added.
  const isEditor = recipe ? canChange(editor, recipe) : false;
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
  // A recipe the AI just wrote and saved: make its picture straight away and put it on the recipe.
  const [justSaved, setJustSaved] = useState(isNew);
  const [autoPic, setAutoPic] = useState<"busy" | "failed" | null>(null);
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!isNew || !isEditor || !recipe || recipe.photo_path || autoStarted.current) return;
    autoStarted.current = true;
    // Drop "new" from the address so a reload doesn't make another picture.
    router.replace(`/recipe/?slug=${encodeURIComponent(recipe.slug)}`);
    setAutoPic("busy");
    // A picture already on its way from the Add page is used instead of starting another one.
    const pending = takePendingPicture(recipe.slug);
    (pending ? pending.then((p) => p ?? makePicture(recipe, "", recipe.slug)) : makePicture(recipe, "", recipe.slug))
      .then(async (path) => {
        await setRecipePhoto(recipe.slug, path);
        setRecipe((r) => (r ? { ...r, photo_path: path } : r));
        setAutoPic(null);
      })
      .catch(() => setAutoPic("failed"));
  }, [isNew, isEditor, recipe, router]);

  const [cooking, setCooking] = useState(false);
  const moreRef = useRef<HTMLDetailsElement>(null);

  // Share the recipe's link; on a laptop with no share sheet, the link is copied.
  const [shareNote, setShareNote] = useState<string | null>(null);
  async function share(r: Recipe) {
    try {
      const how = await shareRecipe(r);
      if (how === "copied") setShareNote("Link copied. Paste it into a message or email.");
    } catch {
      setShareNote("Couldn't share from here. Copy the address from the browser instead.");
    }
    setTimeout(() => setShareNote(null), 4000);
  }

  // Delete, for admins, with a second tap to be sure.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  async function remove(r: Recipe) {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteRecipe(r.slug);
      router.replace("/recipes/");
    } catch (e) {
      setDeleteError(friendlyError(e));
      setDeleting(false);
    }
  }

  // The browser's own back (or a swipe back) should land in the same spot in the list too.
  useEffect(() => {
    arrivedFromList(slug);
  }, [slug]);
  useEffect(() => {
    const onPop = () => markReturningToList();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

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

  return (
    <article>
      {cooking && <CookMode recipe={recipe} onClose={() => setCooking(false)} />}
      {loadError && (
        <div className="wrap" style={{ paddingTop: 12 }}>
          <div className="error notice" role="alert"><span>{loadError} Showing the copy saved on this device.</span>{retry}</div>
        </div>
      )}
      <div className="r-hero">
        <RecipeImage recipe={recipe} priority />
        <BackButton slug={recipe.slug} />
      </div>
      <div className="r-body">
        <div className="wrap">
          <div className="r-title" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "start" }}>
            <div>
              <p className="eyebrow" style={{ margin: "0 0 6px" }}>{recipe.category}{recipe.season ? ` · ${recipe.season}` : ""}</p>
              <h1>{recipe.title}</h1>
              {recipe.subtitle && <p className="muted" style={{ margin: "6px 0 0" }}>{recipe.subtitle}</p>}
              {recipe.published === false && <p className="muted" style={{ margin: "6px 0 0", fontWeight: 600 }}>Hidden draft: only admins can see this recipe.</p>}
              {recipe.ai_generated && <p style={{ margin: "8px 0 0" }}><span className="ai">✦ Recipe written by AI</span></p>}
            </div>
            <div className="r-actions">
              {recipe.steps.length > 0 && <button type="button" className="btn cook-btn" onClick={() => setCooking(true)}>▶ Start cooking</button>}
              <button type="button" className="btn alt small" onClick={() => share(recipe)}>↗ Share</button>
              {isEditor && (
                <Link href={`/recipe/edit/?slug=${encodeURIComponent(recipe.slug)}`} className="btn alt small">✎ Edit</Link>
              )}
              {isEditor && (
                // The less-used admin actions sit behind "More", so the phone shows one tidy row.
                <details className="more" ref={moreRef}>
                  <summary className="btn alt small" aria-label="More options">⋯ More</summary>
                  <div className="more-menu" onClick={() => moreRef.current?.removeAttribute("open")}>
                    <button type="button" disabled={picBusy} onClick={() => paint(recipe)}>✦ New picture</button>
                    <Link href={`/recipe/photo/?slug=${encodeURIComponent(recipe.slug)}`}>📷 {recipe.photo_path ? "Use my own photo" : "Add my own photo"}</Link>
                    <button type="button" className="danger" disabled={deleting} onClick={() => setConfirmDelete(true)}>🗑 Delete recipe</button>
                  </div>
                </details>
              )}
            </div>
          </div>
          {shareNote && <p className="r-banner" role="status">{shareNote}</p>}
          {isEditor && confirmDelete && (
            <div className="error notice" role="alert" style={{ margin: "12px 0" }}>
              <span>Delete &ldquo;{recipe.title}&rdquo; for everyone? This can&apos;t be undone.</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn small" disabled={deleting} onClick={() => remove(recipe)}>
                  {deleting ? <><span className="spinner" /> Deleting…</> : "Yes, delete it"}
                </button>
                <button type="button" className="btn alt small" disabled={deleting} onClick={() => setConfirmDelete(false)}>Keep it</button>
              </div>
            </div>
          )}
          {deleteError && <div className="error" role="alert">{deleteError}</div>}
          {isEditor && justSaved && (
            <div className="r-banner" role="status">
              <span>
                ✓ Saved to the cookbook.{" "}
                {autoPic === "busy" ? <><span className="spinner" /> Making a picture of the dish…</> : autoPic === "failed" ? "The picture didn't work; try More › New picture." : null}
                {" "}Tap Edit to change anything, or More › Delete if it&apos;s not right.
              </span>
              <button type="button" className="btn alt small" onClick={() => setJustSaved(false)}>OK</button>
            </div>
          )}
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
                  <div className="small">{recipe.ai_generated ? "Tip" : <>Oma&apos;s tip</>}</div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </article>
  );
}
