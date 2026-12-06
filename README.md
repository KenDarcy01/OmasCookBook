# Oma's Cookbook

A family cookbook for Oma's recipes: mostly Irish bakes, puddings and Sunday dinners.

- **Add a recipe** (`/add/`): type or paste it, upload a photo of a handwritten card, or speak it. Claude tidies it into ingredients, steps, times and oven temperature, keeping ounces and gas marks next to the metric amounts and Oma's notes as "Oma's tip". Oma checks the draft and saves.
- **Picture of the dish**: after tidying, the recipe gets an appetising photo of the finished dish, made from its name, ingredients and method. Oma can ask for another (optionally saying how it should look, e.g. "with custard"), use the dish photo from the card, or take her own. On a recipe page, editors can make a **New picture** any time and keep it or keep the current photo.
- **Photo studio** (`/recipe/photo/?slug=…`): take or choose a photo; the plate is cut out in the browser and placed on a styled backdrop (marble, linen, wood, slate, tablecloth, cream, or your own), with light and colour fixed and a soft shadow.
- **Browse** (`/`) and **recipe pages** (`/recipe/?slug=…`) with a servings scaler. Recipes already opened on a device still show with no signal.
- **Edit or delete a recipe** (`/recipe/edit/?slug=…`, editors only). Deleting also removes its photos.
- **Account** (`/account/`): sign in, "Forgot your password?" (email link to `/reset/`), change password, sign out, and delete account (an App Store requirement).
- **Privacy policy** (`/privacy/`).

The app opens straight into the recipes: anyone can browse and read them with no account. Only admins sign in (the small **Admin sign in** link in the footer), and only emails on the family editors list (`public.oma_editors`) can add, change or delete recipes or use the recipe helper and picture maker. There's no public sign-up.

**App review:** Apple and Google need a demo admin login to see the editing screens. Create a dedicated Supabase user for the reviewer, add its email to `oma_editors`, put the details in App Store Connect → App Review Information (and Play Console → App access), and remove it from `oma_editors` after review if you like.

## How it fits together

The site is static and hosted on **GitHub Pages**, so everything runs in the browser:

- **Supabase** (the Family Quiz project; everything is prefixed `oma_` / `oma-`): table `oma_recipes`, photo bucket `oma-photos`, and `oma_editors`, the list of emails allowed to add and change recipes. Row-level security enforces that list, so the public key in the site can only read.
- **Claude** runs in the Supabase Edge Function `oma-tidy` (`supabase/functions/oma-tidy`), which holds the API key and only answers signed-in editors.
- **Pictures of the dish** come from the Edge Function `oma-picture`: Claude writes a food-photography brief from the recipe and Google's Gemini image model (`gemini-3.1-flash-image`, "Nano Banana 2"; override with the `GEMINI_IMAGE_MODEL` secret) paints it at 4:3. It's saved to `oma-photos/generated/` as the signed-in editor. Gemini adds an invisible SynthID watermark to every picture.
- **Background removal** (`@imgly/background-removal`) runs on Oma's device.
- **Cost limits**: both helpers call `public.oma_take_ai_quota()` first. Per person per 24 hours: 40 tidy-ups and 30 pictures; 150 of each for everyone together.
- **Deleting an account** goes through the Edge Function `oma-delete-account`. Sign-ins are shared with Ken's other apps, and deleting one cascades into their data, so it always removes cookbook access and deletes the sign-in only when `public.oma_user_in_other_apps()` says no other app uses it.

## One-time setup

1. **Pages**: every push to `main` builds the site and publishes it to the `gh-pages` branch, served at `https://omascookbook.app` (the `cname` in `pages.yml` sets the custom domain). The home page is the plain-HTML landing page in `landing/`, copied over the build along with fresh dish photos from Supabase (`landing/fetch-dishes.sh`); the cookbook itself is at `/recipes/`. If the site doesn't appear after the first publish, set repo Settings → Pages → Source to *Deploy from a branch*, `gh-pages`, `/ (root)`.
2. **Keys**: Supabase dashboard → Edge Functions → Secrets → add `ANTHROPIC_API_KEY` (plus `ANTHROPIC_WORKSPACE_ID` for an organization-wide key) and `GEMINI_API_KEY`.
3. **Sign-ins**: Supabase dashboard → Authentication → Users → *Add user* (email + password, auto-confirm) for Oma and anyone else who adds recipes. Then put their emails on the list in the SQL editor:
   ```sql
   insert into public.oma_editors (email) values ('oma@example.com');
   ```
4. **Password reset links**: Supabase dashboard → Authentication → URL Configuration → Redirect URLs → add `https://omascookbook.app/**` (and the app's other addresses). Without it the reset email points at the project's Site URL instead.

## Working on it

```bash
npm install
cp .env.example .env.local
npm run dev
```

Without the Supabase variables the site shows three example recipes read-only, handy for design work.

`supabase/migrations/` holds the schema and `supabase/functions/` the Edge Functions (`oma-tidy`, `oma-picture`, `oma-delete-account`); all are already applied/deployed to the Family Quiz project. Keep the recipe schema in the function in step with `lib/recipe.ts`.

## Notes

- Background removal downloads its model (a few tens of MB) from `staticimgly.com` the first time it runs on a device, then caches it.
- `@imgly/background-removal` is AGPL-3.0 licensed. That's fine for a family app whose source is on GitHub; if this ever becomes a closed commercial product, swap it for a paid API such as remove.bg.

## Phone apps

The iPhone/iPad and Android apps wrap the same cookbook with Capacitor (`ios/`, `android/`, `capacitor.config.ts`).
See [docs/app-stores.md](docs/app-stores.md) for how they build, the store listing and privacy answers, and what's left before TestFlight and Google Play.
