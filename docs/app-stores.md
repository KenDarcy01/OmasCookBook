# Oma's Cookbook in the App Store and Google Play

The phone apps are the same cookbook as https://omascookbook.app/recipes/, wrapped with
[Capacitor](https://capacitorjs.com) and bundled inside the app so it opens instantly and reads offline.

| | |
|---|---|
| App name | Oma's Cookbook |
| Bundle ID / application ID | `app.omascookbook` |
| Version | 1.0 (build number = GitHub Actions run number) |
| iOS minimum | iOS 16 |
| Android minimum | Android 8 (API 26) |
| Icon and splash | `assets/` (generated into `ios/` and `android/` with `@capacitor/assets`) |

## How it builds

- `npm run build:native` builds the static cookbook into `out/` for the app (no landing page; it opens on the recipe list).
- `npx cap sync` copies it into the iOS and Android projects.
- The **Phone apps** workflow (`.github/workflows/apps.yml`) builds both apps on every pull request and on `main`.
  On `main` the iOS app goes to TestFlight and the Android app is signed for Google Play (see below). The Android debug APK can be downloaded from any run and installed on a phone for testing.

To work on the apps on a Mac: `npm ci && npm run cap:ios && npx cap open ios` (Node 24 or newer).

## Still to do before the stores (later, with Ken's personal accounts)

### Apple (TestFlight, then App Store)
1. In the personal Apple Developer account, register the bundle ID `app.omascookbook`
   (Certificates, Identifiers & Profiles → Identifiers).
2. In App Store Connect, create a new app: name "Oma's Cookbook", primary language English (U.K.) or (U.S.), bundle ID `app.omascookbook`, SKU `omascookbook`.
3. In App Store Connect → Users and Access → Integrations → App Store Connect API, create a **Team key** with the **Admin** role
   (Admin is needed so Xcode can create the distribution certificate itself). Download the `.p8` file (it can only be downloaded once).
4. Add these GitHub repository secrets (Settings → Secrets and variables → Actions):
   - `APPLE_TEAM_ID`: the 10-character Team ID (Membership details page)
   - `APP_STORE_CONNECT_KEY_ID`: the key's ID
   - `APP_STORE_CONNECT_ISSUER_ID`: the Issuer ID shown above the keys list
   - `APP_STORE_CONNECT_KEY_P8`: the whole text of the `.p8` file

Done 3 Dec 2026. With those, the **iOS upload to TestFlight** job in the Phone apps workflow signs with Xcode's cloud-managed certificates (no certificate files, no fastlane match repo) and uploads a new build only when the workflow is run by hand (Actions → Phone apps → Run workflow), after asking Ken; merges to `main` no longer upload. The build number is the workflow run number.
5. In App Store Connect → TestFlight, add yourself (and Oma) to an **Internal Testing** group, then install the TestFlight app on the phone to get each new build.

**Must do before April 2027:** Apple will only accept uploads built with the iOS 27 SDK (Xcode 27), warning ITMS-90725.
As of 3 Dec 2026 GitHub's macOS runner (macos-26 image) only has Xcode 26.x, so builds use Xcode 26.6.
The workflow already switches to the newest Xcode 27 by itself once the runner has one; if none has appeared by March 2027,
change `runs-on: macos-latest` to a newer macOS runner image that includes Xcode 27.

### Google (internal testing, then production)
Ken's personal Google Play developer account (not CoachSmart's). Package name `app.omascookbook`.

1. In the Play Console, create the app "Oma's Cookbook" (App, **Free**, accept the declarations). Free is permanent on Play: a free app can never later become paid.
2. Add the upload key as GitHub repository secrets (Settings → Secrets and variables → Actions):
   - `ANDROID_KEYSTORE_BASE64`: the upload keystore (PKCS12, key alias `upload`), base64 encoded
   - `ANDROID_KEYSTORE_PASSWORD`: its password (store and key share it)

   The key was generated on 4 Dec 2026 (upload certificate SHA-256 `4F:B6:19:27:17:0F:86:D2:12:9C:10:1A:95:09:7F:2D:E3:E2:29:CB:52:DE:16:23:46:3C:5C:59:A4:96:80:89`).
   Play App Signing keeps the real app signing key at Google, so if this upload key is ever lost it can be reset in Play Console → Test and release → App integrity.
3. Run Actions → Phone apps → Run workflow. The **Android upload to Google Play** job builds a signed `.aab` (version code = run number) and keeps it as a download.
   Google requires the very first bundle to be uploaded by hand: Play Console → Test and release → Testing → Internal testing → Create new release → upload that `.aab` → Save → Review → Roll out.
   Add testers (email list) on the Testers tab and open the opt-in link on the phone.
4. For automatic uploads: in Google Cloud Console (same Google account), create a project, enable the **Google Play Android Developer API**, create a service account and a JSON key for it.
   In Play Console → Users and permissions → Invite new users, invite the service account's email with access to Oma's Cookbook and the permission **Release apps to testing tracks**.
   Save the whole JSON file as the secret `PLAY_SERVICE_ACCOUNT_JSON`.
   From then on each run by hand (Actions → Phone apps → Run workflow, after asking Ken) uploads a new build to internal testing (as a draft to roll out by hand while the app has never been reviewed).
