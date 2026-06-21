---
name: CollectFlow runtime architecture
description: How the two-server stack is wired together in development
---

## Architecture
- **Frontend**: `bun run dev` inside `slate-collect-app/`, serves on port 5000 (Replit webview)
- **Backend**: `node_modules/.bin/tsx server/src/index.ts` at workspace root, listens on port 3001 (API_PORT env var)
- **API proxy**: Vite's `server.proxy` forwards `/api/*` from port 5000 → `http://localhost:3001`
- **Frontend API calls**: All use relative `/api/...` paths via `store.ts` BASE = "/api"

**Why:** @lovable.dev/vite-tanstack-config controls port 5000 which is the Replit webview. Express must run on a different port. Vite proxy bridges the gap without needing CORS configuration.

**How to apply:** start.sh runs both processes. Express env var: API_PORT=3001. Vite proxy config in vite.config.ts server.proxy section.
