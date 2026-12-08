"use client";

import type { Recipe } from "@/lib/recipe";
import { PHOTO_WIDTH, photoUrl } from "@/lib/data";

/** Pictures already shown since the app opened. */
const shown = new Set<string>();

/**
 * The recipe's photo, or a warm placeholder with its first letter.
 * Big pictures (the top of the list, the recipe page) load at 1200 px wide, cards at 600 px,
 * instead of the full-size original. If resizing ever fails, it falls back to the original.
 * A picture already shown once (say, coming back to the list) is drawn straight away instead of
 * lazily, so the list doesn't look like it's loading again.
 */
export function RecipeImage({ recipe, priority = false }: { recipe: Recipe; priority?: boolean }) {
  const url = photoUrl(recipe.photo_path, priority ? PHOTO_WIDTH.large : PHOTO_WIDTH.card);
  if (!url) {
    return (
      <div className="ph" aria-hidden="true">
        {recipe.title.replace(/^Oma'?s\s+/i, "").charAt(0)}
      </div>
    );
  }
  const original = photoUrl(recipe.photo_path)!;
  const seen = shown.has(url);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={recipe.title}
      loading={priority || seen ? "eager" : "lazy"}
      decoding={seen ? "sync" : "async"}
      onLoad={() => shown.add(url)}
      onError={(e) => { if (e.currentTarget.src !== original) e.currentTarget.src = original; }}
    />
  );
}
