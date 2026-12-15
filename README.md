# ds Home Shade

![ds Home Shade, shade controls for digitalSTROM, showing the Rooms screen](assets/presentation/play-store-feature-graphic.png)

An Android project inspired by the shade controls in the legacy digitalSTROM dS Home Control app (`com.aizo.digitalstrom.control`). **Settings** saves the local digitalSTROM Server IP. On first connection, confirm the server certificate before the app requests an application token. After sign-in, the main screen lists rooms marked present by the DSS.

See the [project specification](specs/spec.md) for current behavior, project structure, and build and release workflows.

## Android development

Use Node.js 24.15+ on the Node 24 line or Node 26, a full JDK, and the [Android SDK packages](specs/spec.md#android-build-and-release).

Run `./scripts/prepare.sh` with Ruby and RubyGems available to install Fastlane for your user, then recreate the repo-local Android SDK and prepare the emulator. The script reuses an existing Fastlane installation.

```sh
npm ci
npm test
npm run typecheck
npm run android
```

`npm run android` installs the test app on the first connected Android target and starts Metro. Run `npm run emulator` in another terminal to start the repo-local AVD.

| Command | Output |
| --- | --- |
| `npm run build:native -- test` | Generates `android/` for the `ds Home Shade Test` app with the `.test` application ID suffix. |
| `npm run build:native -- production` | Generates `android/` for `berlin.spengler.dshome.shade.app`. |
| `npm run build:release` | Generates the production project and builds the APK and AAB in `build/artifacts/`. |

Expo regenerates `android/` during native and release builds. The device runner reuses the generated test project while its tracked inputs match. The Android version code is derived from the Expo version.

## Release signing

The [release build script](scripts/build-release.sh) uses a local upload keystore and retrieves its passwords through Secret Service and KeePassXC. The [publish script](scripts/release.sh) creates a tagged GitHub release, pushes the next patch version, then uploads the signed AAB as a draft to the [Google Play listing](https://play.google.com/console/u/1/developers/5158770959662044026/app/4974027562496272067/app-dashboard) for `berlin.spengler.dshome.shade.app`.

Run `./scripts/prepare.sh` to install [Fastlane](https://docs.fastlane.tools/getting-started/android/setup/). Enable the [Google Play Developer API](https://developers.google.com/android-publisher/getting_started) and grant a service account release access to this app's testing track in Play Console. Google Play must already have an initial build uploaded through the console. Keep the service-account JSON key outside the repository and pass its path when releasing.

```sh
PLAY_SERVICE_ACCOUNT_JSON="$HOME/.config/dshome-shade/play-service-account.json" ./scripts/release.sh
```

The default track is `internal`. Set `PLAY_TRACK` to use a different track. The release remains a draft for review in the console. If Play rejects the upload after GitHub succeeds, check the track in Play Console and run `./scripts/upload-play-store.sh` with the same environment to retry the existing AAB. You can also pass the path to a specific AAB.

## Pending DSS application tokens

Run `./scripts/deleteToken.sh <DSS-host>` to remove a specific pending application token from the DSS. The script prompts for the token and DSS credentials. Set `DSS_CA_CERT` to a trusted certificate or CA file if your DSS uses a private certificate.
