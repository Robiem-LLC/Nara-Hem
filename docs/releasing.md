# Branches and releases

Work happens on `dev`. Once it's checked, `dev` is merged into `main`, and `main` is what people get.

## Pushes to `dev`

Builds to try out; nothing reaches the public:

- **Server:** tests on SQLite and PostgreSQL, and the `dev` image.
- **iPhone:** simulator tests, Swift formatting, and an Ad Hoc copy on the Mac's share.
- **Android:** unit tests and lint, and a test APK on the Mac's share: shrunk by R8 exactly like the
  Play Store release, so try it on a phone before releasing.
- **Formatting** for every language.

A test APK is signed with the build Mac's own key, so it can't be installed over a release (or the
other way round) without uninstalling first.

## Pushes to `main`

- **Website:** built and published.
- **Server:** the `latest` image.

Nothing is signed, sent to TestFlight or released for Android by a push. Those are manual runs, so
`main` can take changes without releasing anything.

## Releasing the apps

In GitHub, open **Actions**, pick the workflow, click **Run workflow** and choose `main`:

- **iPhone:** "iOS Mac mini" with **signing** set to `app-store`. It's signed for the App Store and
  uploaded to TestFlight.
- **Android:** "Android" with **release** ticked. The APK and Play Store bundle are signed with the
  release key and copied to the Mac's share, and a new version becomes a GitHub Release (below).
  Release builds are shrunk and obfuscated by R8: with the bundle, upload its
  `NaraHem-Android-<version>-mapping.txt` to Google Play (the version in **App bundle explorer** →
  **Downloads** → **ReTrace mapping file**) so crash reports show real names. Every run also keeps
  its files, bundle and mapping included, as a download on the run for 30 days.

## Store links

[`site/site.json`](../site/site.json) holds the listings: `app_store`, `google_play` and
`alexa_skill`. The website shows each one's official badge
([`docs/marketing/badges`](marketing/badges)) at the bottom right of every page, the App Store badge
in place of the TestFlight button, and the Google Play badge in place of the Android download on the
Android page and in the install guide. On a phone, a badge opens the store's app.

The same file feeds the website's **Support** screen: `kofi` is the Ko-fi page that **Contribute
to the costs** opens (until it's set, the screen says "Coming soon"), and `testimonials` is a list
of `{"quote": "…", "name": "…"}` shown under **What people say** (the section is left out while
the list is empty). **Contribute to the code** opens the repository on GitHub.

Invitation emails take their app links from two repository variables (**Settings** → **Secrets and
variables** → **Actions** → **Variables**): `NARAHEM_IOS_APP_URL` (TestFlight until set) and
`NARAHEM_ANDROID_APP_URL` (the latest GitHub Release APK until set). Set them to the `app_store` and
`google_play` links; the server image built by the next push to `main` uses them.

## Versions

The [`VERSION`](../VERSION) file holds the version both apps show, such as `1.0.1`. To release a new
one:

1. Change `VERSION` on `dev`, and the same version in
   [`custom_components/narahem/manifest.json`](../custom_components/narahem/manifest.json) and the
   Home Assistant add-ons' `config.yaml` (`1.0.1` in
   [`narahem`](../deploy/home-assistant/narahem/config.yaml), `1.0.1-dev` in
   [`narahem-dev`](../deploy/home-assistant/narahem-dev/config.yaml)); a test checks they match.
   Check the builds there.
2. Merge `dev` into `main` and, in the same push, a `v1.0.1` tag on that commit, signed with a key
   in [`.github/allowed_signers`](../.github/allowed_signers), then run the releases above:

   ```bash
   git tag -s v1.0.1 -m "Nära Hem 1.0.1" main
   git push origin main v1.0.1
   ```

When an Android release run builds a version that has no GitHub Release yet and finds its signed
tag on the very commit it built, the Android files are published as that release; invitations link
to the newest one. Otherwise (no tag yet, a tag on another commit, or a version already released)
it still builds, goes to the Mac's share, and says why it didn't release. Pushing the tag later and
running it again releases it then.

The "Release tags" ruleset keeps `v*` tags from being made, moved or deleted by anyone but the
owner. Only commits signed with an allowed key are built at all; commits made on GitHub's website
aren't, and are skipped. Build numbers go up on their own with every run.

## Home Assistant Marketplace

The integration is meant for Home Assistant's Marketplace (called HACS before Home Assistant
2026.11), whose catalog is the [hacs/default](https://github.com/hacs/default) repository. To be
listed once:

1. **Repository settings** (the Marketplace checks them): a **description**, **topics** (for
   example `home-assistant`, `hacs`, `homeassistant-integration`, `location-sharing`,
   `self-hosted`) and **Issues** turned on.
2. **A release that contains the integration:** the Marketplace installs the newest GitHub
   Release, so release a version that has `custom_components/narahem`, as under
   [Versions](#versions).
3. **Passing checks on that commit:** the **Home Assistant** workflow's tests and hassfest, and the
   **Marketplace** workflow (the [HACS action](https://github.com/hacs/action), with no checks
   ignored). If the repository's Actions settings only allow listed actions, add
   `hacs/action@*` there first (**Settings → Actions → General**).
4. **The pull request**, opened by the repository's owner or top contributor: in a fork of
   hacs/default, add `"Robiem-LLC/Nara-Hem"` to the `integration` file in alphabetical order, and
   fill in the template's links: the release, the passing Marketplace run and the passing hassfest
   run. Don't request reviews; they're done in order.

After it's merged, each new GitHub Release reaches Home Assistant users as an update.
