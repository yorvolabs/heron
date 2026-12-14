#!/usr/bin/env bash
# Heron seed script — runs inside the Shopware container after all services start.
# Dockware calls /var/www/boot_end.sh at the very end of its startup sequence.
# See: https://docs.dockware.io/dockware-web/custom-scripts
# Dockware runs this with `sh`, so keep it POSIX (no pipefail).
set -eu

SHOP_ROOT="/var/www/html"
ADMIN_USER="admin"
ADMIN_PASS="shopware"
API="http://localhost/api"

# ─── Helpers ──────────────────────────────────────────────────────────────────

log() { echo "[heron-seed] $*"; }

api_token() {
  curl -sf -X POST "$API/oauth/token" \
    -H "Content-Type: application/json" \
    -d "{\"grant_type\":\"password\",\"client_id\":\"administration\",\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASS\",\"scopes\":\"write\"}" \
    | jq -r '.access_token'
}

api_get() {
  local path="$1"
  # -g: stop curl treating the [] in filter params as a glob.
  curl -gsf -X GET "$API/$path" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Accept: application/json"
}

api_post() {
  local path="$1" body="$2"
  curl -sf -X POST "$API/$path" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "$body"
}

# ─── Wait for Shopware to be fully booted ─────────────────────────────────────

log "Waiting for Shopware storefront to respond..."
for i in $(seq 1 60); do
  # Shopware 6.7 rejects requests for a domain it doesn't know, such as localhost.
  if curl -sf -H "Host: $SHOP_DOMAIN" http://localhost/ > /dev/null 2>&1; then
    log "Shopware is up."
    break
  fi
  sleep 3
done

# ─── Obtain Admin API token ───────────────────────────────────────────────────

log "Obtaining Admin API token..."
TOKEN=$(api_token)
if [ -z "$TOKEN" ] || [ "$TOKEN" = "null" ]; then
  log "ERROR: Could not obtain admin token. Seed aborted."
  exit 1
fi
log "Token obtained."

# ─── Fetch IDs needed for customer creation ───────────────────────────────────

SALUTATION_ID=$(api_get "salutation?filter[salutationKey]=mr" | jq -r '.data[0].id')
COUNTRY_ID=$(api_get "country?filter[iso]=DE" | jq -r '.data[0].id')
SALES_CHANNEL_ID=$(api_get "sales-channel?filter[type.iconName]=regular-storefront" | jq -r '.data[0].id')
CUSTOMER_GROUP_ID=$(api_get "customer-group" | jq -r '.data[0].id')
PAYMENT_METHOD_ID=$(api_get "payment-method?filter[active]=true" | jq -r '.data[0].id')

if [ "$SALES_CHANNEL_ID" = "null" ] || [ -z "$SALES_CHANNEL_ID" ]; then
  log "WARNING: Could not determine sales channel ID. Skipping customer creation."
else
  # ─── Create Heron test customer (needed for Phase 2 login/registered checkout) ──
  EXISTING=$(api_get "customer?filter[email]=heron@example.com" | jq -r '.total')
  if [ "$EXISTING" = "0" ] || [ -z "$EXISTING" ]; then
    log "Creating test customer heron@example.com..."
    api_post "customer" "{
      \"customerNumber\": \"HERON-1\",
      \"salutationId\": \"$SALUTATION_ID\",
      \"firstName\": \"Heron\",
      \"lastName\": \"Test\",
      \"email\": \"heron@example.com\",
      \"password\": \"HeronTest1!\",
      \"groupId\": \"$CUSTOMER_GROUP_ID\",
      \"salesChannelId\": \"$SALES_CHANNEL_ID\",
      \"defaultPaymentMethodId\": \"$PAYMENT_METHOD_ID\",
      \"defaultBillingAddress\": {
        \"salutationId\": \"$SALUTATION_ID\",
        \"firstName\": \"Heron\",
        \"lastName\": \"Test\",
        \"street\": \"Teststrasse 1\",
        \"zipcode\": \"10115\",
        \"city\": \"Berlin\",
        \"countryId\": \"$COUNTRY_ID\"
      },
      \"defaultShippingAddress\": {
        \"salutationId\": \"$SALUTATION_ID\",
        \"firstName\": \"Heron\",
        \"lastName\": \"Test\",
        \"street\": \"Teststrasse 1\",
        \"zipcode\": \"10115\",
        \"city\": \"Berlin\",
        \"countryId\": \"$COUNTRY_ID\"
      }
    }" > /dev/null && log "Test customer created." || log "WARNING: Customer creation failed (may already exist)."
  else
    log "Test customer already exists, skipping."
  fi
fi

# ─── Verify Invoice payment is enabled (Phase 1 requirement) ─────────────────

INVOICE_COUNT=$(api_get "payment-method?filter[handlerIdentifier][like]=%InvoicePayment%&filter[active]=true" \
  | jq -r '.total // 0')

if [ "$INVOICE_COUNT" = "0" ]; then
  log "WARNING: Invoice payment method does not appear to be active."
  log "         Activate it in Shopware Admin → Settings → Payment Methods."
else
  log "Invoice payment method is active."
fi

log "Seed complete."
