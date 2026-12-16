#!/usr/bin/env bash
# Runs a published version of @yorvolabs/heron, installed fresh from the npm registry, against one of the
# local Shopware stores: what a user gets, not a build from this checkout. The store comes from this checkout,
# so check out the version's tag first.
# Usage: checks/shipped.sh 66|67 <version>      e.g. checks/shipped.sh 67 0.1.0
#
# With SHIPPED_TAG=1 (the release workflow sets it), the version must also be the one npm's dist-tag points at
# ("next" for a candidate, "latest" for a final), and the upgrade goes through that tag. Without it, as for an older
# version, the upgrade installs the exact version.
#
# Places real orders in the local store. The store stays up afterwards; remove it with: docker compose down -v --rmi all
set -uo pipefail
store_version=${1:-}
version=${2:-}
[[ $store_version == 66 || $store_version == 67 ]] || { echo "Usage: $0 66|67 <version>"; exit 2; }
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$ ]] || { echo "Usage: $0 66|67 <version>, such as 0.1.0 or 0.1.0-rc.3"; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/.." || exit 2

package=@yorvolabs/heron
store=shopware$store_version
platform=shopware6.${store_version#6}
node=node:22-bookworm-slim
runner=heron-shipped-runner
label=org.yorvolabs.project=heron
registry=https://registry.npmjs.org
wait_seconds=${SHIPPED_WAIT_SECONDS:-300}
# A candidate is published under npm's "next" tag, a final release under "latest".
case $version in *-rc.*) dist_tag=next ;; *) dist_tag=latest ;; esac
tag_check=${SHIPPED_TAG:-0}
if [ "$tag_check" = 1 ]; then target=$dist_tag; else target=$version; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0
ok() { echo "OK   $1"; }
fail() { echo "FAIL $1"; failed=1; }

# The registry answers for a new version, its attestations and its dist-tag at different times:
# wait for all of them before judging the package.
registry_ready() {
  local doc
  doc=$(curl -sf "$registry/${package/\//%2f}") || return 1
  [ "$(jq -r --arg v "$version" '.versions[$v].version // empty' <<< "$doc")" = "$version" ] || return 1
  if [ "$tag_check" = 1 ]; then
    [ "$(jq -r --arg t "$dist_tag" '."dist-tags"[$t] // empty' <<< "$doc")" = "$version" ] || return 1
  fi
  curl -sf "$registry/-/npm/v1/attestations/${package/\//%2f}@$version" | jq -e '.attestations | length > 0' > /dev/null
}
until registry_ready; do
  [ "$SECONDS" -lt "$wait_seconds" ] || {
    echo "FAIL $package@$version isn't fully on the registry after $wait_seconds s: the version, its attestations$([ "$tag_check" = 1 ] && echo ", or the $dist_tag tag pointing at it")."
    exit 1
  }
  sleep 10
done
if [ "$tag_check" = 1 ]; then
  ok "$package@$version, its attestations and its $dist_tag tag are on the registry"
else
  ok "$package@$version and its attestations are on the registry (the $dist_tag tag isn't checked)"
fi

# The store starts while the runner is built.
docker compose build "$store" > "$work/build.log" 2>&1 || { tail -20 "$work/build.log"; exit 1; }
docker compose up -d "$store" > /dev/null 2>&1 || exit 1

# npm lists versions in semver order: the one before this version is the previous release.
docker pull -q "$node" > /dev/null || exit 1
versions=$(docker run --rm "$node" npm view "$package" versions --json 2> /dev/null) || { echo "FAIL npm view $package versions"; exit 1; }
previous=$(jq -r --arg v "$version" 'if type == "array" then . else [.] end | (index($v) // 0) as $i | if $i > 0 then .[$i - 1] else empty end' <<< "$versions")
playwright=$(docker run --rm "$node" npm view "$package@$version" dependencies.playwright 2> /dev/null)
echo "npm: $package@$version pins playwright $playwright; previous version: ${previous:-none}"

