#!/usr/bin/env bash
# End-to-end verification of PHASE 2 against a RUNNING server, over real HTTP.
#
#   backend:  http://localhost:8000  (migrated + seeded)
#   usage:    bash scripts/e2e_phase2.sh
#
# Walks the exact scenario from the Phase 2 brief section 17, then the
# tenant-isolation and idempotency checks. Exits non-zero on the first failure.

set -euo pipefail

API="${API:-http://localhost:8000}"
STAMP="$(date +%s)$RANDOM"
PASS=0

ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; PASS=$((PASS+1)); }
fail() { printf '  \033[31m✗ %s\033[0m\n    %s\n' "$1" "${2:-}"; exit 1; }
step() { printf '\n\033[1m%s\033[0m\n' "$1"; }

jqv() { python3 -c 'import sys,json;d=json.load(sys.stdin);print(eval(sys.argv[1]))' "d$1"; }
code() { python3 -c 'import sys;print(sys.argv[1])' "$1"; }

login() {  # login <email> <password>
  curl -sf -X POST "$API/api/v1/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$2\"}" | jqv "['access_token']"
}
register() {  # register <email> <password> <name>
  curl -sf -X POST "$API/api/v1/auth/register" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$2\",\"full_name\":\"$3\"}" >/dev/null
}

ADDR='{"shipping_address":{"recipient_name":"مهدی","recipient_phone":"09121234567","province":"تهران","city":"تهران","line1":"خیابان آزادی"}}'

step "0. Platform admin"
ADMIN_TOKEN=$(login "admin@70online.ir" "Admin!2345")
[ -n "$ADMIN_TOKEN" ] && ok "signed in as the platform admin" || fail "admin login"
ADMIN_AUTH="Authorization: Bearer $ADMIN_TOKEN"

step "1. Create Organization A"
ORG_A=$(curl -sf -X POST "$API/api/v1/admin/organizations" -H "$ADMIN_AUTH" \
  -H 'Content-Type: application/json' \
  -d "{\"legal_name\":\"سازمان الف $STAMP\",\"display_name\":\"الف$STAMP\",\"national_id\":\"1${STAMP:0:10}\",\"status\":\"active\",\"credit_limit_minor\":1000000000}")
ORG_A_ID=$(echo "$ORG_A" | jqv "['organization']['id']")
[ -n "$ORG_A_ID" ] && ok "organization A created (id=$ORG_A_ID)" || fail "create org A" "$ORG_A"

AVAIL=$(echo "$ORG_A" | jqv "['organization']['available_credit_minor']")
[ "$AVAIL" = "1000000000" ] && ok "available_credit is derived and equals the limit" || fail "derived credit"

step "2. Organization admin + employee Alice"
HR_EMAIL="hr.$STAMP@example.com"; ALICE_EMAIL="alice.$STAMP@example.com"; PW='E2ePassw0rd!'
register "$HR_EMAIL" "$PW" "مدیر سازمان"
register "$ALICE_EMAIL" "$PW" "آلیس"
ok "two users registered"

# The first organization admin is bootstrapped by the platform admin.
HR_MEMBER=$(curl -sf -X POST "$API/api/v1/organizations/$ORG_A_ID/members" -H "$ADMIN_AUTH" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$HR_EMAIL\",\"role\":\"organization_admin\"}")
ok "organization admin attached"

HR_TOKEN=$(login "$HR_EMAIL" "$PW"); HR_AUTH="Authorization: Bearer $HR_TOKEN"
ALICE_MEMBER=$(curl -sf -X POST "$API/api/v1/organizations/$ORG_A_ID/members" -H "$HR_AUTH" \
  -H 'Content-Type: application/json' -d "{\"email\":\"$ALICE_EMAIL\",\"role\":\"employee\"}")
ALICE_MID=$(echo "$ALICE_MEMBER" | jqv "['member']['id']")
[ -n "$ALICE_MID" ] && ok "Alice added as an employee (membership=$ALICE_MID)" || fail "add Alice"

step "3. Allocate Alice 20,000,000 credit"
KEY="alloc-$STAMP"
ALLOC=$(curl -sf -X POST "$API/api/v1/organizations/$ORG_A_ID/credit-allocations" -H "$HR_AUTH" \
  -H 'Content-Type: application/json' -H "Idempotency-Key: $KEY" \
  -d "{\"membership_id\":$ALICE_MID,\"amount_minor\":20000000}")
