# ds Home Shade specification

## Purpose and scope

ds Home Shade is an Android rebuild focused on shade control from the legacy digitalSTROM dS Home Control app (`com.aizo.digitalstrom.control`). The app can register with a local digitalSTROM server and sign in with DSS credentials. Room and shade discovery, passwordless application-token login, and physical shade control are outside the current implementation.

## Demo behavior

The app opens to the **Shades** screen in portrait orientation and identifies itself as a demo. It displays one shade card per room.

| Room | Initial position |
| --- | --- |
| Living room | 50% open |
| Bedroom | Closed |
| Office | 100% open |

Each card shows the room name, current position, and a shade graphic. **Open** sets the position to 100%, **Half open** sets it to 50%, and **Close** sets it to 0%. Each action immediately updates only that room. The selected control reflects the current position. TalkBack can identify each control by action and room, and the position label announces changes.

Positions are held in memory and restored to the table above when the app restarts. Demo controls do not connect to a server or send hardware commands.

## Server settings

Open **Settings** from the Shades screen to enter the local digitalSTROM Server (DSS) IPv4 address, for example `192.168.1.50`. The field accepts four decimal octets without leading zeros. **Save address** stores the address on the device and attempts registration. On startup, the app also attempts registration if an address is already saved and its token is missing.

Settings displays the app version from `app.json` in the bottom-right corner.

The app sends `GET https://<IP>:8080/json/system/requestApplicationToken` with an encoded `applicationName`, for example `Pixel 8: ds Home Shade`. It uses the Android device model as the prefix when available and falls back to `ds Home Shade` otherwise. It stores `result.applicationToken` only when the HTTPS request succeeds, `ok` is `true`, and the token is a nonempty string. The token is encrypted using an Android Keystore key and associated with the saved IP and certificate fingerprint. A saved token is reused. If registration fails, save again to retry. [digitalSTROM JSON API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=155)

On the first connection for a saved address without a certificate decision, the app reads the DSS certificate over TLS on port `8080` before sending any HTTP request. The **Trust this DSS certificate?** popup shows the server IP, port, and SHA-256 fingerprint. Compare it with the fingerprint from a trusted source, then choose **Accept** or **Decline**. Accept saves the fingerprint for that address and continues registration. Decline blocks requests for that configuration.

Subsequent HTTPS requests require the exact saved certificate within its validity period. A changed or expired certificate triggers an error popup without offering replacement. Previously configured fingerprints are preserved. Changing or clearing the saved IP removes the local certificate decision and application token. To set up the same server again after a verified certificate replacement, clear and save the IP, then re-enter it.

## DSS sign-in

After DSS registration succeeds, the app opens a sign-in popup when it has no cached session token. This also applies at launch when the app reuses a saved application token. The user enters their DSS username and password, and the app sends an HTTPS GET to `/json/system/login` on port `8080` with the encoded `user` and `password` parameters. The request uses the approved DSS certificate. [digitalSTROM login API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=154)

