#!/usr/bin/env bash
# End-to-end verification of Flow 1 against a RUNNING server, over real HTTP.
#
#   backend:  http://localhost:8000
#   usage:    bash scripts/e2e_flow1.sh
#
# Exits non-zero on the first failed assertion.

set -euo pipefail

API="${API:-http://localhost:8000}"
EMAIL="e2e-$(date +%s)-$RANDOM@example.com"
PASSWORD='E2ePassw0rd!'
PASS=0

ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; PASS=$((PASS+1)); }
fail() { printf '  \033[31m✗ %s\033[0m\n    %s\n' "$1" "${2:-}"; exit 1; }
step() { printf '\n\033[1m%s\033[0m\n' "$1"; }

jqv() { python3 -c 'import sys,json;d=json.load(sys.stdin);print(eval(sys.argv[1]))' "d$1"; }

step "1. Health"
curl -sf "$API/api/v1/health" | grep -q '"status": *"ok"' && ok "health is ok" || fail "health"

step "2. Register"
REG=$(curl -sf -X POST "$API/api/v1/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"full_name\":\"کاربر E2E\"}")
echo "$REG" | grep -q access_token && ok "registered $EMAIL" || fail "register" "$REG"

step "3. Login"
TOKEN=$(curl -sf -X POST "$API/api/v1/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | jqv "['access_token']")
[ -n "$TOKEN" ] && ok "received a bearer token" || fail "login"
AUTH="Authorization: Bearer $TOKEN"

curl -s -o /dev/null -w '%{http_code}' -X POST "$API/api/v1/auth/login" \
  -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"wrong\"}" \
  | grep -q 401 && ok "wrong password is rejected with 401" || fail "bad login not rejected"

step "4. Browse"
TOTAL=$(curl -sf "$API/api/v1/products" | jqv "['total']")
[ "$TOTAL" -ge 1 ] && ok "$TOTAL products listed" || fail "listing"
CATS=$(curl -sf "$API/api/v1/categories" | jqv "['items'].__len__()")
[ "$CATS" -ge 1 ] && ok "$CATS categories listed" || fail "categories"
FOUND=$(curl -sf "$API/api/v1/products?q=%D9%84%D9%BE%E2%80%8C%D8%AA%D8%A7%D9%BE" | jqv "['total']")
[ "$FOUND" -ge 1 ] && ok "Persian search returned $FOUND hits" || fail "search"

step "5. Product detail"
SLUG=appliance-kettle-2l
PID=$(curl -sf "$API/api/v1/products/$SLUG" | jqv "['product']['id']")
PRICE=$(curl -sf "$API/api/v1/products/$SLUG" | jqv "['product']['price']")
[ -n "$PID" ] && ok "product $SLUG (id=$PID, price=$PRICE IRR)" || fail "detail"

step "6. Cart"
CART=$(curl -sf -X POST "$API/api/v1/cart/items" -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"product_id\":$PID,\"quantity\":2}")
COUNT=$(echo "$CART" | jqv "['item_count']")
SUBTOTAL=$(echo "$CART" | jqv "['subtotal_minor']")
[ "$COUNT" = "2" ] && ok "2 units in the cart, subtotal $SUBTOTAL" || fail "add to cart" "$CART"

EXPECTED=$((PRICE * 2))
[ "$SUBTOTAL" = "$EXPECTED" ] && ok "subtotal is exact ($PRICE x 2 = $EXPECTED)" || fail "subtotal drift"

curl -s -o /dev/null -w '%{http_code}' "$API/api/v1/cart" | grep -q 401 \
  && ok "cart rejects anonymous access" || fail "cart auth"

step "7. Checkout"
KEY="e2e-$(date +%s)-$RANDOM"
ADDR='{"shipping_address":{"recipient_name":"مهدی","recipient_phone":"09121234567","province":"تهران","city":"تهران","line1":"خیابان آزادی","postal_code":"1111111111"}}'
ORDER=$(curl -sf -X POST "$API/api/v1/checkout" -H "$AUTH" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $KEY" -d "$ADDR")
NUM=$(echo "$ORDER" | jqv "['order']['order_number']")
STATUS=$(echo "$ORDER" | jqv "['order']['status']")
[ "$STATUS" = "paid" ] && ok "order $NUM placed and paid" || fail "checkout" "$ORDER"

step "8. Idempotency"
REPLAY=$(curl -sf -X POST "$API/api/v1/checkout" -H "$AUTH" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $KEY" -d "$ADDR")
NUM2=$(echo "$REPLAY" | jqv "['order']['order_number']")
[ "$NUM" = "$NUM2" ] && ok "replaying the key returned the same order ($NUM)" || fail "idempotency"

ORDERS=$(curl -sf "$API/api/v1/orders" -H "$AUTH" | jqv "['total']")
[ "$ORDERS" = "1" ] && ok "exactly 1 order exists after the replay" || fail "duplicate order created"

step "9. My orders"
DETAIL=$(curl -sf "$API/api/v1/orders/$NUM" -H "$AUTH")
QTY=$(echo "$DETAIL" | jqv "['order']['items'][0]['quantity']")
PAY=$(echo "$DETAIL" | jqv "['order']['payment']['status']")
[ "$QTY" = "2" ] && ok "order detail shows 2 units" || fail "order detail"
[ "$PAY" = "captured" ] && ok "payment captured via the mock provider" || fail "payment status"

step "10. Cart emptied"
AFTER=$(curl -sf "$API/api/v1/cart" -H "$AUTH" | jqv "['item_count']")
[ "$AFTER" = "0" ] && ok "cart is empty after checkout" || fail "cart not cleared"

printf '\n\033[32m%s assertions passed\033[0m\n' "$PASS"