ALLOC_AVAIL=$(echo "$ALLOC" | jqv "['allocation']['available_minor']")
[ "$ALLOC_AVAIL" = "20000000" ] && ok "20,000,000 allocated and available" || fail "allocate" "$ALLOC"

step "4. Duplicate allocation request is idempotent"
ALLOC2=$(curl -sf -X POST "$API/api/v1/organizations/$ORG_A_ID/credit-allocations" -H "$HR_AUTH" \
  -H 'Content-Type: application/json' -H "Idempotency-Key: $KEY" \
  -d "{\"membership_id\":$ALICE_MID,\"amount_minor\":20000000}")
CREATED=$(echo "$ALLOC2" | jqv "['created']")
[ "$CREATED" = "False" ] && ok "replay returned the original allocation, nothing new created" || fail "idempotency"
COUNT=$(curl -sf "$API/api/v1/organizations/$ORG_A_ID/credit-allocations" -H "$HR_AUTH" | jqv "['total']")
[ "$COUNT" = "1" ] && ok "exactly 1 allocation exists" || fail "duplicate allocation created"

step "5. Alice logs in and sees her credit"
ALICE_TOKEN=$(login "$ALICE_EMAIL" "$PW"); ALICE_AUTH="Authorization: Bearer $ALICE_TOKEN"
WALLET=$(curl -sf "$API/api/v1/me/credit" -H "$ALICE_AUTH")
W_AVAIL=$(echo "$WALLET" | jqv "['total_available_minor']")
[ "$W_AVAIL" = "20000000" ] && ok "Alice's wallet shows 20,000,000" || fail "wallet" "$WALLET"

step "6. Alice fills a cart worth 30,000,000"
# Reprice a product so the arithmetic matches the brief exactly.
PID=$(curl -sf "$API/api/v1/products/laptop-hp-probook-450" | jqv "['product']['id']")
python3 - "$PID" <<'PY'
import os, sqlite3, sys
url = os.environ["DATABASE_URL"]
path = url[len("sqlite:///"):]
conn = sqlite3.connect(path)
conn.execute("BEGIN IMMEDIATE")
conn.execute("UPDATE products SET base_price_minor = 30000000 WHERE id = ?", (int(sys.argv[1]),))
conn.execute("UPDATE inventory SET quantity_available = 50 WHERE product_id = ?", (int(sys.argv[1]),))
conn.execute("COMMIT")
conn.close()
PY
curl -sf -X POST "$API/api/v1/cart/items" -H "$ALICE_AUTH" -H 'Content-Type: application/json' \
  -d "{\"product_id\":$PID,\"quantity\":1}" >/dev/null
TOTAL=$(curl -sf "$API/api/v1/cart" -H "$ALICE_AUTH" | jqv "['total_minor']")
[ "$TOTAL" = "30000000" ] && ok "cart total is 30,000,000" || fail "cart total is $TOTAL"

step "7. Server-authoritative split quote"
QUOTE=$(curl -sf "$API/api/v1/checkout/quote" -H "$ALICE_AUTH")
Q_CREDIT=$(echo "$QUOTE" | jqv "['credit_to_use_minor']")
Q_CASH=$(echo "$QUOTE" | jqv "['cash_due_minor']")
Q_METHOD=$(echo "$QUOTE" | jqv "['payment_method']")
[ "$Q_CREDIT" = "20000000" ] && ok "quote: 20,000,000 organizational credit" || fail "quote credit=$Q_CREDIT"
[ "$Q_CASH" = "10000000" ] && ok "quote: 10,000,000 cash/card" || fail "quote cash=$Q_CASH"
[ "$Q_METHOD" = "split" ] && ok "quote method is 'split'" || fail "method=$Q_METHOD"

