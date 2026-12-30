set -euo pipefail

ref=${1:-HEAD}
{
  git show "$ref:package-lock.json" | jq -cS 'del(.version, .packages[""].version)'
  git show "$ref:app.json" | jq -cS 'del(.expo.version, .expo.ios.buildNumber, .expo.android)'
  git ls-tree -r "$ref" -- scripts/build-ipa.sh scripts/ios-cache-key.sh modules |
    grep -E '[[:space:]](scripts/|modules/[^/]+/(ios/|expo-module\.config\.json$))'
} | shasum -a 256 | cut -d ' ' -f 1
