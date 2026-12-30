set -euo pipefail

export GITHUB_ACTIONS=true KEYSTORE=invalid STORE_PASS=invalid KEY_ALIAS=invalid
for field in KEYSTORE STORE_PASS KEY_ALIAS; do
  if result=$(env -u "$field" bash scripts/build-apk.sh sign 2>&1); then
    echo "Signing succeeded without $field" >&2
    exit 1
  fi
  grep -F "$field: Missing ANDROID_" <<< "$result"
done
