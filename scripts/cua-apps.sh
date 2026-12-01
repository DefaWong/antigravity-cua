#!/bin/sh
set -eu

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
exec /bin/sh "$PLUGIN_DIR/scripts/run-node.sh" "$PLUGIN_DIR/src/core/apps.mjs" "$@"
