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
> • Browse by Baking, Puddings, Breads, Sunday dinner and Soups & starters
> • Large, easy-to-read text with step-by-step methods
> • Recipes you've opened stay on your phone, so they're there in the kitchen even without a signal
> • No account needed to read the recipes, and no ads
>
> New recipes are added by the family as Oma's pages are copied out, so the book keeps growing.

**Keywords (iOS, 100 characters):** recipes,family,cookbook,baking,desserts,puddings,Irish,traditional,home cooking,cakes,bread,dinner
**Category:** Food & Drink (secondary: Lifestyle)
**Age rating:** 4+ / Everyone (no objectionable content, no user-to-user chat, no purchases inside the app)
**Price:** free (decided 2 Dec 2026). No in-app purchases, no ads.
**Support URL:** https://omascookbook.app (help@omascookbook.app)
**Privacy policy URL:** https://omascookbook.app/privacy/ (contact privacy@omascookbook.app)
**Copyright:** © 2026 Oma's Cookbook (or your own name as the developer)

**Review notes for Apple:** "Anyone can browse and read the recipes without signing in. Signing in is only for family members who add and edit recipes; it is not needed to use the app. A demo editor account can be provided on request." (If Apple asks to see editing, create a test editor account and give its sign-in here.)

**Screenshots needed:** iPhone 6.9" (1320 × 2868) and iPad 13" (2064 × 2752) if iPad stays enabled; Play phone screenshots (at least 2). Take them of the recipe list, a recipe page, a category and the photo of a finished dish.

## Privacy answers (draft)

What the app does with data, which these answers are based on:
- Readers (no account): nothing is collected. Recipes are fetched from the database; recently opened recipes are cached on the phone only.
- Editors (family members on the allow-list): an email address and password to sign in (Supabase Auth). Recipes and photos they add are stored in Supabase.
  Recipe text and photos they choose to tidy are sent to Anthropic (Claude) and Google (Gemini) to tidy the text and paint dish pictures; neither is used for advertising.
- No analytics, no ads, no tracking, no third-party SDKs for marketing. Accounts can be deleted inside the app (Account → Delete my account).

### Apple App Privacy ("nutrition label")
- **Do you or your third-party partners collect data from this app?** Yes (editors only).
- **Contact Info → Email Address:** collected, linked to the user, used for **App Functionality** only. Not used for tracking.
- **User Content → Photos or Videos:** collected, linked to the user, App Functionality only.
- **User Content → Other User Content (recipes):** collected, linked to the user, App Functionality only.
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
