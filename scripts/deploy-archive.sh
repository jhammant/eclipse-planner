#!/usr/bin/env bash
# A step of deploy.sh, which sets BUCKET and DRYRUN. It publishes /2026/ and the two small files
# whose type S3 can't guess. It never deletes anything.
set -euo pipefail
: "${BUCKET:?Run scripts/deploy.sh, which calls this}"
: "${DRYRUN?Run scripts/deploy.sh, which calls this}"

put() { # file, key, content type
  if [ -n "$DRYRUN" ]; then
    echo "(dryrun) put-object: dist/$1 to s3://$BUCKET/$2 ($3)"
    [ -s "dist/$1" ]
    return
  fi
  aws s3api put-object --bucket "$BUCKET" --key "$2" --body "dist/$1" --content-type "$3" \
    --cache-control "public,max-age=0,must-revalidate" >/dev/null
}

# The bucket is a plain file store without index pages, so the folder address
# "/2026/" needs an object of exactly that name. "aws s3 cp" can't write one.
put 2026/index.html 2026/ "text/html; charset=utf-8"
put 2026/index.html 2026/index.html "text/html; charset=utf-8"
put site.webmanifest site.webmanifest "application/manifest+json"
put sitemap.xml sitemap.xml "application/xml"
