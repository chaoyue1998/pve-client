set -euo pipefail

expected=f66e7f14c1737cf554a1c8a363ec0a5c464c5ed9c92c2ed9ebd0d369a92ed5f2
signer=$(command -v "${2:-apksigner}")
report=$("$signer" verify --verbose --print-certs "$1")
printf '%s\n' "$report"
actual=$(awk '/certificate SHA-256 digest:/ {print $NF}' <<< "$report")
if [[ "$actual" != "$expected" ]]; then
  echo "Unexpected Android signing certificate. Expected SHA-256 $expected" >&2
  exit 1
fi
"$(dirname "$signer")/aapt" dump badging "$1" | grep -F "package: name='com.pveclient.mobile' "
