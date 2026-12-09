#!/bin/sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
BUILD_DIR="$ROOT_DIR/build"
ANDROID_DIR="$ROOT_DIR/android"
OUTPUT_DIR="$BUILD_DIR/artifacts"
SDK_DIR="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$ROOT_DIR/sdk/android-sdk}}"

if [ "$#" -ne 0 ]; then
  echo "Usage: $0 (builds both APK and AAB)" >&2
  exit 1
fi

  DSHOME_SHADE_RELEASE_KEYSTORE="$HOME/.ssh/dshome-shade-release.keystore"
  DSHOME_SHADE_RELEASE_KEY_ALIAS="dshome-shade"
  DSHOME_SHADE_RELEASE_STORE_PASSWORD=$(secret-tool lookup keypassXC ~/kee/TomsKee.kdbx |  keepassxc-cli show -s ~/kee/TomsKee.kdbx 'DSS Keystore' -a 'DSHOME_SHADE_STORE_PASSWORD' 2>/dev/null)
  DSHOME_SHADE_RELEASE_KEY_PASSWORD=$(secret-tool lookup keypassXC ~/kee/TomsKee.kdbx |  keepassxc-cli show -s ~/kee/TomsKee.kdbx 'DSS Keystore' -a 'DSHOME_SHADE_STORE_PASSWORD' 2>/dev/null)

configure_java() {
  if [ -z "${JAVA_HOME:-}" ]; then
    JAVAC=$(command -v javac || true)
    if [ -n "$JAVAC" ]; then
      JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$JAVAC")")")
    else
      for JDK_DIR in "${GRADLE_USER_HOME:-$HOME/.gradle}"/jdks/* /usr/lib/jvm/*; do
        if [ -x "$JDK_DIR/bin/java" ] && [ -x "$JDK_DIR/bin/javac" ]; then
          JAVA_HOME="$JDK_DIR"
          break
        fi
      done
    fi
  fi

  if [ ! -x "${JAVA_HOME:-}/bin/java" ] || [ ! -x "${JAVA_HOME:-}/bin/javac" ]; then
    echo "A full JDK is required to build the Android app." >&2
    echo "Set JAVA_HOME to a JDK installation containing bin/java and bin/javac." >&2
    exit 1
  fi

  export JAVA_HOME
  PATH="$JAVA_HOME/bin:$PATH"
  export PATH
  printf 'Using JDK: %s\n' "$JAVA_HOME"
}

configure_java

(
  unset DSHOME_SHADE_RELEASE_STORE_PASSWORD DSHOME_SHADE_RELEASE_KEY_PASSWORD
  "$ROOT_DIR/scripts/build.sh" production
)

if [ -n "${DSHOME_SHADE_RELEASE_KEYSTORE:-}" ]; then
  export DSHOME_SHADE_RELEASE_KEYSTORE
  # Apply signing after Expo regenerates the native project. Gradle reads the secrets from its environment.
  cat >> "$ANDROID_DIR/app/build.gradle" <<'GRADLE'

android {
    signingConfigs {
        release {
            storeFile = file(System.getenv('DSHOME_SHADE_RELEASE_KEYSTORE'))
            storePassword = System.getenv('DSHOME_SHADE_RELEASE_STORE_PASSWORD')
            keyAlias = System.getenv('DSHOME_SHADE_RELEASE_KEY_ALIAS')
            keyPassword = System.getenv('DSHOME_SHADE_RELEASE_KEY_PASSWORD')
        }
    }
    buildTypes.release.signingConfig = signingConfigs.release
}
GRADLE
fi

preflight() {
  if [ ! -d "$SDK_DIR" ]; then
    echo "Android SDK mirror not found: $SDK_DIR" >&2
    echo "Prepare it with: ./scripts/mirror-android-sdk.sh /path/to/Android/Sdk" >&2
    exit 1
  fi

  if [ ! -d "$SDK_DIR/licenses" ]; then
    echo "Android SDK licenses directory missing: $SDK_DIR/licenses" >&2
    echo "Mirror a licensed SDK into sdk/android-sdk before building." >&2
    exit 1
  fi

  if [ ! -f "$SDK_DIR/licenses/android-sdk-license" ] && [ ! -f "$SDK_DIR/licenses/android-sdk-preview-license" ]; then
    echo "Android SDK license files are missing under $SDK_DIR/licenses." >&2
    echo "Accept licenses in Android Studio or sdkmanager, then mirror the SDK again." >&2
    exit 1
  fi

  if [ ! -d "$SDK_DIR/ndk/27.1.12297006" ]; then
    echo "Android NDK 27.1.12297006 is not installed under $SDK_DIR/ndk." >&2
    echo "Install it in the source SDK before mirroring: ndk;27.1.12297006" >&2
    exit 1
  fi
}

preflight

export ANDROID_HOME="$SDK_DIR"
export ANDROID_SDK_ROOT="$SDK_DIR"
export DSHOME_SHADE_RELEASE_KEYSTORE
export DSHOME_SHADE_RELEASE_KEY_ALIAS
export DSHOME_SHADE_RELEASE_STORE_PASSWORD
export DSHOME_SHADE_RELEASE_KEY_PASSWORD

cd "$ANDROID_DIR"
./gradlew assembleRelease bundleRelease

APK="app/build/outputs/apk/release/app-release.apk"
AAB="app/build/outputs/bundle/release/app-release.aab"
for ARTIFACT in "$APK" "$AAB"; do
  if [ ! -f "$ARTIFACT" ]; then
    echo "Expected release artifact not found: $ARTIFACT" >&2
    exit 1
  fi
done

mkdir -p "$OUTPUT_DIR"
cp "$APK" "$OUTPUT_DIR/dshome-shade-release.apk"
cp "$AAB" "$OUTPUT_DIR/dshome-shade-release.aab"
printf '%s\n' "$OUTPUT_DIR/dshome-shade-release.apk" "$OUTPUT_DIR/dshome-shade-release.aab"
