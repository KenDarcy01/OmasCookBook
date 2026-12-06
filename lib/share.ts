"use client";

import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { BASE_PATH } from "./data";

/** The public web address of a recipe. Inside the phone apps the page's own address can't be opened by others, so use the website. */
export function recipeWebUrl(slug: string): string {
  const origin = process.env.NEXT_PUBLIC_NATIVE_APP ? "https://omascookbook.app" : `${window.location.origin}${BASE_PATH}`;
  return `${origin}/recipe/?slug=${encodeURIComponent(slug)}`;
}

/**
 * Share a recipe's link with the phone's share sheet (WhatsApp, Messages, email…).
 * Where there's no share sheet (most laptops), the link is copied instead.
 * Returns what happened, so the page can say "Link copied".
 */
export async function shareRecipe(r: { slug: string; title: string }): Promise<"shared" | "copied" | "cancelled"> {
  const url = recipeWebUrl(r.slug);
  const text = `${r.title}, from Oma's Cookbook`;
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title: r.title, text, url, dialogTitle: "Share this recipe" });
      return "shared";
    }
    if (typeof navigator.share === "function") {
      await navigator.share({ title: r.title, text, url });
      return "shared";
    }
  } catch (e) {
    // Closing the share sheet without picking anything isn't an error.
    if (/cancel|abort/i.test(String((e as Error)?.message ?? e)) || (e as Error)?.name === "AbortError") return "cancelled";
    // Otherwise fall back to copying the link.
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
