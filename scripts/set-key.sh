#!/usr/bin/env bash
# Paste your single fal API key; it is saved to .env.local as FAL_KEY and
# immediately checked against fal's API (free, read-only). Input is hidden and
# only the length and last 4 characters are printed.
set -euo pipefail
cd "$(dirname "$0")/.."

read -rs -p "Paste your fal API key and press Enter (input is hidden): " RAW; echo
# Strip whitespace plus brackets, quotes and backticks that come along when a key is
# copied out of an email or a chat message.
KEY="$(printf '%s' "$RAW" | tr -d '[:space:][]<>()"`'"'")"

if [[ -z "$KEY" ]]; then echo "Nothing pasted. File unchanged."; exit 1; fi

printf 'FAL_KEY=%s\n' "$KEY" > .env.local
chmod 600 .env.local
echo "Saved to .env.local: length ${#KEY}, ends ...${KEY: -4}, contains colon: $([[ "$KEY" == *:* ]] && echo yes || echo no)"

echo "Checking the key with fal..."
CODE="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Key $KEY" 'https://api.fal.ai/v1/models?limit=1' || echo 000)"
case "$CODE" in
  200) echo "fal accepts this key (HTTP 200). Next: npm run smoke" ;;
  401) echo "fal REJECTS this key (HTTP 401). It is incomplete or wrong. Try revealing it with the eye icon before copying." ;;
  403) echo "fal knows this key but it lacks permission for the check (HTTP 403). Next: npm run smoke" ;;
  *)   echo "Unexpected response (HTTP $CODE)." ;;
esac
