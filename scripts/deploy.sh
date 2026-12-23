#!/usr/bin/env bash
# Build one face and publish it to S3 + CloudFront.
#
#   FACE=a DIST_ID=<cloudfront-id> npm run deploy
set -euo pipefail

BUCKET="${BUCKET:-eclipse-hammantlabs-site}"
DIST_ID="${DIST_ID:-}"
FACE="${FACE:?Say which face to publish: FACE=a, b or c}"
if [ "$FACE" = plain ]; then
  echo "The plain face is the working draft. It is never published." >&2
  exit 1
fi

FACE="$FACE" npm run build

# Vite renames the files in assets/ whenever they change, so browsers may keep them for a year.
aws s3 sync dist/assets/ "s3://$BUCKET/assets/" --delete --exclude "*.map" \
  --cache-control "public,max-age=31536000,immutable" --only-show-errors

# Every other file keeps its name, so browsers must ask again. Pages and calendar files say what they are.
short="public,max-age=300,must-revalidate"
aws s3 sync dist/ "s3://$BUCKET/" --delete --exclude "*" --include "*.html" --exclude "2026/*" \
  --content-type "text/html; charset=utf-8" --cache-control "$short" --only-show-errors
aws s3 sync dist/ "s3://$BUCKET/" --delete --exclude "*" --include "calendar/*.ics" \
  --content-type "text/calendar; charset=utf-8" --cache-control "$short" --only-show-errors
aws s3 sync dist/ "s3://$BUCKET/" --delete --exclude "assets/*" --exclude "*.html" --exclude "calendar/*" \
  --exclude "2026/*" --exclude "*.map" --exclude "site.webmanifest" --cache-control "$short" --only-show-errors

if [ -n "$DIST_ID" ]; then
  aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null
  echo "Invalidated CloudFront $DIST_ID"
fi
echo "Deployed the face \"$FACE\" to https://eclipse.hammantlabs.com/"
echo "A wrong address shows 404.html only if CloudFront is told to answer 403 and 404 with /404.html."
