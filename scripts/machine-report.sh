#!/bin/bash
# Posts this Mac's fastfetch readout to the hardware page (lunarion31.dev/next/hardware/).
# Runs every minute from launchd (dev.lunarion.machine-report.plist). Uses your own fastfetch
# config, so the page shows exactly what your terminal does, minus the lines dropped below.
# The token lives in ~/.config/lunarion/machines-token (chmod 600), never in the repo.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
API="${LUNARION_API_BASE:-https://lunarion-widgets.theturtleinwater.workers.dev}"
TOKEN_FILE="$HOME/.config/lunarion/machines-token"
[ -r "$TOKEN_FILE" ] || { echo "No token at $TOKEN_FILE" >&2; exit 1; }

# Lines that stay on this machine. (Terminal would only say "launchd" here anyway.)
DROP='Locale|Terminal'

# fastfetch reports the shell that launched it (this script's bash); show the login shell instead.
LOGIN_SHELL="${SHELL:-$(dscl . -read "/Users/$(id -un)" UserShell | awk '{print $2}')}"
SHELL_LINE="$(basename "$LOGIN_SHELL") $("$LOGIN_SHELL" --version 2>/dev/null | grep -Eo '[0-9]+(\.[0-9]+)+' | head -1)"

fastfetch --pipe --logo none 2>/dev/null \
  | grep -Ev "^[[:space:]├└─]*[^[:alnum:]]* ($DROP) " \
  | sed -E "s/(› Shell +→ ).*/\1$SHELL_LINE/" \
  | jq -Rsc --arg id mac '{id: $id, lines: (split("\n") | map(select(. != "")))}' \
  | curl -fsS --max-time 15 -X POST "$API/api/machines/publish" \
      -H "Authorization: Bearer $(cat "$TOKEN_FILE")" -H 'Content-Type: application/json' \
      --data-binary @- >/dev/null
