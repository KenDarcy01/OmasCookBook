# Oma's Cookbook in the App Store and Google Play

The phone apps are the same cookbook as https://omascookbook.app/recipes/, wrapped with
[Capacitor](https://capacitorjs.com) and bundled inside the app so it opens instantly and reads offline.

| | |
|---|---|
| App name | Oma's Cookbook |
| iOS bundle ID | `app.omascookbook` |
| Android application ID | `app.omascookbook.android` (new app in the CoachSmart Play account, 7 Dec 2026) |
| Version | 1.0.1 (build number = GitHub Actions run number) |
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

### Google (CoachSmart organisation account)
Since 7 Dec 2026 the Android app is published from the **CoachSmart organisation** Google Play developer account
(an organisation account needs no 12-tester closed test before production). Package name `app.omascookbook.android`;
the earlier draft `app.omascookbook` in Ken's personal Play account is no longer used. The store shows CoachSmart as the developer.
Nothing else of CoachSmart's is touched: Oma's Cookbook is a separate app in that account, and its service account only has access to this app.

1. In the CoachSmart Play Console, create the app "Oma's Cookbook" (App, **Free**, accept the declarations). Free is permanent on Play.
2. The upload key is the same as before (GitHub secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`, PKCS12, alias `upload`,
   generated 4 Dec 2026, upload certificate SHA-256 `4F:B6:19:27:17:0F:86:D2:12:9C:10:1A:95:09:7F:2D:E3:E2:29:CB:52:DE:16:23:46:3C:5C:59:A4:96:80:89`).
   Play App Signing keeps the real app signing key at Google; a lost upload key can be reset in Play Console → Test and release → App integrity.
3. Run Actions → Phone apps → Run workflow with **android-bundle-only** (after asking Ken). It builds the signed `.aab` (version code = run number)
   and keeps it as a download, with no upload anywhere. Google requires the very first bundle of a new app to be uploaded by hand in Play Console.
4. For automatic uploads: in Google Cloud Console, create a project for Oma's Cookbook, enable the **Google Play Android Developer API**,
   create a service account and a JSON key. In the CoachSmart Play Console → Users and permissions → Invite new users, invite the service
   account's email with **App permissions → Oma's Cookbook only** (not account permissions), with "Release apps to testing tracks" and
   "Release to production". Save the JSON as the secret `PLAY_SERVICE_ACCOUNT_JSON`, replacing the personal account's one.
   Then each run by hand with **android** or **both** (after asking Ken) uploads to the internal testing track; promote it to production in Play Console.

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
> • Large, easy-to-read text with step-by-step methods
> • Recipes you've opened stay on your phone, so they're there in the kitchen even without a signal
> • No account needed to read the recipes, and no ads
>
> New recipes are added by the family as Oma's pages are copied out, so the book keeps growing.

**Keywords (iOS, 100 characters):** recipes,family,cookbook,baking,desserts,puddings,Irish,traditional,home cooking,cakes,bread,dinner
**Category:** Food & Drink (secondary: Lifestyle)
**Age rating:** 4+ / Everyone. In Apple's questionnaire answer None / No to everything (a few recipes use Guinness or brandy as an ingredient; that's cooking, not depicting drinking, so Alcohol stays None): no violence, mature themes, gambling, medical, alcohol, user-generated content shared with other users, messaging, web browsing or purchases. (Recipes are only written by family admins; the public can't post.)
**Price:** free (decided 2 Dec 2026). No in-app purchases, no ads.
**Support URL:** https://omascookbook.app (help@omascookbook.app)
**Privacy policy URL:** https://omascookbook.app/privacy/ (contact privacy@omascookbook.app)
**Copyright:** 2026 Ken Darcy (App Store Connect adds the ©; use the developer name shown on the account)

**Screenshots:** `docs/screenshots/` (taken from the real app by the **App Store screenshots** workflow; re-run it from Actions after big design changes).
- `6.9-inch/` (1320 × 2868) and `6.5-inch/` (1284 × 2778): iPhone. App Store Connect only needs the 6.9" set; it scales it down for smaller iPhones.
- `ipad-13-inch/` (2064 × 2752): needed because the app also runs on iPad (`TARGETED_DEVICE_FAMILY = 1,2`).
- Order: 1 home, 2 recipe list, 3 a recipe, 4 ingredients and method, 5 cook mode, 6 adding a recipe (admin).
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
> To try adding a recipe: tap "+ Add" and pick one of three ways: "Oma's own recipe" (type it, or photograph a handwritten recipe card, then tap "Tidy it up"), "Ask for a recipe" (say or type what you're making), or "Copy a dish" (photograph a dish). Then tap "Save recipe". On the recipe list, an admin can also hold the microphone button and speak a request.
>
> AI and privacy (Guideline 5.1.2(i)): the recipe helper sends what the admin types or says, their answers to its questions and any photo they choose to Anthropic, and the picture maker sends a short text description of the dish to Google (Gemini). Before the first use the app shows a "Use the AI helpers?" screen naming both companies and what is sent, and nothing is sent unless the admin taps "Yes". It can be turned off again under Account. Names, emails and account details are never sent. Recipes the AI writes from scratch are labelled "Recipe written by AI". Speech is turned into text by Apple's speech recognition. Readers who don't sign in never use the AI and nothing is collected from them.
>
> Account deletion: when signed in, tap Account (top right), then "Delete my account". Deleting the demo account removes it permanently; if you do, email help@omascookbook.app and we'll restore it straight away.
>
> The app is free, with no in-app purchases, ads or tracking. Contact: help@omascookbook.app

**Google Play → App content → App access:** choose "All or some functionality is restricted", add the same email and password, and the instructions: "Browsing needs no login. Tap 'Admin sign in' at the bottom of any screen to sign in as an admin and add recipes."

## Privacy answers (draft)

What the app does with data, which these answers are based on:
- Readers (no account): nothing is collected. Recipes are fetched from the database; recently opened recipes are cached on the phone only.
- Editors (family members on the allow-list): an email address and password to sign in (Supabase Auth). Recipes and photos they add are stored in Supabase.
  After they agree to a one-time in-app consent screen, recipe text, voice requests (as text) and photos they choose are sent to Anthropic to write recipes, and a text description to Google (Gemini) to paint dish pictures; neither is used for advertising. Speech is turned into text by the phone's own speech recognition (Apple on iPhone); the app doesn't record or keep audio, so **Audio Data is not collected**.
- No analytics, no ads, no tracking, no third-party SDKs for marketing. Accounts can be deleted inside the app (Account → Delete my account).

### Apple App Privacy ("nutrition label")
- **Do you or your third-party partners collect data from this app?** Yes (editors only).
- **Contact Info → Email Address:** collected, linked to the user, used for **App Functionality** only. Not used for tracking.
- **User Content → Photos or Videos:** collected, linked to the user, App Functionality only.
- **User Content → Other User Content (recipes):** collected, linked to the user, App Functionality only.
- Everything else (audio, location, identifiers, usage data, diagnostics, purchases, health, contacts, browsing history): **not collected**.
- These match `ios/App/App/PrivacyInfo.xcprivacy` (the privacy manifest built into the app), which also declares the app's UserDefaults use (reason CA92.1).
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