5. **Production on a new personal account:** Google requires a closed test with at least 12 testers opted in for 14 days in a row before production access can be requested.

### Supabase
- Password reset emails from the app link to https://omascookbook.app/reset/, so `https://omascookbook.app/**` must be in Supabase Auth → URL Configuration → Redirect URLs.

## Store listing (draft)

**Name:** Oma's Cookbook
**Subtitle (iOS, 30 characters):** Family recipes, from Oma's book
**Short description (Play, 80 characters):** Oma's family recipes: the bakes, the puddings and the Sunday dinners.

**Description:**

> Oma's Cookbook brings a much-loved family recipe book to your phone.
>
> For years Oma has kept her favourite recipes in a handwritten book: the cakes and tarts, the puddings, the breads, the soups and the Sunday dinners that the family grew up on. Now every one of them is here, written out clearly with ingredients and method, and photographed so you know what you're aiming for.
>
> • Browse by category: baking, puddings, breads, dinners and more
> • Large, easy-to-read text, and a cook mode that walks you through one step at a time with the screen kept on
> • Share any recipe with a link, by message or email
> • Recipes you've opened stay on your phone, so they're there in the kitchen even without a signal
> • No account needed to read the recipes, and no ads
>
> New recipes are added by the family as Oma's pages are copied out, so the book keeps growing. The family can also ask the app's AI helper for a new recipe by voice, or snap a dish they've enjoyed and have its recipe worked out; those recipes are clearly marked "Recipe written by AI".

**Keywords (iOS, 100 characters):** recipes,family,cookbook,baking,desserts,puddings,Irish,traditional,home cooking,cakes,bread,dinner
**Category:** Food & Drink (secondary: Lifestyle)
**Age rating:** 4+ / Everyone. In Apple's questionnaire answer None / No to everything: no violence, mature themes, gambling, medical, messaging, web browsing, advertising, parental controls or purchases.
- *User-Generated Content:* No. Recipes are only written by a few family admins on an allow-list; the public can't post, comment or upload.
- *Alcohol, Tobacco or Drug Use or References:* None. A few recipes use alcohol as a cooking ingredient (Guinness in a stew, brandy in a Christmas pudding), which isn't a depiction or promotion of drinking. If Apple ever disagrees, the answer would become "Infrequent/Mild", which may raise the rating.
- *AI:* the AI helper only writes recipes for signed-in admins; there's no chatbot or open conversation, so nothing in the questionnaire applies.
**Price:** free (decided 2 Dec 2026). No in-app purchases, no ads.
**Support URL:** https://omascookbook.app (help@omascookbook.app)
**Privacy policy URL:** https://omascookbook.app/privacy/ (contact privacy@omascookbook.app)
**Copyright:** 2026 Ken Darcy (App Store Connect adds the ©; use the developer name shown on the account)

**Screenshots:** `docs/screenshots/` (taken from the real app by the **App Store screenshots** workflow; re-run it from Actions after big design changes). Last taken 6 Dec 2026, after the voice, Copy a dish, cook mode and phone layout changes. The workflow commits as github-actions, whose commits don't start the PR checks, so push any later commit (or merge main) to get the checks to run.
- `6.9-inch/` (1320 × 2868) and `6.5-inch/` (1284 × 2778): iPhone. App Store Connect only needs the 6.9" set; it scales it down for smaller iPhones.
- `ipad-13-inch/` (2064 × 2752): needed because the app also runs on iPad (`TARGETED_DEVICE_FAMILY = 1,2`).
- Order: 1 home, 2 a recipe, 3 cook mode, 4 asking for a recipe by voice (admin), 5 the three ways to add a recipe (admin).
- Google Play: use the 6.9" set (any 9:16-ish phone screenshots of 320 to 3840 px work; at least 2).

## App Review (Apple) and App access (Google Play)

The app has a sign-in, but only for family admins, so reviewers get a demo admin account:

- **Email:** `appreview@omascookbook.app`
- **Password:** not stored in this repo. It's in App Store Connect → the app → App Review Information, and Ken has it.
- It's a *demo* admin (`oma_editors.demo = true`, migrations `20261203160000` and `20261203160100`): recipes it adds are saved as hidden drafts the public never sees, and it can only edit or delete recipes it added itself. It can't change the family's recipes.
- If a reviewer deletes it (Account → Delete my account), re-run `supabase/migrations/20261203160100_oma_app_review_account.sql` from Actions → Apply database migrations → Run workflow. It comes back with the same password.
- To clear reviewers' test recipes: `delete from public.oma_recipes where created_by = (select id from auth.users where email = 'appreview@omascookbook.app');` in a migration.

**App Store Connect → App Review Information:** tick **Sign-in required**, enter the email and password above, and paste these notes:

> Oma's Cookbook is a family recipe book. Anyone can browse and read every recipe without an account, and there is no sign-up: members of the public can't create accounts.
>
> Signing in is only for the family admins who copy out Oma's handwritten recipes and add or edit them. To sign in, scroll to the bottom of any screen and tap "Admin sign in", then use the demo account provided.
>
> The demo account is a real admin account with one safety limit: recipes it adds are saved as hidden drafts that the public never sees, and it can only edit or delete the recipes it added, not the family's own recipes.
>
> AI and your permission: the first time an admin uses an AI feature, the app shows a "Use the AI helper?" screen that says exactly what is sent (what they typed or said, and any photos they chose) and to whom (Anthropic's Claude AI for the recipe text and photos; Google Gemini for a short description of the dish, to paint its picture). Nothing is sent unless they tap Allow. They can withdraw permission any time under Account → AI helper. Readers never use AI features and nothing of theirs is sent anywhere.
>
> To try the admin features after signing in, tap "+ Add" and pick one of three options:
> 1. "Oma's own recipe": type a recipe any way you like (or photograph a recipe card) and tap "Tidy it up". Check the tidied recipe and tap "Save recipe".
> 2. "Ask for a recipe": hold the microphone button, say something like "I'm making scones for eight", and let go (or type it and tap Ask). The app may ask a quick question with tap-to-answer choices, then writes the recipe and saves it (marked "Recipe written by AI"). The first use asks for microphone and speech recognition permission.
> 3. "Copy a dish": take or choose a photo of a plate of food and tap "Work out the recipe".
>
> On any recipe page: "Start cooking" shows one step at a time, and "Share" opens the share sheet with a link to the recipe. Admins also have "Edit", and "More" → New picture / Use my own photo / Delete recipe.
>
> Account deletion: when signed in, tap Account (top right), then "Delete my account". Deleting the demo account removes it permanently; if you do, email help@omascookbook.app and we'll restore it straight away.
>
> The app is free, with no in-app purchases, ads or tracking. Contact: help@omascookbook.app

**Google Play → App content → App access:** choose "All or some functionality is restricted", add the same email and password, and the instructions: "Browsing needs no login. Tap 'Admin sign in' at the bottom of any screen to sign in as an admin and add recipes."

## Privacy answers (draft)

What the app does with data, which these answers are based on:
- Readers (no account): nothing is collected. Recipes are fetched from the database; recently opened recipes are cached on the phone only. Share uses the phone's share sheet; the app doesn't see where a recipe goes.
- Editors (family members on the allow-list): an email address and password to sign in (Supabase Auth). Recipes and photos they add are stored in Supabase.
  After they agree on the in-app "Use the AI helper?" screen (App Review guideline 5.1.2(i)), recipe text, what they say (as text) and photos they choose (recipe cards, or a dish to work out) are sent to Anthropic (Claude); a description of the dish goes to Google (Gemini) to paint its picture. Neither is used for advertising. Photos of dishes sent to "Copy a dish" are not stored.
- Voice: hold-to-talk uses the system speech recognition (Apple's on iOS). The app never records or uploads audio itself, so Audio Data is **not collected** by us; only the text it produces is sent (covered by Other User Content).
- No analytics, no ads, no tracking, no third-party SDKs for marketing. Accounts can be deleted inside the app (Account → Delete my account).

### Apple App Privacy ("nutrition label")
- **Do you or your third-party partners collect data from this app?** Yes (editors only).
- **Contact Info → Email Address:** collected, linked to the user, used for **App Functionality** only. Not used for tracking.
- **User Content → Photos or Videos:** collected, linked to the user, App Functionality only.
- **User Content → Other User Content (recipes, and what admins type or say to the AI helper):** collected, linked to the user, App Functionality only.
- **User Content → Audio Data:** not collected (speech is turned into text by Apple's speech recognition on the device's behalf; we never receive audio).
- Everything else (location, identifiers, usage data, diagnostics, purchases, health, contacts, browsing history): **not collected**.
- **Tracking:** No.
- **Export compliance:** uses only standard HTTPS encryption, so `ITSAppUsesNonExemptEncryption` is set to NO in `Info.plist` (no yearly self-classification report needed).

### Google Play Data safety
- **Does your app collect or share any of the required user data types?** Yes.
- **Is all of the user data collected by your app encrypted in transit?** Yes.
- **Do you provide a way for users to request that their data is deleted?** Yes (in the app, and by email to privacy@omascookbook.app).
- **Personal info → Email address:** collected, not shared, required for editors only (optional for the app), purpose: Account management, App functionality.
- **Photos and videos → Photos:** collected, not shared, optional, purpose: App functionality.
- **App activity → Other user-generated content (recipes):** collected, not shared, optional, purpose: App functionality.
- Processing by Anthropic and Google on our behalf counts as a service provider, not "sharing", under Play's definitions.
- **Ads:** the app contains no ads. **Target audience:** 18+ editors, readers of all ages (not designed for children). **Content rating questionnaire:** Reference/Food, no violence, no user interaction, no purchases.
