#!/usr/bin/env bash
# Switch Razorpay payments on (test or live keys). Run ON THE VPS, after deploy.sh:
#     sudo bash /opt/wag/app/infra/vps/payments-live.sh
# It asks for the keys (typing is hidden and nothing is printed), keeps a copy of the old settings, restarts the API
# and checks it came up. If it does not, the old settings are put back.
set -euo pipefail

ENV=/opt/wag/app/apps/api/.env
[ -f "$ENV" ] || { echo "Cannot find $ENV. Run deploy.sh first."; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }

echo "Razorpay dashboard: Account & Settings, then API Keys."
read -rp  "Key ID (starts with rzp_live_ or rzp_test_): " KEY_ID
read -rsp "Key Secret (hidden): " KEY_SECRET; echo
echo
echo "Razorpay dashboard: Account & Settings, then Webhooks, then Add New Webhook:"
URL=$(grep -E '^API_URL=' "$ENV" | cut -d= -f2- || true)
echo "  URL:    ${URL:-https://api.wagandtails.in}/api/v1/webhooks/razorpay"
echo "  Events: payment.captured, order.paid, refund.processed, refund.failed"
echo "  Secret: make up a long one, type it there and here."
read -rsp "Webhook secret (hidden): " HOOK; echo

case "$KEY_ID" in rzp_live_*|rzp_test_*) ;; *) echo "That is not a Razorpay Key ID. Nothing changed."; exit 1 ;; esac
[ ${#KEY_SECRET} -ge 10 ] || { echo "The Key Secret looks too short. Nothing changed."; exit 1; }
[ ${#HOOK} -ge 10 ] || { echo "Use a webhook secret of at least 10 characters. Nothing changed."; exit 1; }

BACKUP="$ENV.before-payments.$(date +%Y%m%d-%H%M%S)"
cp -p "$ENV" "$BACKUP"

# The values go through the environment, so they never appear in the process list or in the shell history.
export KEY_ID KEY_SECRET HOOK
TMP=$(mktemp)
grep -vE '^(PAYMENT_PROVIDER|PAYMENT_ALLOW_MOCK|RAZORPAY_KEY_ID|RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET)=' "$ENV" > "$TMP" || true
{
  printf '\n# Payments (set by payments-live.sh)\nPAYMENT_PROVIDER=razorpay\n'
  printf 'RAZORPAY_KEY_ID=%s\n' "$KEY_ID"
  printf 'RAZORPAY_KEY_SECRET=%s\n' "$KEY_SECRET"
  printf 'RAZORPAY_WEBHOOK_SECRET=%s\n' "$HOOK"
} >> "$TMP"
cat "$TMP" > "$ENV"; rm -f "$TMP"     # keeps the file's owner and permissions

systemctl restart wag-api
sleep 8
if curl -fs http://127.0.0.1:3001/api/v1/health | grep -q '"ok"'; then
  case "$KEY_ID" in rzp_live_*) echo "OK: LIVE payments are on. Every payment now moves real money." ;; *) echo "OK: TEST payments are on. No real money moves." ;; esac
  echo "Old settings kept in $BACKUP"
else
  cp -p "$BACKUP" "$ENV"
  systemctl restart wag-api
  echo "The API did not start with those values, so the old settings are back. Look at: journalctl -u wag-api -n 60 --no-pager"
  exit 1
fi
