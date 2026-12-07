"use client";

import type { Recipe } from "@/lib/recipe";
import { PHOTO_WIDTH, photoUrl } from "@/lib/data";

/**
 * The recipe's photo, or a warm placeholder with its first letter.
 * Big pictures (the top of the list, the recipe page) load at 1200 px wide, cards at 600 px,
 * instead of the full-size original. If resizing ever fails, it falls back to the original.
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
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={recipe.title}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      onError={(e) => { if (e.currentTarget.src !== original) e.currentTarget.src = original; }}
    />
  );
}
