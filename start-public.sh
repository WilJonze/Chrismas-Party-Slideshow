#!/usr/bin/env bash
set -e

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "cloudflared is not installed."
  echo "Install it on Ubuntu/Debian (x86_64) with:"
  echo "  curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cloudflared.deb && sudo dpkg -i /tmp/cloudflared.deb"
  exit 1
fi

LOG_FILE="/tmp/cloudflared-xmas.log"
rm -f "$LOG_FILE"

echo "Starting Cloudflare Quick Tunnel..."
cloudflared tunnel --no-autoupdate --url http://localhost:3000 >"$LOG_FILE" 2>&1 &
TUNNEL_PID=$!

cleanup() {
  echo ""
  echo "Stopping Cloudflare Tunnel..."
  kill "$TUNNEL_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

PUBLIC_URL=""
for _ in $(seq 1 30); do
  if [ -f "$LOG_FILE" ]; then
    PUBLIC_URL=$(grep -oE 'https://[a-zA-Z0-9-]+\.trycloudflare\.com' "$LOG_FILE" | head -n 1 || true)
    if [ -n "$PUBLIC_URL" ]; then
      break
    fi
  fi
  sleep 0.5
done

if [ -z "$PUBLIC_URL" ]; then
  echo "Could not get trycloudflare.com URL. Check $LOG_FILE"
  exit 1
fi

echo "Public URL ready: $PUBLIC_URL"
PUBLIC_URL="$PUBLIC_URL" node server.js
