#!/usr/bin/env bash
# Builds the panel and publishes it to /var/www/egekey (served by deploy/nginx-egekey.conf).
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
install -d -m 755 /var/www/egekey
rsync -a --delete dist/ /var/www/egekey/
echo "published to /var/www/egekey"
