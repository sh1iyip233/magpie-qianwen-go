# Bundled qwenapi CLI

`cli.cjs` is a self-contained build of `qwenapi` 0.3.0 (CJS, all dependencies
bundled: commander, picocolors, chrome-remote-interface/ws). It lets this
plugin work without a separate qwenapi checkout or `pnpm build`.

- Runtime: Node.js or Bun (Windows). No `node_modules` required.
- Commands used by the plugin: `serve`, `export`, `web-login`.
- The file is generated, not hand-edited. Regenerate from the qwenapi repo:

  ```bash
  cd D:\qwenapi
  pnpm install
  pnpm build
  pnpm bundle:plugin
  ```

- If you want a local qwenapi build instead, set `QWENAPI_CLI` to its
  `dist/cli.cjs`; the plugin prefers an explicit path and a sibling
  `../dist/cli.cjs` over this bundled copy.

The bundle contains no user credentials, cookies or session data. Exports and
sessions are written at runtime to `~/.qwenapi/session.json`.
