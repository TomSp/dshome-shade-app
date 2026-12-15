# ds Home Shade specification

## Purpose and scope

ds Home Shade is an Android rebuild focused on shade control from the legacy digitalSTROM dS Home Control app (`com.aizo.digitalstrom.control`). The app registers with a local digitalSTROM server, opens an application session, and lists the rooms reported by that server.

## Rooms

The bottom navigation bar shows **Rooms** first and **Actions** second. The app opens on **Rooms**. The tabs have a base height of 72 dp and 12 dp of extra spacing above the system navigation area. **Settings** is available in both tab headers, and room details open in the navigation stack.

The main **Rooms** screen requests `GET https://<IP>:8080/json/apartment/getStructure` with a fresh application-session token in the `token` query parameter. After `ok: true`, the app reads `result.apartment.zones` and caches the numeric ID and name of each zone marked `isPresent: true`. The room ID provides a label for unnamed zones. The cache is in memory and clears when the DSS address changes. If loading fails, the app keeps the last successful list for that server and offers a retry. [digitalSTROM apartment API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=16)

Rooms appear alphabetically by default. The **Reorder rooms** icon to the right of the **Rooms** heading opens up and down controls for each room. **Save order** stores the room IDs in the selected order on the device, keyed to the DSS address and certificate. New rooms appear alphabetically after rooms in the saved order. **Reset to alphabetical** and **Save order** remove the local preference.

Tapping a room opens a screen titled with its name. Each opening requests `getStructure` again with a fresh application-session token. The app matches the room by ID and lists devices from that zone's `devices` array when both `isPresent` and `isValid` are `true`. Devices appear alphabetically by display name, ignoring case. Empty rooms show a message. Failed requests use the shared error popup and offer a retry.

The app caches active devices by room in memory, including each device's name and any dSUID returned by the DSS. A successful room refresh replaces that room's device cache. Changing the DSS address clears the cache.

The **Reorder devices** icon beside the room title opens arrows to move devices up or down. **Save order** stores the order on the phone for that DSS address, certificate, and room. It identifies each device by dSUID when available and by display name otherwise. New devices appear alphabetically after devices in the saved order. **Cancel** discards edits. To remove the custom order, choose **Reset to alphabetical** and save.

Each device row shows **Up**, **Down**, and **Stop** icon buttons on the right. Enabled controls show a green pressed highlight and ripple. For devices with a cached dSUID, tapping a button sends `GET /json/device/callScene` on port `8080` with `dsuid`, `sceneNumber`, `force=true`, and a fresh application-session `token`. The scene numbers are `5` for **Up**, `0` for **Down**, and `15` for **Stop**. The app expects `ok: true` and shows failures through the shared error popup. Controls are disabled for devices without a dSUID.

## Actions

Select the **Actions** tab to see the action list. Opening it while signed in sends `GET /json/property/query` on port `8080` with `query=/usr/events/*(id,name,disabled)` and a fresh application-session `token`. The app requires `ok: true` and reads `result.events`. Each returned event name appears as an action button, with a label for entries disabled on the DSS. Query failures use the shared HTTP error popup and offer **Retry**.

Tapping an enabled action outside edit mode shows a green pressed highlight and ripple, then sends `GET /json/event/raise` with `name=highlevelevent`, the URL-encoded value `id=<event ID>` in `parameter`, and a fresh application-session `token`. The DSS must respond with `ok: true`. Failures use the shared HTTP error popup.

The Actions tab refreshes without a loading message. Action buttons have a uniform width in a two-column grid and use the standard room button height. Their white background, border, and dark text match the room page. Entries disabled on the DSS have a muted background and a status label. Narrow windows and larger system text sizes use one column.

Both tabs display **ds Home Shade** in the app bar and use the same style for their **Rooms** and **Actions** page headings. Tap **Edit actions**, then press and hold a button or empty slot to drag it. **Add empty slot** creates a gap you can move anywhere in the grid. Dropping a button into a gap leaves its former spot empty. The **×** on a button hides the action and leaves an empty slot. The **×** on an empty slot removes it. **Show** below the grid restores a hidden action at the end. **Save changes** stores the layout, empty slots, and hidden action IDs on the phone for that DSS address and certificate. **Cancel** discards the draft, as does leaving and reopening the tab before saving. New actions appear at the end. Local visibility does not change the enabled status on the DSS.

## Server settings

