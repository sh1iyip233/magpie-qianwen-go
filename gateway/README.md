# Bundled qwenapi gateway

Self-contained builds of `qwenapi` 0.3.0 (CJS, all dependencies bundled:
commander, picocolors, chrome-remote-interface/ws). No `node_modules` is
required.

- `lib.cjs` — in-process library (`createBridge`, `createGatewayServer`,
  `loadConfig`, `loadSession`, `webLogin`, …). `index.mjs` loads it with
  `createRequire()` and runs the HTTP gateway **inside the plugin host**, with no
  child process for normal requests.
- `cli.cjs` — standalone CLI used for the one-time `export` / `web-login`
  commands and as a fallback when the plugin host cannot run the library
  in-process. Commands: `serve`, `export`, `web-login`.

Runtime: Node.js or Bun on Windows. The plugin prefers an explicit
`QWENAPI_CLI` path or a sibling `../dist/cli.cjs`, then the bundled CLI.

The files are generated, not hand-edited. Regenerate from the qwenapi repo:

```bash
cd D:\qwenapi
pnpm install
pnpm build
pnpm bundle:plugin
```

The bundles contain no user credentials, cookies or session data. Exports and
sessions are written at runtime to `~/.qwenapi/session.json`.
