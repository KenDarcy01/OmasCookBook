"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AskForRecipe } from "@/components/AskForRecipe";
import { RecipeImage } from "@/components/RecipeImage";
import { rememberListSpot, takeListScroll } from "@/lib/listReturn";
import { friendlyError, listRecipes, savedRecipes, useEditor } from "@/lib/data";
import { CATEGORIES, formatMinutes, type Recipe } from "@/lib/recipe";

export const recipeHref = (slug: string) => `/recipe/?slug=${encodeURIComponent(slug)}`;

/**
 * The lists loaded while the app is open, by category. Coming back from a recipe shows the list
 * straight away from here (no "Opening the recipe box…" flash, no blank page), then refreshes quietly.
 */
const shown = new Map<string, Recipe[]>();

export function Home() {
  const c = useSearchParams().get("c");
  const category = CATEGORIES.find((x) => x === c);
  const key = category ?? "";
  const [recipes, setRecipes] = useState<Recipe[] | null>(() => shown.get(key) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { isEditor } = useEditor();

  useEffect(() => {
    let alive = true;
    // Keep showing what we already have for this category while it refreshes.
    setRecipes(shown.get(key) ?? null);
    setError(null);
    listRecipes(category).then(
      (r) => {
        if (!alive) return;
        shown.set(key, r);
        setRecipes(r);
      },
      (e) => {
        if (!alive) return;
        setError(friendlyError(e));
        // Show what this device saw last time, so the recipes can still be read with no signal.
        const saved = savedRecipes(category);
        if (saved?.length) setRecipes(saved);
      },
    );
    return () => { alive = false; };
  }, [category, key, attempt]);

  // Back from a recipe: put the list where it was, once the cards are on the page.
  const restoreTo = useRef<number | null | undefined>(undefined);
  if (restoreTo.current === undefined && typeof window !== "undefined") restoreTo.current = takeListScroll(key);
  useLayoutEffect(() => {
    if (restoreTo.current == null || !recipes) return;
    const y = restoreTo.current;
    restoreTo.current = null;
    window.scrollTo(0, y);
    // Pictures can still be loading; nudge again after they've had a moment, unless she has scrolled since.
    const t = setTimeout(() => { if (window.scrollY < y - 4) window.scrollTo(0, y); }, 150);
    return () => clearTimeout(t);
  }, [recipes]);

  // The big picture at the top is the newest of Oma's own recipes (AI-written ones aren't "from Oma").
  // The list runs oldest first, so look from the end.
  const newestFirst = recipes ? [...recipes].reverse() : null;
  const featured = newestFirst && !category
    ? (newestFirst.find((r) => r.photo_path && !r.ai_generated) ?? newestFirst.find((r) => r.photo_path) ?? newestFirst[0])
    : undefined;
  const rest = (recipes ?? []).filter((r) => r !== featured);

  return (
    <div className="wrap">
      <div className="home-head">
        <div>
          <p className="small" style={{ margin: 0 }}>
            {recipes ? `Hello, love! ${recipes.length} ${recipes.length === 1 ? "recipe" : "recipes"}${category ? ` in ${category}` : ""}` : "Hello, love!"}
          </p>
          <h1>Oma&apos;s Cookbook</h1>
        </div>
        <p className="hand" style={{ fontSize: 24, margin: 0, maxWidth: 360 }}>The bakes, the puddings and the Sunday dinners.</p>
      </div>

      {/* Admins can ask for a new recipe right here: hold, talk, let go. */}
      {isEditor && !category && <div className="ask-home"><AskForRecipe kind="ask" compact /></div>}

      {featured && (
        <Link href={recipeHref(featured.slug)} className="hero" onClick={() => rememberListSpot(key, featured.slug)}>
          <RecipeImage recipe={featured} priority />
          <div className="over">
            <span className="tag">{featured.ai_generated ? "Newest recipe" : "Latest from Oma"}</span>
            <b>{featured.title}</b>
            <span style={{ opacity: 0.85, fontSize: 14 }}>
              {[featured.season, formatMinutes(featured.total_minutes), featured.yield_amount && `${featured.yield_amount} ${featured.yield_unit ?? ""}`]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </Link>
      )}

      <nav className="cats" aria-label="Categories">
        <Link href="/recipes/" className={`pill${!category ? " on" : ""}`}>All</Link>
        {CATEGORIES.map((cat) => (
          <Link key={cat} href={`/recipes/?c=${encodeURIComponent(cat)}`} className={`pill${category === cat ? " on" : ""}`}>
            {cat}
          </Link>
        ))}
      </nav>

      {error && (
        <div className="error notice" role="alert">
          <span>{error}{recipes ? " Showing the recipes saved on this device." : ""}</span>
          <button type="button" className="btn alt small" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
      )}
      {!recipes && !error && <p className="muted" role="status" style={{ padding: "40px 0" }}>Opening the recipe box…</p>}
      {recipes && recipes.length === 0 && !error && (
        <div className="empty">
          <p className="hand" style={{ fontSize: 30 }}>{isEditor ? "Nothing here yet." : "No recipes here yet. Check back soon!"}</p>
          {isEditor && <Link href="/add/" className="btn">Add a recipe</Link>}
        </div>
      )}
      {rest.length > 0 && (
        <div className="grid">
          {rest.map((r) => (
            <Link key={r.id} href={recipeHref(r.slug)} className="card" onClick={() => rememberListSpot(key, r.slug)}>
              <div className="photo"><RecipeImage recipe={r} /></div>
              <div className="t">
                {r.title}
                <span>{[r.category, formatMinutes(r.total_minutes)].filter(Boolean).join(" · ")}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
