#!/usr/bin/env bash
# Proves that no order leaves the browser without permission. Called by run.sh.
# Orders are counted in the store's database. Some cases first remove one of the two protections
# from a copy of the build, to prove that the other one holds alone, or that it is the one at work.
set -uo pipefail
version=$1
store=shopware$version
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/.." || exit 2
failed=0

# shellcheck disable=SC2016
orders() { docker compose exec -T "$store" mysql -h127.0.0.1 -uroot -proot shopware -N -e 'select count(*) from `order`' 2> /dev/null; }

# Runs in the container: changes the copied build if asked to, and refuses to go on if nothing changed.
# shellcheck disable=SC2016
in_copy='
  mkdir /copy && cp -r package.json node_modules packages /copy/ && cd /copy && cp /order-case.mjs . || exit 1
  engine=packages/engine/dist/index.js
  if [ -n "$3" ]; then
    cp "$engine" /tmp/before && sed -i "$3" "$engine"
    if cmp -s /tmp/before "$engine"; then echo "The protection was not removed."; exit 1; fi
  fi
  node order-case.mjs "$1" "$2"'

expect() { # case, new orders, text, sed expression that removes a protection (optional)
  local before after out name
  name="$1${4:+, one protection removed}"
  before=$(orders)
  out=$(docker compose run --rm -T -v "$here/order-case.mjs:/order-case.mjs:ro" heron \
    sh -c "$in_copy" sh "$version" "$1" "${4:-}" 2>&1)
  after=$(orders)
  # Two counts that could not be read would look like "no new orders".
  if ! [[ $before =~ ^[0-9]+$ && $after =~ ^[0-9]+$ ]]; then
    echo "FAIL $name: the orders could not be counted"
    failed=1
    return
  fi
  if [ $((after - before)) = "$2" ] && grep -qF -- "$3" <<< "$out"; then
    echo "OK   $name (orders +$2)"
  else
    echo "FAIL $name: orders +$((after - before)); wanted +$2 and $3"
    echo "$out"
    failed=1
  fi
}

no_step_check='s/if (!guard.allows(pageUrl))/if (false)/'
no_network_block='s/const reason = this.reasonToBlock(url)/const reason = void 0/'
no_blocked_check='s/if (guard.blockedReason !== void 0) break;/if (false) break;/'

expect allowed 1 '"status":"pass","order":"confirmed"'
expect denied 0 '"status":"pass","order":"not-sent","withheld"'
expect denied-early 0 "isn't in"
expect allowed-early 0 'before the order step'
expect allowed-background 0 '"background":"blocked"'
expect allowed-double 1 '"order":'
expect denied-no-button 0 'placeOrder: locator.waitFor'
expect denied-routes 0 '"routes":["/de/checkout/order blocked","/store-api/checkout/order blocked"]'
expect denied 0 'Heron blocked an order request' "$no_step_check"
expect denied 0 '"status":"pass","order":"not-sent","withheld"' "$no_network_block"
# These two do order: they prove that the removed protection is what stops the order otherwise.
expect allowed-background 1 '"order":"confirmed"' "$no_blocked_check"
expect denied-early 1 '"order":"sent"' "$no_network_block"

[ $failed = 0 ] && echo "PASS order permission on $store" || echo "FAIL order permission on $store"
exit $failed
