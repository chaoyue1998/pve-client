set -euo pipefail

if [[ "$OSTYPE" == darwin* ]]; then
  export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
  if [[ -z "${JAVA_HOME:-}" && -d /opt/homebrew/opt/openjdk@21 ]]; then
    export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
  fi
fi

case "${1:-all}" in
  all|build)
    export EXPO_NO_DOTENV=1
    npx expo prebuild --platform android --no-install
    (cd android && ./gradlew :app:assembleRelease --build-cache --no-daemon --no-parallel --max-workers=2)
    if [[ "${1:-all}" == build ]]; then exit 0; fi
    ;;
  sign) ;;
  *) exit 2 ;;
esac

if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  : "${KEYSTORE:?Missing ANDROID_KEYSTORE_BASE64}" "${STORE_PASS:?Missing ANDROID_KEYSTORE_PASSWORD}" "${KEY_ALIAS:?Missing ANDROID_KEY_ALIAS}"
else
  store="$HOME/.config/pve-client/android/release.p12"
  KEY_ALIAS=pveclient
  STORE_PASS=$(/usr/bin/security find-generic-password -s com.pveclient.mobile.android.release -a "$KEY_ALIAS" -w)
  KEY_PASS="$STORE_PASS"
fi

signer=$(find "$ANDROID_HOME/build-tools" -name apksigner -type f | sort -V | tail -1)
umask 077
stage=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/pve-sign.XXXXXX")
trap 'rm -rf "$stage"' EXIT
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  store="$stage/release.p12"
  printf '%s' "$KEYSTORE" | base64 --decode > "$store"
  unset KEYSTORE
fi
apk="$stage/PVEClient.apk"
STORE_PASS="$STORE_PASS" KEY_PASS="${KEY_PASS:-$STORE_PASS}" "$signer" sign \
  --ks "$store" --ks-key-alias "$KEY_ALIAS" --ks-pass env:STORE_PASS --key-pass env:KEY_PASS \
  --out "$apk" android/app/build/outputs/apk/release/app-release.apk
unset STORE_PASS KEY_PASS
bash tests/e2e/check-apk-signature.sh "$apk" "$signer"
unzip -Z1 "$apk" | grep -Fx 'assets/index.android.bundle'
mkdir -p dist/android
mv "$apk" dist/android/PVEClient.apk
echo "Built dist/android/PVEClient.apk"
