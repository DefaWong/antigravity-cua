#!/bin/sh
set -eu

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PLUGIN_DIR"

echo "[antigravity-cua] Installing npm dependencies..."
if command -v npm >/dev/null 2>&1; then
  npm install --no-audit --no-fund
else
  echo "antigravity-cua: npm not found on PATH; please install Node.js/npm to fetch @modelcontextprotocol/sdk." >&2
  exit 1
fi

echo "[antigravity-cua] Compiling native Touch ID auth helper (bin/cua-owner-auth)..."
mkdir -p "$PLUGIN_DIR/bin"
xcrun swiftc -O \
  "$PLUGIN_DIR/scripts/native/owner-auth.swift" \
  -framework Foundation \
  -framework LocalAuthentication \
  -framework CoreGraphics \
  -o "$PLUGIN_DIR/bin/cua-owner-auth"

chmod +x \
  "$PLUGIN_DIR/bin/cua-owner-auth" \
  "$PLUGIN_DIR/scripts/run-node.sh" \
  "$PLUGIN_DIR/scripts/run-relay.sh" \
  "$PLUGIN_DIR/scripts/run-hook.sh" \
  "$PLUGIN_DIR/scripts/cua-apps.sh" \
  "$PLUGIN_DIR/scripts/build.sh"

echo "[antigravity-cua] Build complete."
