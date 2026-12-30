#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DEVELOPER_DIR:-}" ]] && ! xcrun --find xcodebuild >/dev/null 2>&1; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi

export EXPO_PRECOMPILED_FLAVOR=release NODE_ENV=production COCOAPODS_DISABLE_STATS=1
npx expo prebuild --platform ios --no-install
(cd ios && pod install)

derived="${RUNNER_TEMP:-$PWD/ios/build}/build"
xcodebuild -workspace ios/PVEClient.xcworkspace -scheme PVEClient -configuration Release \
  -sdk iphoneos -destination "generic/platform=iOS" -derivedDataPath "$derived" \
  COMPILATION_CACHE_ENABLE_CACHING=YES \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build

app="$derived/Build/Products/Release-iphoneos/PVEClient.app"
test -s "$app/PVEClient"
test -s "$app/main.jsbundle"
test -d "$app/GhosttyTerminal.bundle"

mkdir -p dist/ios
stage=$(mktemp -d dist/ios/.ipa.XXXXXX)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/Payload"
bundle=Payload/PVEClient.app
ditto "$app" "$stage/$bundle"
ipa="$stage/PVEClient-unsigned.ipa"
ditto -c -k --norsrc --keepParent "$stage/Payload" "$ipa"
unzip -tq "$ipa"
unzip -Z1 "$ipa" > "$stage/files"
grep -Fx "$bundle/PVEClient" "$stage/files"
grep -Fx "$bundle/main.jsbundle" "$stage/files"
grep -q '^Payload/PVEClient\.app/GhosttyTerminal\.bundle/' "$stage/files"

output=dist/ios/PVEClient-unsigned.ipa
if [[ -f "$output" ]]; then
  ln "$output" "${output%.ipa}-$(date +%Y%m%d-%H%M%S).ipa"
fi
mv "$ipa" "$output"
echo "Built $output"
