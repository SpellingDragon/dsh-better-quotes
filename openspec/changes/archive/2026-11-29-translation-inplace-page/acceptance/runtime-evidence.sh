#!/usr/bin/env bash
set -euo pipefail

profile=${1:?usage: runtime-evidence.sh <desktop-profile>}
change=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$change/../../../.." && pwd)
out="$change/runtime-evidence.tsv"
tmp=$(mktemp "${TMPDIR:-/tmp}/bq-runtime-evidence.XXXXXX")
trap 'rm -f "$tmp"' EXIT

hash_of() {
  local path=$1 hash
  read -r hash _ < <(shasum -a 256 "$path")
  printf '%s' "$hash"
}

for path in \
  src/client/pdf/page-blocks.ts \
  src/client/pdf/pdf-page-items.ts \
  src/client/pdf/PdfPages.tsx \
  src/client/pdf/pdf-runtime.ts \
  src/client/reading/translation.ts \
  src/client/reading/inplace-fit.ts \
  src/client/reading/inplace-background.ts \
  src/client/reading/InPlaceLayer.tsx \
  src/client/reading/inplace-projection.ts \
  src/client/reading/ReadingView.tsx \
  src/client/styles.interaction.ts \
  src/client/locales.interaction.ts; do
  printf 'source\t%s\t%s\n' "$repo/$path" "$(hash_of "$repo/$path")" >> "$tmp"
done
printf 'artifact\t%s\t%s\n' "$repo/lib/client.js" "$(hash_of "$repo/lib/client.js")" >> "$tmp"
printf 'installed\t%s\t%s\n' "$profile/node_modules/dsh-better-quotes/lib/client.js" "$(hash_of "$profile/node_modules/dsh-better-quotes/lib/client.js")" >> "$tmp"
mv "$tmp" "$out"
trap - EXIT
printf 'wrote %s\n' "$out"
