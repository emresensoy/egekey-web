#!/usr/bin/env bash
# One headless Claude Code turn against the EgeKey Agent Gateway, for the demo video (scene 5).
# Runs in an empty folder with hooks off, so no project instructions shape the answer, and with
# only the gateway token in its environment.
#   scene5.sh <work dir> new|resume "<prompt>"
set -euo pipefail
WORK=$1 MODE=$2 PROMPT=$3
HERE=$(cd "$(dirname "$0")" && pwd)
TOKEN=$(. /root/secrets/terminal3-egekey/env && printf %s "$EGEKEY_GATEWAY_TOKEN")
RESUME=()
[ "$MODE" = resume ] && RESUME=(--resume "$(cat "$WORK/session")")
cd "$WORK"
env -i HOME="$HOME" PATH="$PATH" TERM=dumb EGEKEY_GATEWAY_TOKEN="$TOKEN" \
  claude -p "$PROMPT" "${RESUME[@]}" \
    --mcp-config /home/terminal3-egekey/.mcp.json --strict-mcp-config \
    --settings '{"disableAllHooks": true}' \
    --allowedTools mcp__egekey-t3n__gateway_status mcp__egekey-t3n__vault_check mcp__egekey-t3n__flight_search mcp__egekey-t3n__flight_book \
    --output-format stream-json --verbose < /dev/null \
  | npx --prefix "$HERE/.." tsx "$HERE/claude-transcript.ts" "$WORK/session"
