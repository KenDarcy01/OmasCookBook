// App Store screenshots of the real app (the native web bundle in out/, live recipes from Supabase).
// Run by .github/workflows/screenshots.yml: serves out/ on :4173, then writes docs/screenshots/<size>/*.png.
// The "Add a recipe" screen needs an admin: it fakes a signed-in session in the browser only
// (no real account, nothing is saved), so no password is needed here.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:4173";
const RECIPE = process.env.RECIPE ?? "chocolate-eclairs";
const SIZES = [
  { name: "6.9-inch", width: 440, height: 956, scale: 3 }, // iPhone 1320 x 2868
  { name: "6.5-inch", width: 428, height: 926, scale: 3 }, // iPhone 1284 x 2778
  { name: "ipad-13-inch", width: 1032, height: 1376, scale: 2, ipad: true }, // iPad 2064 x 2752
];
const PROJECT = "fpgrghfzlpfxoshlamjo";

function fakeSession() {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const user = {
    id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated",
    email: "oma@example.com", app_metadata: { provider: "email" }, user_metadata: {}, created_at: new Date().toISOString(),
  };
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, email: user.email, role: "authenticated", exp: now + 86400 })}.x`;
  return { user, session: { access_token: jwt, token_type: "bearer", expires_in: 86400, expires_at: now + 86400, refresh_token: "screenshot", user } };
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  // Wait for fonts and the pictures on screen (lazy pictures further down never load, so cap the wait).
  await page.evaluate(async () => {
    await document.fonts.ready;
    const onScreen = [...document.images].filter((i) => i.getBoundingClientRect().top < window.innerHeight && !i.complete);
    const loaded = Promise.all(onScreen.map((i) => new Promise((r) => { i.onload = i.onerror = r; })));
    await Promise.race([loaded, new Promise((r) => setTimeout(r, 15000))]);
  });
  await page.waitForTimeout(800);
}

const browser = await chromium.launch();
for (const s of SIZES) {
  const dir = `docs/screenshots/${s.name}`;
  mkdirSync(dir, { recursive: true });
  const options = {
    viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale, isMobile: true, hasTouch: true,
    userAgent: s.ipad
      ? "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"
      : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  };
  const ctx = await browser.newContext(options);
  // The store apps never show the web "add to home screen" tip, so keep it out of the shots.
  const noInstallTip = () => localStorage.setItem("oma-install-dismissed", "yes");
  await ctx.addInitScript(noInstallTip);
  const page = await ctx.newPage();

  await page.goto(`${BASE}/recipes/`);
  await settle(page);
  await page.screenshot({ path: `${dir}/1-recipes.png` });

  await page.evaluate(() => window.scrollTo(0, document.querySelector(".pill")?.getBoundingClientRect().top + window.scrollY - 16 || 600));
  await settle(page);
  await page.screenshot({ path: `${dir}/2-recipe-list.png` });

  await page.goto(`${BASE}/recipe/?slug=${RECIPE}`);
  await settle(page);
  await page.screenshot({ path: `${dir}/3-recipe.png` });

  await page.evaluate(() => document.getElementById("ing-h")?.scrollIntoView());
  await page.evaluate(() => window.scrollBy(0, -16));
  await settle(page);
  await page.screenshot({ path: `${dir}/4-ingredients.png` });

  const cook = page.getByRole("button", { name: /start cooking/i });
  if (await cook.count()) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await cook.first().click();
    await settle(page);
    await page.screenshot({ path: `${dir}/5-cook-mode.png` });
  }

  // Admin view: fake session + the two editor checks, in this browser only.
  const { user, session } = fakeSession();
  const admin = await browser.newContext(options);
  await admin.addInitScript(noInstallTip);
  await admin.addInitScript(([key, value]) => localStorage.setItem(key, value), [`sb-${PROJECT}-auth-token`, JSON.stringify(session)]);
  const ap = await admin.newPage();
  await ap.route("**/rest/v1/rpc/oma_is_editor*", (r) => r.fulfill({ json: true }));
  await ap.route("**/rest/v1/rpc/oma_is_demo_editor*", (r) => r.fulfill({ json: false }));
  await ap.route("**/auth/v1/user*", (r) => r.fulfill({ json: user }));
  await ap.route("**/auth/v1/token*", (r) => r.fulfill({ json: session }));
  await ap.goto(`${BASE}/add/`);
  await settle(ap);
  const box = ap.locator("textarea:visible").first();
  if (await box.count()) {
    await box.fill("Apple tart\n\n8oz plain flour, 4oz butter, pinch of salt, a little cold water.\n\n2 large Bramley apples, peeled and sliced, 3oz sugar, a few cloves.\n\nRub the butter into the flour, bind with the water and rest it. Line a plate, fill with the apples and sugar, cover and bake in a hot oven (gas 6) about 40 mins until golden. Dust with sugar.");
  }
  await settle(ap);
  await ap.screenshot({ path: `${dir}/6-add-recipe.png` });
  await admin.close();
  await ctx.close();
}
await browser.close();
console.log("Screenshots written to docs/screenshots/");