step "8. Checkout"
CKEY="checkout-$STAMP"
ORDER=$(curl -sf -X POST "$API/api/v1/checkout" -H "$ALICE_AUTH" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $CKEY" -d "$ADDR")
NUM=$(echo "$ORDER" | jqv "['order']['order_number']")
O_TOTAL=$(echo "$ORDER" | jqv "['order']['total_minor']")
O_CREDIT=$(echo "$ORDER" | jqv "['order']['credit_minor']")
O_CASH=$(echo "$ORDER" | jqv "['order']['cash_minor']")
[ "$O_TOTAL" = "30000000" ] && ok "order total remains 30,000,000 ($NUM)" || fail "total=$O_TOTAL"
[ "$O_CREDIT" = "20000000" ] && ok "funded 20,000,000 by organizational credit" || fail "credit=$O_CREDIT"
[ "$O_CASH" = "10000000" ] && ok "funded 10,000,000 by card" || fail "cash=$O_CASH"

step "9. Only 20m credit consumed"
WALLET2=$(curl -sf "$API/api/v1/me/credit" -H "$ALICE_AUTH")
CONSUMED=$(echo "$WALLET2" | jqv "['allocations'][0]['consumed_minor']")
RESERVED=$(echo "$WALLET2" | jqv "['allocations'][0]['reserved_minor']")
AVAIL2=$(echo "$WALLET2" | jqv "['total_available_minor']")
[ "$CONSUMED" = "20000000" ] && ok "consumed = 20,000,000" || fail "consumed=$CONSUMED"
[ "$RESERVED" = "0" ] && ok "nothing left reserved" || fail "reserved=$RESERVED"
[ "$AVAIL2" = "0" ] && ok "available = 0" || fail "available=$AVAIL2"

step "10. Credit ledger trail"
TX=$(curl -sf "$API/api/v1/me/credit/transactions" -H "$ALICE_AUTH")
TYPES=$(echo "$TX" | python3 -c "import sys,json;print(','.join(sorted(t['entry_type'] for t in json.load(sys.stdin)['items'])))")
[ "$TYPES" = "allocation,capture,reservation" ] && ok "ledger records allocation -> reservation -> capture" \
  || fail "credit ledger entries: $TYPES"

step "11. Duplicate checkout is idempotent"
REPLAY=$(curl -sf -X POST "$API/api/v1/checkout" -H "$ALICE_AUTH" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $CKEY" -d "$ADDR")
NUM2=$(echo "$REPLAY" | jqv "['order']['order_number']")
[ "$NUM" = "$NUM2" ] && ok "replay returned the same order" || fail "replay produced $NUM2"
CAPTURES=$(curl -sf "$API/api/v1/me/credit/transactions" -H "$ALICE_AUTH" \
  | python3 -c "import sys,json;print(sum(1 for t in json.load(sys.stdin)['items'] if t['entry_type']=='capture'))")
[ "$CAPTURES" = "1" ] && ok "credit captured exactly once" || fail "captures=$CAPTURES"

step "12. Organization reporting"
ORDERS=$(curl -sf "$API/api/v1/organizations/$ORG_A_ID/orders" -H "$HR_AUTH")
O_COUNT=$(echo "$ORDERS" | jqv "['total']")
[ "$O_COUNT" = "1" ] && ok "organization A sees its funded order" || fail "org orders=$O_COUNT"
SUMMARY=$(curl -sf "$API/api/v1/organizations/$ORG_A_ID/summary" -H "$HR_AUTH")
S_CREDIT=$(echo "$SUMMARY" | jqv "['orders']['funded_by_credit_minor']")
[ "$S_CREDIT" = "20000000" ] && ok "summary reports 20,000,000 funded by credit" || fail "summary=$S_CREDIT"

step "13. Tenant isolation"
ORG_B=$(curl -sf -X POST "$API/api/v1/admin/organizations" -H "$ADMIN_AUTH" \
  -H 'Content-Type: application/json' \
  -d "{\"legal_name\":\"سازمان ب $STAMP\",\"display_name\":\"ب$STAMP\",\"national_id\":\"2${STAMP:0:10}\",\"status\":\"active\"}")
ORG_B_ID=$(echo "$ORG_B" | jqv "['organization']['id']")
BOSS_EMAIL="boss.$STAMP@example.com"; register "$BOSS_EMAIL" "$PW" "مدیر ب"
curl -sf -X POST "$API/api/v1/organizations/$ORG_B_ID/members" -H "$ADMIN_AUTH" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$BOSS_EMAIL\",\"role\":\"organization_admin\"}" >/dev/null
BOSS_TOKEN=$(login "$BOSS_EMAIL" "$PW"); BOSS_AUTH="Authorization: Bearer $BOSS_TOKEN"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/v1/organizations/$ORG_A_ID" -H "$BOSS_AUTH")
[ "$STATUS" = "404" ] && ok "org B admin cannot read org A (404, not 403)" || fail "isolation read = $STATUS"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/v1/organizations/$ORG_A_ID/orders" -H "$BOSS_AUTH")
[ "$STATUS" = "404" ] && ok "org B admin cannot read org A orders" || fail "isolation orders = $STATUS"

B_ORDERS=$(curl -sf "$API/api/v1/organizations/$ORG_B_ID/orders" -H "$BOSS_AUTH" | jqv "['total']")
[ "$B_ORDERS" = "0" ] && ok "org B sees zero orders" || fail "org B sees $B_ORDERS orders"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$API/api/v1/organizations/$ORG_A_ID" \
  -H "$BOSS_AUTH" -H 'Content-Type: application/json' -d '{"display_name":"hijack"}')
[ "$STATUS" = "404" ] && ok "org B admin cannot modify org A" || fail "isolation write = $STATUS"

step "14. Privilege escalation is refused"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X POST \
  "$API/api/v1/organizations/$ORG_A_ID/credit-allocations" -H "$ALICE_AUTH" \
  -H 'Content-Type: application/json' -H "Idempotency-Key: esc-$STAMP" \
  -d "{\"membership_id\":$ALICE_MID,\"amount_minor\":99000000}")
[ "$STATUS" = "403" ] && ok "employee cannot allocate credit to herself" || fail "self-allocation = $STATUS"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$API/api/v1/organizations/$ORG_A_ID/members" -H "$ALICE_AUTH")
[ "$STATUS" = "403" ] && ok "employee cannot list the member roster" || fail "roster = $STATUS"

step "15. Retail customer is unaffected (Flow 1 regression)"
RETAIL_TOKEN=$(login "demo@70online.ir" "Demo!2345"); RETAIL_AUTH="Authorization: Bearer $RETAIL_TOKEN"
RQ=$(curl -sf "$API/api/v1/checkout/quote" -H "$RETAIL_AUTH")
R_HAS=$(echo "$RQ" | jqv "['has_organization_credit']")
[ "$R_HAS" = "False" ] && ok "retail customer has no organizational credit" || fail "retail quote"
KETTLE=$(curl -sf "$API/api/v1/products/appliance-kettle-2l" | jqv "['product']['id']")
curl -sf -X POST "$API/api/v1/cart/items" -H "$RETAIL_AUTH" -H 'Content-Type: application/json' \
  -d "{\"product_id\":$KETTLE,\"quantity\":1}" >/dev/null
RORDER=$(curl -sf -X POST "$API/api/v1/checkout" -H "$RETAIL_AUTH" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: retail-$STAMP" -d "$ADDR")
R_CREDIT=$(echo "$RORDER" | jqv "['order']['credit_minor']")
R_STATUS=$(echo "$RORDER" | jqv "['order']['status']")
[ "$R_CREDIT" = "0" ] && [ "$R_STATUS" = "paid" ] && ok "retail checkout still works, 0 credit used" \
  || fail "retail checkout regressed"

step "16. Financial ledger is balanced"
python3 - <<'PY'
import os, sqlite3, sys
path = os.environ["DATABASE_URL"][len("sqlite:///"):]
conn = sqlite3.connect(path); conn.row_factory = sqlite3.Row
row = conn.execute("""
  SELECT COALESCE(SUM(CASE WHEN direction='debit' THEN amount_minor ELSE 0 END),0) d,
         COALESCE(SUM(CASE WHEN direction='credit' THEN amount_minor ELSE 0 END),0) c
  FROM ledger_entries""").fetchone()
if row["d"] != row["c"]:
    print(f"  \033[31m✗ trial balance: debits={row['d']} credits={row['c']}\033[0m"); sys.exit(1)
print(f"  \033[32m✓\033[0m trial balance: debits == credits == {row['d']}")
PY
PASS=$((PASS+1))

printf '\n\033[32m%s assertions passed\033[0m\n' "$PASS"