Open **Settings** from the Rooms screen to enter the local digitalSTROM Server (DSS) IPv4 address, for example `192.168.1.50`. The field accepts four decimal octets without leading zeros. **Save address** stores the address on the device and attempts registration. On startup, the app also attempts registration if an address is already saved and its token is missing.

Settings displays the app version from `app.json` in the bottom-right corner.

The app sends `GET https://<IP>:8080/json/system/requestApplicationToken` with an encoded `applicationName`, for example `Pixel 8: ds Home Shade`. It uses the Android device model as the prefix when available and falls back to `ds Home Shade` otherwise. It stores `result.applicationToken` only when the HTTPS request succeeds, `ok` is `true`, and the token is a nonempty string. The token is encrypted using an Android Keystore key and associated with the saved IP and certificate fingerprint. A saved token is reused. If registration fails, save again to retry. [digitalSTROM JSON API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=155)

On the first connection for a saved address without a certificate decision, the app reads the DSS certificate over TLS on port `8080` before sending any HTTP request. The **Trust this DSS certificate?** popup shows the server IP, port, and SHA-256 fingerprint. Compare it with the fingerprint from a trusted source, then choose **Accept** or **Decline**. Accept saves the fingerprint for that address and continues registration. Decline blocks requests for that configuration.

Subsequent HTTPS requests require the exact saved certificate within its validity period. A changed or expired certificate triggers an error popup without offering replacement. Previously configured fingerprints are preserved. Changing or clearing the saved IP removes the local certificate decision and application token. To set up the same server again after a verified certificate replacement, clear and save the IP, then re-enter it.

## DSS sign-in

After DSS registration succeeds, the app opens a sign-in popup for a newly issued application token. For a token saved by an older build without an enablement record, the app tries application login first and opens the credential popup if that attempt fails. The user enters their DSS username and password, and the app sends an HTTPS GET to `/json/system/login` on port `8080` with the encoded `user` and `password` parameters. The request uses the approved DSS certificate. [digitalSTROM login API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=154)

The app uses the credential-login session token only for the HTTPS GET to `/json/system/enableToken`, which sends the stored `applicationToken` and the credential-login token as `token`. After enablement returns `ok: true`, the app records that the application token was enabled and opens an application session. [digitalSTROM token API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=155)

To open an application session, the app sends `GET https://<IP>:8080/json/system/loginApplication` with the stored application token in `loginToken`. It accepts a nonempty `result.token` only with HTTP success and `ok: true`. On launch, a previously enabled application token can open a session without entering credentials. Functional DSS requests can obtain a fresh session through `getApplicationSessionToken()`. [digitalSTROM application login API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=156)

The login popup closes after the application session opens, and Settings displays the signed-in status inline. The IP field becomes read-only and the button changes to **Change address**. Tapping **Change address** makes the field editable and restores **Save address**. Failures display the DSS error. If application login fails during setup after enablement, the popup offers a retry without credentials.

The app excludes credentials and tokens from logs and redacts them from server error messages. The enabled application token stays in encrypted storage for future requests. Changing or clearing the DSS address, or restarting the app, clears the in-memory session token.

The [pending token removal script](../scripts/deleteToken.sh) prompts for the token to remove and uses DSS credentials to delete that pending entry.

## HTTP error popups

The app opens an **HTTP error** popup for connection failures, timeouts, certificate failures, non-2xx HTTP statuses, and rejected or invalid API responses. This includes DSS registration started at launch or from Settings. For an HTTP error response, the popup shows the status code and any readable JSON error message. The popup displays certificate guidance if HTTPS verification fails. All app HTTP requests use the same error presentation.

Android Logcat uses the `DshomeDss` tag for native module loading, certificate fingerprint lookup attempts, GET request paths, and skipped registration. When no address is configured, its certificate was declined, or a token is already saved, the log explains why registration makes no network request. Login entries include the parameter names `user` and `password`, the HTTP status, and a redacted JSON summary of the DSS reply. `callScene` entries include `dsuid`, `sceneNumber`, `force`, and `token=[redacted]`. The entries omit server IPs, credential values, token values, and fingerprint values.

Settings shows a warning if the installed app lacks the current DSS logging module. Run `npm run android -- --no-build-cache` to rebuild and reinstall the test app without Expo's native build cache. Open Settings in **ds Home Shade Test** and filter Logcat with `adb logcat -s DshomeDss:I`.

## Project structure

