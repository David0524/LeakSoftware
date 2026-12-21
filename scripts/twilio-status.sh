#!/usr/bin/env bash
# Read-only status of each shop's Twilio texting registration, straight from Twilio.
#
#   scripts/twilio-status.sh            every subaccount
#   scripts/twilio-status.sh AC123...   one subaccount
#
# Only GET requests. A subaccount's auth token is read into a variable for its own requests and
# never printed or written anywhere. Cloud sessions: the proxy authenticates api.twilio.com as the
# main account. Elsewhere: set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.
set -euo pipefail

API=https://api.twilio.com/2010-04-01
main_auth=()
if [[ -n "${TWILIO_ACCOUNT_SID:-}" && -n "${TWILIO_AUTH_TOKEN:-}" ]]; then
  main_auth=(-u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN")
fi
get_main() { curl -sf "${main_auth[@]}" "$1"; }

if [[ $# -gt 0 ]]; then
  [[ "$1" =~ ^AC[0-9a-f]{32}$ ]] || { echo "Not an Account SID: $1" >&2; exit 2; }
  subs=("$1")
else
  mapfile -t subs < <(get_main "$API/Accounts.json?PageSize=100" |
    jq -r '.accounts[] | select(.sid != .owner_account_sid) | .sid')
fi

for sid in "${subs[@]}"; do
  acct=$(get_main "$API/Accounts/$sid.json")
  token=$(jq -r .auth_token <<<"$acct")
  get() { curl -sf -u "$sid:$token" "$1" || echo '{}'; }

  echo "== $(jq -r .friendly_name <<<"$acct") ($sid, $(jq -r .status <<<"$acct"))"
  echo "-- Customer profiles"
  get https://trusthub.twilio.com/v1/CustomerProfiles |
    jq -r '.results[]? | "  \(.sid)  \(.status)  updated \(.date_updated)  \(.friendly_name)"'
  echo "-- Trust products (A2P messaging profile)"
  get https://trusthub.twilio.com/v1/TrustProducts |
    jq -r '.results[]? | "  \(.sid)  \(.status)  updated \(.date_updated)  \(.friendly_name)"'
  echo "-- Brands"
  get https://messaging.twilio.com/v1/a2p/BrandRegistrations |
    jq -r '(.data // .results)[]? | "  \(.sid)  \(.status)  \(.brand_type)  identity \(.identity_status)  \(.failure_reason // "")"'
  echo "-- Messaging Services and campaigns"
  for ms in $(get https://messaging.twilio.com/v1/Services | jq -r '.services[]?.sid'); do
    get "https://messaging.twilio.com/v1/Services/$ms/Compliance/Usa2p" |
      jq -r --arg ms "$ms" '.compliance[]? | "  \($ms)  campaign \(.campaign_status)  \(.errors // [] | map(.description) | join(" "))"'
  done
  echo "-- Toll-free verifications"
  get https://messaging.twilio.com/v1/Tollfree/Verifications |
    jq -r '.verifications[]? | "  \(.sid)  \(.status)  \(.rejection_reason // "")"'
  echo "-- Numbers"
  get "$API/Accounts/$sid/IncomingPhoneNumbers.json" |
    jq -r '.incoming_phone_numbers[]? | "  \(.phone_number)  added \(.date_created)"'
  echo "-- Hosted number orders"
  get https://numbers.twilio.com/v2/HostedNumber/Orders |
    jq -r '.items[]? | "  \(.phone_number)  \(.status)  \(.failure_reason // "")"'
  unset token
done
