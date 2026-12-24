#!/usr/bin/env bash
# Build one face and publish it to S3 + CloudFront.
#
#   FACE=a npm run deploy -- --dryrun              print what would happen, change nothing
#   FACE=a DIST_ID=<cloudfront-id> npm run deploy
#
# New files go up first and pages last, so no page is ever live before what it needs. Nothing is
# synced with --delete. Old files in assets/ stay, for visitors who still hold yesterday's page.
# Only pages and calendar files that an earlier release of this site listed in site-files.json,
# and that this build no longer has, are taken away, one by one, at the very end.
set -euo pipefail
cd "$(dirname "$0")/.."

export BUCKET="${BUCKET:-eclipse-hammantlabs-site}"
export DIST_ID="${DIST_ID:-}"
export DRYRUN=""
case "${1:-}" in
  --dryrun) DRYRUN="--dryrun" ;;
  "") ;;
  *) echo "Only --dryrun is understood, not $1" >&2; exit 2 ;;
esac
FACE="${FACE:?Say which face to publish: FACE=a, b or c}"
if [ "$FACE" = plain ]; then
  echo "The plain face is the working draft. It is never published." >&2
  exit 1
fi
if [ -n "${SITE_BASE:-}${BASE_PATH:-}" ]; then
  echo "SITE_BASE and BASE_PATH are for previews. Unset them to publish." >&2
  exit 1
fi

node --experimental-strip-types --no-warnings scripts/fresh.mjs
FACE="$FACE" npm run build

work="$(mktemp -d)"
trap 'rm -f "$work/before.json" "$work/now.json" "$work/error" "$work/gone"; rmdir "$work"' EXIT
node scripts/retired.mjs list dist > "$work/now.json"
# What the last release listed. "Not there" is the first release. Any other answer stops here.
if aws s3api head-object --bucket "$BUCKET" --key site-files.json >/dev/null 2>"$work/error"; then
  aws s3 cp "s3://$BUCKET/site-files.json" "$work/before.json" --only-show-errors
elif grep -q "(404)" "$work/error"; then
  echo "[]" > "$work/before.json"
else
  cat "$work/error" >&2
  exit 1
fi
# Worked out before anything goes up, so a broken list stops the release and not half of it.
node scripts/retired.mjs gone "$work/before.json" "$work/now.json" > "$work/gone"

short="public,max-age=300,must-revalidate"
up() { aws s3 cp "$@" $DRYRUN --no-progress; }

echo "== 1. New files. Their names change with their contents, so browsers may keep them for a year."
up dist/assets/ "s3://$BUCKET/assets/" --recursive --exclude "*.map" --cache-control "public,max-age=31536000,immutable"

echo "== 2. Lettering, pictures and styles, which keep their names."
up dist/ "s3://$BUCKET/" --recursive --exclude "assets/*" --exclude "*.html" --exclude "calendar/*" --exclude "*.map" \
  --exclude "site.webmanifest" --exclude "sitemap.xml" --exclude ".DS_Store" --exclude "*/.DS_Store" --cache-control "$short"

echo "== 3. Calendar files."
up dist/calendar/ "s3://$BUCKET/calendar/" --recursive --exclude "*" --include "*.ics" \
  --content-type "text/calendar; charset=utf-8" --cache-control "$short"

echo "== 4. Pages: the places, the pages about the site, 2026, and the front page last."
up dist/ "s3://$BUCKET/" --recursive --exclude "*" --include "*.html" --exclude "index.html" --exclude "2026/*" \
  --content-type "text/html; charset=utf-8" --cache-control "$short"
bash scripts/deploy-archive.sh
up dist/index.html "s3://$BUCKET/index.html" --content-type "text/html; charset=utf-8" --cache-control "$short"

echo "== 5. Pages and calendar files an earlier release made and this one no longer has."
if [ -s "$work/gone" ]; then
  while IFS= read -r key; do aws s3 rm "s3://$BUCKET/$key" $DRYRUN; done < "$work/gone"
else
  echo "none"
fi
# The list goes up only once the old files are gone. If a delete fails, the next release tries again.
up "$work/now.json" "s3://$BUCKET/site-files.json" --content-type "application/json" --cache-control "$short"

if [ -n "$DRYRUN" ]; then
  echo "Dry run: nothing was uploaded, deleted or invalidated."
  exit 0
fi
if [ -n "$DIST_ID" ]; then
  aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null
  echo "Invalidated CloudFront $DIST_ID"
fi
echo "Deployed the face \"$FACE\" to https://eclipse.hammantlabs.com/"
echo "A wrong address shows 404.html only if CloudFront is told to answer 403 and 404 with /404.html."