The app follows the Expo Router and TypeScript structure of the sibling Aftertouch project. [src/app](../src/app) contains the screens and navigation layout. [src/rooms](../src/rooms) extracts present rooms from DSS apartment data. [src/settings](../src/settings) validates and saves the DSS settings and coordinates registration. The [local Android module](../modules/dss) handles HTTPS and token encryption. [app.json](../app.json) and [app.config.js](../app.config.js) define the Expo and Android configuration.

The Android project is generated by Expo. Keep durable native configuration in the Expo configuration, config plugins, or build scripts. The DSS Android library reads its Gradle project version from [its package manifest](../modules/dss/package.json).

During Android prebuild, the [LogBox config plugin](../plugins/withLogBoxWebViewDefaults.js) removes Expo LogBox's explicit app-wide WebView debugging call. Android WebView retains its platform defaults. If the LogBox source still contains the call after patching, prebuild fails so the plugin can be reviewed when Expo changes.

The [German privacy policy](../docs/datenschutz.html) covers DSS communication, on-device storage, diagnostics, and website hosting for the Play Store listing.

The [security policy](../SECURITY.md) documents release support and how to report app vulnerabilities privately.

## Android build and release

The project uses Expo SDK 58 and React Native 0.88. It supports Node.js 24.15+ on the Node 24 line or Node 26 and requires a full JDK for Android builds. Android builds compile against API 37 and target API 36 with build tools 37.0.0. The release script checks for NDK 27.1.12297006 and Android SDK licenses.

| Build | Launcher name | Android application ID |
| --- | --- | --- |
| Production | ds Home Shade | `berlin.spengler.dshome.shade.app` |
| Test | ds Home Shade Test | `berlin.spengler.dshome.shade.app.test` |

Both builds use [the smart blinds image](../assets/smart-blinds-icon-512.png) as the Android launcher icon.

The project version in `package.json` and the Expo version in `app.json` must match for releases. The Android version code is `major × 10000 + minor × 100 + patch`. Minor and patch must each be below 100.

| Operation | Command and behavior |
| --- | --- |
| Run unit tests | `npm test` |
| Check TypeScript | `npm run typecheck` |
| Prepare build tools | `./scripts/prepare.sh` reuses Fastlane or installs it in the current user's RubyGems directory, checks that it runs, and then calls `scripts/mirror-android-sdk.sh` to recreate the repo-local Android SDK and prepare the emulator. |
| Generate the native project | `npm run build:native -- production` or `npm run build:native -- test` installs npm dependencies in the repository's `node_modules/`, regenerates `android/`, and copies it to `build/android/`. |
| Start the emulator | `npm run emulator` starts the `dshome_shade_api36` AVD and waits for Android to boot. Set `ANDROID_AVD_HOME` to use a different AVD directory. |
| Install and run the test app | `npm run android` uses the first Android target available through ADB, whether a USB device or an emulator. It starts Gradle with the Node.js environment from the current terminal and avoids reusing an existing Gradle daemon. |
| Build release artifacts | `npm run build:release` builds the production APK and AAB as `build/artifacts/dshome-shade-release.apk` and `build/artifacts/dshome-shade-release.aab`. The current release script uses a local upload keystore and reads its passwords through Secret Service and KeePassXC. |
| Publish a release | `./scripts/release.sh` checks for Fastlane on `PATH` or in the current user's RubyGems bin directory and a service-account JSON key in `PLAY_SERVICE_ACCOUNT_JSON`. The default `--patch` releases the configured version, advancing it by one patch before building if that version already has a local or remote tag or a GitHub release. `--minor` increments the minor version and resets the patch to zero. `--major` increments the major version and resets both minor and patch to zero. Both bumps happen before building. The script builds both artifacts, prompts for release notes, publishes a tagged GitHub release, commits and pushes the next patch version, then uploads the AAB to Google Play as a draft. `PLAY_TRACK` defaults to `internal`. |
| Retry a Google Play upload | `./scripts/upload-play-store.sh [path/to/release.aab]` uploads an existing signed AAB to the configured track as a draft. It defaults to `build/artifacts/dshome-shade-release.aab`. |

The build and run scripts use `ANDROID_SDK_ROOT`, then `ANDROID_HOME`, then `sdk/android-sdk`. [The SDK setup helper](../scripts/mirror-android-sdk.sh) recreates the repo-local SDK directory and prepares the default API 36 emulator.

## Maintaining this specification

Update this file in the same change whenever app behavior, supported scope, Android configuration, or the build or release workflow changes. Describe future functionality as planned until it is implemented.
