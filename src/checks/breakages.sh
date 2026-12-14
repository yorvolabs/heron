#!/usr/bin/env bash
# Checkouts in a row, then one run for each way a store can be broken. Called by run.sh.
# A check passes when the exit code, the printed text, the cause and the number of new orders fit.
set -uo pipefail
version=$1
checkouts=$2
store=shopware$version
cd "$(dirname "$0")/.." || exit 2

tmp=$(mktemp -d)
failed=0
views=/var/www/html/vendor/shopware/storefront/Resources/views/storefront
invoice="handler_identifier like '%InvoicePayment'"
sed -e "s/^extends: .*/extends: shopware6.${version#6}/" -e "s#^baseUrl: .*#baseUrl: http://$store#" heron.yml > "$tmp/good.yml"
cp "$tmp/good.yml" "$tmp/heron.yml"

problem() { echo "FAIL $1"; failed=1; }
in_store() { docker compose exec -T "$store" bash -c "$1"; }
sql() { docker compose exec -T "$store" mysql -h127.0.0.1 -uroot -proot shopware -N -e "$1" 2> /dev/null; }
console() { in_store "cd /var/www/html && php bin/console $1 > /dev/null 2>&1" || problem "bin/console $1"; }
# shellcheck disable=SC2016
orders() { sql 'select count(*) from `order`'; }
# Two counts that could not be read would look like "no new orders".
is_count() { [[ $1 =~ ^[0-9]+$ ]]; }
heron() {
  docker compose run --rm -T -v "$tmp/heron.yml:/tmp/heron.yml" heron \
    node packages/cli/dist/index.js run -c /tmp/heron.yml --output /tmp/report > "$tmp/out" 2>&1
}

restore() {
  cp "$tmp/good.yml" "$tmp/heron.yml"
  console 'sales-channel:maintenance:disable --all'
  sql "update payment_method set active = 1 where $invoice" || problem 'payment method not restored'
  in_store "for b in \$(find $views -name '*.heron-bak'); do cat \$b > \${b%.heron-bak} && rm \$b; done" \
    || problem 'templates not restored'
  console cache:clear
}
trap 'restore; rm -rf "$tmp"' EXIT

expect() { # name, exit code, text, new orders, cause (if it fails)
  local before after code
  before=$(orders)
  heron
  code=$?
  after=$(orders)
  if ! is_count "$before" || ! is_count "$after"; then
    problem "$1: the orders could not be counted"
    return
  fi
  if [ "$code" = "$2" ] && grep -qF -- "$3" "$tmp/out" && [ $((after - before)) = "$4" ] \
    && { [ -z "${5:-}" ] || grep -qF "[FAILED: $5]" "$tmp/out"; }; then
    echo "OK   $1 (exit $code, orders +$4${5:+, $5})"
  else
    problem "$1: exit $code, orders +$((after - before)); wanted exit $2, orders +$4, \"$3\"${5:+, cause $5}"
    cat "$tmp/out"
  fi
}

replace_template() { # template, new content
  in_store "cp $views/$1 $views/$1.heron-bak && printf '%s' '$2' > $views/$1" || problem "could not change $1"
  console cache:clear
}
with_setting() {
  cp "$tmp/good.yml" "$tmp/heron.yml"
  printf '%s\n' "$1" >> "$tmp/heron.yml"
}

for i in $(seq "$checkouts"); do expect "checkout $i of $checkouts" 0 '1 passed' 1; done

sql "update payment_method set active = 0 where $invoice"
console cache:clear
expect 'payment method off' 1 'Payment method "Invoice" was not found' 0 unclear
restore

replace_template component/buy-widget/buy-widget-form.html.twig ''
expect 'buy button gone' 1 'Step addToCart' 0 unclear
restore

replace_template page/checkout/finish/finish-details.html.twig ''
expect 'confirmation details gone' 1 'is missing: order number, order summary' 1 unclear
restore

# An unknown Twig function makes the page answer 500.
replace_template page/checkout/finish/index.html.twig '{{ broken_by_heron() }}'
expect 'confirmation page answers 500' 1 "The store answered 500 on http://$store/checkout/finish" 1 store
restore

replace_template component/checkout/offcanvas-cart.html.twig '{{ broken_by_heron() }}'
expect 'cart drawer answers 500' 1 "The store answered 500 on http://$store/checkout/offcanvas" 0 store
restore

console 'sales-channel:maintenance:enable --all'
expect 'maintenance mode' 1 'The store answered 503' 0 store
restore

with_setting 'selectors: { place_order: ".wrong" }'
expect 'wrong selector' 1 '"place_order" (set in heron.yml)' 0 unclear
with_setting 'selectors: { place_order: "a[" }'
expect 'invalid selector' 2 'Not a valid selector: "place_order"' 0
with_setting 'productUrl: /heron-no-such-page'
expect 'missing product' 1 'The store answered 404' 0 unclear
sed "s#^baseUrl: .*#baseUrl: http://$store:9#" "$tmp/good.yml" > "$tmp/heron.yml"
expect 'store unreachable' 3 'Nothing was checked' 0 environment

restore
expect 'everything restored' 0 '1 passed' 1

[ $failed = 0 ] && echo "PASS breakages on $store" || echo "FAIL breakages on $store"
exit $failed
