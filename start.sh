#!/usr/bin/env bash

export NODE_ENV=development
export API_PORT=3001

echo "CollectFlow starting..."
echo "  -> Vite SSR frontend  : port 5000 (webview, /api proxied to :3001)"
echo "  -> Express API server : port 3001 (internal)"
echo ""

# Start Express API server on port 3001
node_modules/.bin/tsx server/src/index.ts &
EXPRESS_PID=$!

# Start Vite/TanStack Start dev server with bun (port 5000)
(cd slate-collect-app && bun run dev) &
VITE_PID=$!

cleanup() {
  echo "Shutting down..."
  kill $EXPRESS_PID $VITE_PID 2>/dev/null
  exit 0
}
trap cleanup INT TERM

wait $VITE_PID
