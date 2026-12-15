#!/usr/bin/env bash
# Installs the package exactly as npm would ship it, in clean containers, and runs it. No store needed.
# Two ways people install it: globally, and into a project that has its own, other Playwright.
# Usage: checks/package.sh (after `docker compose run --rm heron npm run build`)
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/.." || exit 2

image=node:22-bookworm-slim
other_playwright=1.58.2
pack=$(mktemp -d)
trap 'rm -rf "$pack"' EXIT
failed=0

docker compose run --rm -T -v "$pack:/pack" heron sh -c 'cd packages/cli && npm pack --silent --pack-destination /pack > /dev/null' \
  || { echo "FAIL npm pack"; exit 1; }
tarball=$(cd "$pack" && ls ./*.tgz)
[ "$(echo "$tarball" | wc -l)" = 1 ] || { echo "FAIL expected one tarball, found: $tarball"; exit 1; }
playwright=$(sed -n 's/.*"playwright": "\([^"]*\)".*/\1/p' packages/cli/package.json)

# Runs as root in the container, which `--with-deps` needs. Prints OK or FAIL lines, then exits 1 on a failure.
# shellcheck disable=SC2016
steps='
  set -u
  failed=0
  ok() { echo "OK   $mode: $1"; }
  fail() { echo "FAIL $mode: $1"; cat /tmp/out; failed=1; }
  expect() { # name, exit code, text, command...
    name=$1 code=$2 text=$3; shift 3
    "$@" > /tmp/out 2>&1; got=$?
    if [ "$got" = "$code" ] && grep -qF -- "$text" /tmp/out; then ok "$name (exit $got)"; else fail "$name: exit $got, wanted $code and \"$text\""; fi
  }

  mkdir -p /work && cd /work
  if [ "$mode" = global ]; then
    npm install -g --no-audit --no-fund "/pack/$tarball" > /tmp/install 2>&1 || { cat /tmp/install; exit 1; }
    heron() { command heron "$@"; }
  else
    npm init -y > /dev/null
    npm install --no-audit --no-fund "playwright@$other" > /tmp/install 2>&1 || { cat /tmp/install; exit 1; }
    npm install --no-audit --no-fund "/pack/$tarball" > /tmp/install 2>&1 || { cat /tmp/install; exit 1; }
    heron() { npx --no-install heron "$@"; }
  fi

  expect version 0 "$version" heron --version
  expect init 0 "Created heron.yml" heron init --platform shopware6.6
  printf "extends: shopware6.6\nbaseUrl: http://127.0.0.1:9\nscreenshot: \"no\"\n" > bad.yml
  expect "invalid config" 2 "\"screenshot\" must be true or false" heron run -c bad.yml
  advice="npx -y playwright@$playwright install chromium --with-deps"
  # Without a browser, the run stops before any page is opened, so the template address is never visited.
  expect "no browser" 3 "Install it with: $advice" heron run
  $advice > /tmp/install 2>&1 || { echo "FAIL $mode: $advice"; tail -20 /tmp/install; exit 1; }
  printf "extends: shopware6.6\nbaseUrl: http://127.0.0.1:9\n" > closed.yml
  expect "browser starts" 3 "Nothing was checked" heron run -c closed.yml
  exit $failed'

version=$(sed -n 's/.*"version": "\([^"]*\)".*/\1/p' packages/cli/package.json | head -1)
for mode in global project; do
  docker run --rm --label org.yorvolabs.project=heron -v "$pack:/pack:ro" \
    -e mode="$mode" -e tarball="$tarball" -e version="$version" -e playwright="$playwright" -e other="$other_playwright" \
    "$image" sh -c "$steps" || failed=1
done

[ $failed = 0 ] && echo "PASS package" || echo "FAIL package"
exit $failed