The app caches a nonempty `result.token` in memory only after an HTTP success with `ok: true`. It then sends an HTTPS GET to `/json/system/enableToken` with the stored `applicationToken` and the cached session token as `token`. After token enablement returns `ok: true`, the login popup closes and Settings shows the signed-in status inline. The IP field becomes read-only and the button changes to **Change address**. Tapping **Change address** makes the field editable and restores **Save address**. A failure in either step displays the DSS error and keeps the login popup open for retry. [digitalSTROM token API](https://device.report/m/cc7755e8fb38acf81240dd015fa46a5abe14a3b3fa3166d07286e7b300f29300.pdf#page=155)

The app excludes credentials and tokens from logs and redacts them from server error messages. The enabled application token stays in encrypted storage for future requests. Changing or clearing the DSS address, or restarting the app, clears the in-memory session token.

## HTTP error popups

The app opens an **HTTP error** popup for connection failures, timeouts, certificate failures, non-2xx HTTP statuses, and rejected or invalid API responses. This includes DSS registration started at launch or from Settings. For an HTTP error response, the popup shows the status code and any readable JSON error message. The popup displays certificate guidance if HTTPS verification fails. All app HTTP requests use the same error presentation.

Android Logcat uses the `DshomeDss` tag for native module loading, certificate fingerprint lookup attempts, GET request paths, and skipped registration. When no address is configured, its certificate was declined, or a token is already saved, the log explains why registration makes no network request. Login entries include the parameter names `user` and `password`, the HTTP status, and a redacted JSON summary of the DSS reply. The entries omit server IPs, query strings, credential values, token values, and fingerprint values.

Settings shows a warning if the installed app lacks the current DSS logging module. Run `npm run android -- --no-build-cache` to rebuild and reinstall the test app without Expo's native build cache. Open Settings in **ds Home Shade Test** and filter Logcat with `adb logcat -s DshomeDss:I`.

## Project structure

The app follows the Expo Router and TypeScript structure of the sibling Aftertouch project. [src/app](../src/app) contains the screens and navigation layout. [src/shades](../src/shades) contains the room data, supported positions, and reusable shade card. [src/settings](../src/settings) validates and saves the DSS settings and coordinates registration. The [local Android module](../modules/dss) handles HTTPS and token encryption. [app.json](../app.json) and [app.config.js](../app.config.js) define the Expo and Android configuration.

The Android project is generated by Expo. Keep durable native configuration in the Expo configuration, config plugins, or build scripts. The DSS Android library reads its Gradle project version from [its package manifest](../modules/dss/package.json).

## Android build and release

The project uses Expo SDK 58 and React Native 0.88. It supports Node.js 24.15+ on the Node 24 line or Node 26 and requires a full JDK for Android builds. Android builds compile against API 37 and target API 36 with build tools 37.0.0. The release script checks for NDK 27.1.12297006 and Android SDK licenses.

| Build | Launcher name | Android application ID |
| --- | --- | --- |
| Production | ds Home Shade | `berlin.spengler.dshome.shade.app` |
| Test | ds Home Shade Test | `berlin.spengler.dshome.shade.app.test` |

The project version in `package.json` and the Expo version in `app.json` must match for releases. The Android version code is `major × 10000 + minor × 100 + patch`. Minor and patch must each be below 100.

| Operation | Command and behavior |
| --- | --- |
| Run unit tests | `npm test` |
| Check TypeScript | `npm run typecheck` |
| Generate the native project | `npm run build:native -- production` or `npm run build:native -- test` installs npm dependencies in the repository's `node_modules/`, regenerates `android/`, and copies it to `build/android/`. |
| Start the emulator | `npm run emulator` starts the `dshome_shade_api36` AVD and waits for Android to boot. Set `ANDROID_AVD_HOME` to use a different AVD directory. |
| Install and run the test app | `npm run android` uses the first Android target available through ADB, whether a USB device or an emulator. It starts Gradle with the Node.js environment from the current terminal and avoids reusing an existing Gradle daemon. |
| Build release artifacts | `npm run build:release` builds the production APK and AAB as `build/artifacts/dshome-shade-release.apk` and `build/artifacts/dshome-shade-release.aab`. The current release script uses a local upload keystore and reads its passwords through Secret Service and KeePassXC. |
| Publish to GitHub | `./scripts/release.sh` uses a clean Git worktree and GitHub CLI access. It builds both artifacts, prompts for release notes, publishes a tagged GitHub release, then commits and pushes the next patch version. `--minor` bumps the minor version before release. |

The build and run scripts use `ANDROID_SDK_ROOT`, then `ANDROID_HOME`, then `sdk/android-sdk`. [The SDK setup helper](../scripts/mirror-android-sdk.sh) recreates the repo-local SDK directory and prepares the default API 36 emulator.

## Maintaining this specification

Update this file in the same change whenever app behavior, supported scope, Android configuration, or the build or release workflow changes. Describe future functionality as planned until it is implemented.
