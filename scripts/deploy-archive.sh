#!/usr/bin/env bash
# Runs after deploy.sh. That script only knows one page, so this one publishes
# /2026/ and stops browsers keeping the small text files for a year.
set -euo pipefail

BUCKET="${BUCKET:-eclipse-hammantlabs-site}"
DIST_ID="${DIST_ID:-}"

put() { # file, key, content type
  aws s3api put-object --bucket "$BUCKET" --key "$2" --body "dist/$1" --content-type "$3" \
    --cache-control "public,max-age=0,must-revalidate" >/dev/null
}

# The bucket is a plain file store without index pages, so the folder address
# "/2026/" needs an object of exactly that name.
put 2026/index.html 2026/ "text/html; charset=utf-8"
put 2026/index.html 2026/index.html "text/html; charset=utf-8"
put site.webmanifest site.webmanifest "application/manifest+json"
put sitemap.xml sitemap.xml "application/xml"

if [ -n "$DIST_ID" ]; then
  aws cloudfront create-invalidation --distribution-id "$DIST_ID" \
    --paths "/2026/*" "/site.webmanifest" "/sitemap.xml" >/dev/null
fi
echo "Archive published at /2026/"
