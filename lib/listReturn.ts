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

// historyLength is filled in when the recipe page opens (history.length then), so a later Back can tell
// whether the list is still right behind it. Counting at tap time fails after an earlier Back, because
// the browser still holds the "forward" page then.
type Spot = { category: string; y: number; slug: string; historyLength: number | null };

function read(): Spot | null {
  try {
    return JSON.parse(sessionStorage.getItem(SPOT_KEY) ?? "null") as Spot | null;
  } catch {
    return null;
  }
}

/** The list calls this as a recipe is tapped. */
export function rememberListSpot(category: string, slug: string) {
  write({ category, y: window.scrollY, slug, historyLength: null });
}

function write(spot: Spot) {
  try { sessionStorage.setItem(SPOT_KEY, JSON.stringify(spot)); } catch { /* ignore */ }
}

/** The recipe page calls this as it opens: note where in history we are, if we came from the list. */
export function arrivedFromList(slug: string) {
  const spot = read();
  if (spot && spot.slug === slug && spot.historyLength === null) write({ ...spot, historyLength: window.history.length });
}

/** The list page this recipe was opened from ("/recipes/" if we don't know). */
export function listHref(): string {
  const spot = read();
  return spot?.category ? `/recipes/?c=${encodeURIComponent(spot.category)}` : "/recipes/";
}

/** True when the page right behind this one in history is the list this recipe was opened from. */
export function listIsBehind(slug: string): boolean {
  const spot = read();
  return Boolean(spot && spot.slug === slug && spot.historyLength !== null && window.history.length === spot.historyLength);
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
