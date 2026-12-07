/**
 * Getting from a recipe back to the same spot in the list.
 *
 * When a recipe is opened from the list we note the list's category, how far down it was scrolled,
 * and how long the browser history was. The recipe's Back button then either steps back in history
 * (when the list is right behind it) or opens the list fresh; either way the list scrolls back to
 * where it was. The list itself is kept in memory (see Home), so it shows at once with no reload.
 */

const SPOT_KEY = "oma:list-spot";
const RETURN_KEY = "oma:list-return";

type Spot = { category: string; y: number; slug: string; historyLength: number };

function read(): Spot | null {
  try {
    return JSON.parse(sessionStorage.getItem(SPOT_KEY) ?? "null") as Spot | null;
  } catch {
    return null;
  }
}

/** The list calls this as a recipe is tapped. */
export function rememberListSpot(category: string, slug: string) {
  const spot: Spot = { category, y: window.scrollY, slug, historyLength: window.history.length };
  try { sessionStorage.setItem(SPOT_KEY, JSON.stringify(spot)); } catch { /* ignore */ }
}

/** The list page this recipe was opened from ("/recipes/" if we don't know). */
export function listHref(): string {
  const spot = read();
  return spot?.category ? `/recipes/?c=${encodeURIComponent(spot.category)}` : "/recipes/";
}

/** True when the page right behind this one in history is the list this recipe was opened from. */
export function listIsBehind(slug: string): boolean {
  const spot = read();
  return Boolean(spot && spot.slug === slug && window.history.length === spot.historyLength + 1);
}

/** Say we're heading back to the list, so it puts its scroll back. */
export function markReturningToList() {
  try { sessionStorage.setItem(RETURN_KEY, "1"); } catch { /* ignore */ }
}

/** The list calls this as it opens: where to scroll to, if we're coming back to it. */
export function takeListScroll(category: string): number | null {
  try {
    const returning = sessionStorage.getItem(RETURN_KEY) === "1";
    sessionStorage.removeItem(RETURN_KEY);
    const spot = read();
    return returning && spot && spot.category === category ? spot.y : null;
  } catch {
    return null;
  }
}
