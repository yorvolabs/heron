#!/usr/bin/env bash
# Runs Heron against one of the local Shopware stores, whole and deliberately broken.
# Usage: checks/run.sh 66|67 [number of checkouts, default 1]
#
# Builds Heron, starts the store if needed, and places real orders in it. Every breakage is undone.
# The store stays up afterwards; remove it with: docker compose down -v --rmi all
set -uo pipefail
version=${1:-}
[[ $version == 66 || $version == 67 ]] || { echo "Usage: $0 66|67 [checkouts]"; exit 2; }
checkouts=${2:-1}
[[ $checkouts =~ ^[1-9][0-9]*$ ]] || { echo "The number of checkouts must be 1 or more."; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/.." || exit 2

docker compose build heron "shopware$version" || exit 1
# The store needs a while to start, so build Heron meanwhile.
docker compose up -d "shopware$version" || exit 1
docker compose run --rm -T heron npm run build || exit 1
echo "Heron is built after $SECONDS s."
docker compose up -d --wait --wait-timeout 600 "shopware$version" || { docker compose logs --tail 50 "shopware$version"; exit 1; }

# The store answers before its test data is complete.
for _ in $(seq 60); do
  seeded=$(docker compose logs "shopware$version" 2>&1 | grep -c 'Seed complete')
  [ "$seeded" -gt 0 ] && break
  sleep 5
done
[ "$seeded" -gt 0 ] || { echo "The store's test data was not completed."; docker compose logs --tail 50 "shopware$version"; exit 1; }
echo "The store is ready after $SECONDS s."

failed=0
"$here/breakages.sh" "$version" "$checkouts" || failed=1
echo "The breakages are done after $SECONDS s."
"$here/order-permission.sh" "$version" || failed=1
echo "Everything is done after $SECONDS s."
exit $failed
