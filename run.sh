#!/usr/bin/env bash
# Run Christmas Chess (macOS / Linux).
#   ./run.sh         build and serve the optimized game (default)
#   ./run.sh dev     dev server with hot reload
# Optional: PORT=8080 ./run.sh
set -euo pipefail
cd "$(dirname "$0")"

mode="${1:-play}"
port="${PORT:-5173}"

if [ ! -d node_modules ]; then
  ./install.sh
fi

case "$mode" in
  dev)
    exec npm run dev -- --port "$port" --open
    ;;
  play)
    npm run build
    exec npm run preview -- --port "$port" --open
    ;;
  *)
    echo "Usage: ./run.sh [play|dev]" >&2
    exit 2
    ;;
esac
