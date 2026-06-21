---
name: Rolldown native binding fix
description: How to fix "Cannot find native binding" error for rolldown in Vite 8 on Replit
---

## Rule
After bun install in slate-collect-app, create a top-level @rolldown symlink so Node.js module resolution can find the native binding:

```bash
mkdir -p slate-collect-app/node_modules/@rolldown
ln -sf "../../vite/node_modules/rolldown/node_modules/@rolldown/binding-linux-x64-gnu" \
    "slate-collect-app/node_modules/@rolldown/binding-linux-x64-gnu"
```

**Why:** Vite 8 uses rolldown which has a nested node_modules structure. The ESM module resolution from `vite/node_modules/rolldown/dist/shared/*.mjs` can't find `@rolldown/binding-linux-x64-gnu` because it's nested two levels deep. A top-level symlink makes it findable. The linux-x64-gnu binding loads fine on Replit (glibc); musl variant fails.

**How to apply:** Run this once after bun install or whenever vite crashes with "Cannot find native binding" error.
