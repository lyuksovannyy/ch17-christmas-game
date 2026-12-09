#!/usr/bin/env bash
# Install dependencies for Christmas Chess (macOS / Linux).
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node.js 20.19+ or 22.12+ from https://nodejs.org and re-run." >&2
  exit 1
fi

# Vite requires Node ^20.19.0 || >=22.12.0
if ! node -e '
  const [maj, min] = process.versions.node.split(".").map(Number);
  process.exit((maj === 20 && min >= 19) || (maj === 22 && min >= 12) || maj > 22 ? 0 : 1);
'; then
  echo "Node.js $(node -v) is too old. Need 20.19+ or 22.12+." >&2
  exit 1
fi

echo "Installing dependencies with npm (Node $(node -v))..."
if [ -f package-lock.json ]; then npm ci; else npm install; fi
echo "Done. Start the game with ./run.sh"