# The runner: a clean Node image with Heron from the registry, nothing from this checkout.
cat > "$work/Dockerfile" <<EOF
FROM $node
LABEL $label
RUN npm install -g --no-audit --no-fund $package@$version
RUN npx -y playwright@$playwright install chromium --with-deps
RUN mkdir /audit && cd /audit && npm init -y > /dev/null && npm install --no-fund --no-audit $package@$version > /dev/null
EOF
docker build -q -t "$runner" "$work" > "$work/runner.log" 2>&1 || { tail -20 "$work/runner.log"; exit 1; }
run() { # docker options, then --, then the command
  local opts=()
  while [ "$1" != -- ]; do opts+=("$1"); shift; done
  shift
  docker run --rm --label "$label" --network heron_default "${opts[@]}" "$runner" "$@"
}

got=$(run -- heron --version 2>&1)
[ "$got" = "$version" ] && ok "heron --version = $got" || fail "heron --version: $got"

if [ -n "$previous" ]; then
  # A bare Node image: the previous release first, then the upgrade a user would run.
  got=$(docker run --rm --label "$label" "$node" sh -c "npm install -g --no-audit --no-fund $package@$previous > /dev/null 2>&1 && heron --version && npm install -g --no-audit --no-fund $package@$target > /dev/null 2>&1 && heron --version" 2>&1 | tr '\n' ' ')
  [ "$got" = "$previous $version " ] && ok "upgrade $previous -> $version with npm install -g $package@$target" || fail "upgrade from $previous with $package@$target: got '$got'"
else
  echo "SKIP upgrade: no version before $version on the registry"
fi

run -- sh -c 'cd /audit && npm audit signatures' > "$work/audit.log" 2>&1 \
  && ok "npm audit signatures: $(grep -E 'verified (registry signature|attestation)' "$work/audit.log" | tr '\n' ' ')" \
  || { fail "npm audit signatures"; cat "$work/audit.log"; }

docker compose up -d --wait --wait-timeout 900 "$store" > /dev/null 2>&1 || { fail "$store not healthy"; docker compose logs --tail 50 "$store"; exit 1; }
# The store answers before its test data is complete. grep -c reads all the log: with pipefail, grep -q could
# end `docker compose logs` early and fail although the line is there.
for _ in $(seq 120); do
  [ "$(docker compose logs "$store" 2>&1 | grep -c 'Seed complete')" -gt 0 ] && break
  sleep 5
done
[ "$(docker compose logs "$store" 2>&1 | grep -c 'Seed complete')" -gt 0 ] || { fail "$store: test data not complete"; exit 1; }
echo "$store ready after $SECONDS s"

# shellcheck disable=SC2016
orders() { docker compose exec -T "$store" mysql -h127.0.0.1 -uroot -proot shopware -N -e 'select count(*) from `order`' 2> /dev/null; }

check() { # name, config, wanted exit, wanted text, wanted new orders
  local name=$1 cfg=$2 want=$3 text=$4 wantorders=$5 before after code
  printf '%s\n' "$cfg" > "$work/$name.yml"
  before=$(orders)
  run -v "$work/$name.yml:/w/heron.yml:ro" -w /w -- heron run --no-screenshot > "$work/$name.out" 2>&1
  code=$?
  after=$(orders)
  if [ "$code" = "$want" ] && grep -qF -- "$text" "$work/$name.out" && [ $((after - before)) = "$wantorders" ]; then
    ok "$store $name (exit $code, orders +$((after - before)))"
  else
    fail "$store $name: exit $code, orders +$((after - before)); wanted exit $want, orders +$wantorders, \"$text\""
    cat "$work/$name.out"
  fi
}

# init writes a starting file; it must be valid as written.
run -w /tmp -- sh -c "heron init --platform $platform > /dev/null && grep -q 'extends: $platform' heron.yml" && ok "$store init" || fail "$store init"
check no-permission "extends: $platform
baseUrl: http://$store" 0 "Order not placed" 0
check real-order "extends: $platform
baseUrl: http://$store
placeRealOrdersOn:
  - $store" 0 "was placed and confirmed. It exists in the store." 1
grep -qE 'Order [^ ]+ was placed and confirmed' "$work/real-order.out" \
  && ok "$store real-order names the order: $(grep -oE 'Order [^ ]+ was placed' "$work/real-order.out")" \
  || fail "$store real-order: no order number in the output"
check unreachable "extends: $platform
baseUrl: http://nowhere.invalid" 3 "" 0
check bad-key "extends: $platform
baseUrl: http://$store
placeRealOrderOn: [$store]" 2 "placeRealOrdersOn" 0

[ $failed = 0 ] && echo "PASS run what ships $version on $store" || echo "FAIL run what ships $version on $store"
exit $failed
