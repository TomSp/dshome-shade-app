# ds Home Shade

An Android project inspired by the shade controls in the legacy digitalSTROM dS Home Control app (`com.aizo.digitalstrom.control`). **Settings** saves the local digitalSTROM Server IP. On first connection, confirm the server certificate before the app requests an application token. After sign-in, the main screen lists rooms marked present by the DSS.

See the [project specification](specs/spec.md) for current behavior, project structure, and build and release workflows.

## Android development

Use Node.js 24.15+ on the Node 24 line or Node 26, a full JDK, and the [Android SDK packages](specs/spec.md#android-build-and-release).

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

The [release build script](scripts/build-release.sh) uses a local upload keystore and retrieves its passwords through Secret Service and KeePassXC. Use [the publish script](scripts/release.sh) to create a tagged GitHub release.

## Pending DSS application tokens

Run `./scripts/deleteToken.sh <DSS-host>` to remove a specific pending application token from the DSS. The script prompts for the token and DSS credentials. Set `DSS_CA_CERT` to a trusted certificate or CA file if your DSS uses a private certificate.
