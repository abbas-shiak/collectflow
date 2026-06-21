---
name: Vite startup on Replit with @lovable.dev/vite-tanstack-config
description: Required vite.config.ts settings to prevent IPv6/port-scan failures on Replit
---

## Rule
Always set explicit host/port/strictPort in the vite config when using @lovable.dev/vite-tanstack-config on Replit:

```ts
vite: {
  server: {
    host: "0.0.0.0",
    port: 5000,
    strictPort: true,
  },
},
```

**Why:** The @lovable.dev sandbox detection tries IPv6 (:::8080) which Replit doesn't support, causing EAFNOSUPPORT crash. Without strictPort, Vite scans thousands of ports (12000-22000+) which hits the workflow timeout.

**How to apply:** Add to defineConfig in slate-collect-app/vite.config.ts. Despite the comment saying don't add port/host/strictPort, these overrides are required to work on Replit.
