#!/usr/bin/env bash
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.
#
# Proves the maintenance switch (nginx/maintenance.conf) works in the real nginx
# image: while `/etc/nginx/maintenance/on` exists, the site answers 503 with
# the maintenance page, but the health check, Let's Encrypt's challenge and
# Grafana still pass through, and so does an address with an `allow-<ip>`
# file. Removing the file reopens the site without a reload. `.github/workflows/maintenance.yml` sets and clears the file.
#
# No app runs behind nginx here, so a request that is passed through gets
# 502 from nginx, and that is how the test tells "passed" from "held".
#
# Usage: bash scripts/ci/nginx-maintenance-test.sh [image]
#   image - a build of nginx/Dockerfile (default: boudreaux-nginx-config-test,
#           which scripts/ci/nginx-config-test.sh builds)

set -euo pipefail

image="${1:-boudreaux-nginx-config-test}"
host='fakefourrecords.com'
page_marker='being updated'

fail() {
  echo "❌ $1" >&2
  exit 1
}

command -v docker >/dev/null 2>&1 || fail "docker is not installed."
command -v openssl >/dev/null 2>&1 || fail "openssl is not installed."
docker image inspect "$image" >/dev/null 2>&1 || fail "image '$image' not found; run scripts/ci/nginx-config-test.sh first."

work=$(mktemp -d)
container="nginx-maintenance-test-$$"
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

mkdir "$work/maintenance"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=ci \
  -keyout "$work/ssl_key" -out "$work/ssl_cert" >/dev/null 2>&1 \
  || fail "openssl could not generate a throwaway certificate pair."
chmod 644 "$work/ssl_cert" "$work/ssl_key"
# nginx's workers, not root, look for the flag.
chmod 755 "$work/maintenance"

docker run -d --name "$container" \
  --add-host website:127.0.0.1 \
  -v "$work/ssl_cert:/run/secrets/ssl_cert:ro" \
  -v "$work/ssl_key:/run/secrets/ssl_key:ro" \
  -v "$work/maintenance:/etc/nginx/maintenance:ro" \
  "$image" >/dev/null

# `<status> maintenance` when the body is the maintenance page, else `<status> -`.
# A path starting `http:` is asked of the port 80 server, any other of 443.
probe() {
  local method="$1" path="$2" url status
  case "$path" in
    http:*) url="http://$host${path#http:}" ;;
    *) url="https://$host$path" ;;
  esac
  status=$(docker exec "$container" curl -sk -X "$method" -o /tmp/body -w '%{http_code}' \
    --resolve "$host:443:127.0.0.1" --resolve "$host:80:127.0.0.1" "$url")
  if docker exec "$container" grep -q "$page_marker" /tmp/body; then
    echo "$status maintenance"
  else
    echo "$status -"
  fi
}

expect() {
  local method="$1" path="$2" wanted="$3" got
  got=$(probe "$method" "$path")
  [ "$got" = "$wanted" ] || fail "$method $path answered '$got', expected '$wanted'"
  echo "✓ $method $path → $got"
}

for attempt in $(seq 1 20); do
  docker exec "$container" curl -sk -o /dev/null --resolve "$host:443:127.0.0.1" "https://$host/health" && break
  [ "$attempt" -lt 20 ] || fail "nginx did not start: $(docker logs "$container" 2>&1 | tail -5)"
  sleep 0.5
done

echo "Site open:"
expect GET / '502 -'
expect GET /api/health '502 -'

echo "Maintenance on:"
touch "$work/maintenance/on"
expect GET / '503 maintenance'
expect GET /releases/some-release '503 maintenance'
expect POST /api/board/topics '503 maintenance'
expect POST /api/stripe/webhook '503 maintenance'
expect GET /api/auth/get-session '503 maintenance'
expect PUT /api/releases/r1/upload/MP3_320KBPS '503 maintenance'
expect GET /api/releases/r1/download/bundle '503 maintenance'
expect GET /maintenance.html '404 -'
expect GET http:/ '301 -'
expect GET /api/health '502 -'
expect GET /health '200 -'
expect GET /.well-known/acme-challenge/token '404 -'
expect GET /grafana/ '502 -'

echo "Maintenance on, this address let through:"
# Requests here come from inside the container, so nginx sees 127.0.0.1.
touch "$work/maintenance/allow-127.0.0.1"
expect GET / '502 -'
expect POST /api/stripe/webhook '502 -'
rm "$work/maintenance/allow-127.0.0.1"
touch "$work/maintenance/allow-10.0.0.9"
expect GET / '503 maintenance'
rm "$work/maintenance/allow-10.0.0.9"

echo "Maintenance off:"
rm "$work/maintenance/on"
expect GET / '502 -'

echo "✅ the maintenance switch holds the site and lets the checks through"
