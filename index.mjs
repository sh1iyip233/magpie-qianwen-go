/**
 * magpie-qwenapi — a Magpie / OpenCode 1.x provider plugin for Qwen.
 *
 * Four ways to sign in, one provider:
 *   1. 导入千问 App 登录态（首次，之后无需 App）：`qwenapi export`
 *   2. 网页登录（国内千问，无需 App）：`qwenapi web-login`
 *   3. 本地网关：`qwenapi serve`，使用 App 或已导出的会话
 *   4. 网页登录（国际版 Qwen 订阅）：Qwen Code OAuth 设备码流程
 *
 * The local gateway is loopback-only; the desktop auth "key" is a placeholder
 * that qwenapi ignores unless it was started with --api-key. The international
 * OAuth path stores only tokens in Magpie. The domestic export/web-login path
 * keeps cookies and the static WSG key in qwenapi's own
 * ~/.qwenapi/session.json, never in this plugin.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PROVIDER = "qwenapi";
const NPM = "@ai-sdk/openai-compatible";

// Magpie reads the plugin title and icon from package.json's `magpie` block;
// reuse that icon here so the provider card and the plugin list agree.
let BUILT_IN_ICON = "";
try {
  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  BUILT_IN_ICON = pkg?.magpie?.icon ?? "";
} catch {
  /* package.json is optional when index.mjs is loaded directly */
}

const LEGACY_ICON = "data:image/png;base64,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";
const ICON = BUILT_IN_ICON || LEGACY_ICON;
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 8317;
const DEFAULT_KEY = "local";
const START_TIMEOUT_MS = 60_000;

/**
 * International Qwen subscription OAuth (the flow Qwen Code uses for
 * "Qwen Account with Subscription"). Auth lives on auth.qwen.ai; inference is
 * the fixed OpenAI-compatible gateway api.qwen.ai/compatible-mode/v1.
 *
 * This is qwen.ai, NOT the mainland 千问 (qianwen.com) membership: the domestic
 * app's quota is gated by its native WSG signer and cannot be used from here.
 *
 * The User-Agent must keep the `QwenCode/<version>` shape: the Aliyun WAF in
 * front of api.qwen.ai answers default HTTP-client agents with HTTP 405/HTML.
 */
const OAUTH = {
  authBase: "https://auth.qwen.ai",
  apiBase: "https://api.qwen.ai/compatible-mode/v1",
  authorizeUrl: "https://chat.qwen.ai/authorize",
  clientId: "qwen-code-cli",
  scope: "model:invoke profile:read",
  userAgent: "QwenCode/0.29.8 (windows; x64)",
  deviceCodePath: "/api/oauth/device/code",
  tokenPath: "/api/oauth/token",
  userInfoPath: "/api/oauth/userinfo",
  refreshLeadMs: 5 * 60 * 1000,
};

/** Static fallback catalogs; live lists are fetched when a login is present. */
const FALLBACK_MODELS = [
  { id: "qwen4-max", name: "Qwen4-Max", context: 1_000_000, output: 128_000 },
  { id: "qwen3.8-max", name: "Qwen3.8-Max", context: 1_000_000, output: 128_000 },
  { id: "qwen3.8-flash", name: "Qwen3.8-Flash", context: 1_000_000, output: 128_000 },
  {
    id: "deepseek-v4.1-flash-1017",
    name: "DeepSeek-V4.1-Flash",
    context: 1_000_000,
    output: 384_000,
  },
  {
    id: "mobile-office-assis-flash-l20d",
    name: "Qwen3.8-Flash",
    context: 1_000_000,
    output: 128_000,
  },
];

/** Models exposed by api.qwen.ai/compatible-mode/v1 (checked 2026-12-10). */
const FALLBACK_OAUTH_MODELS = FALLBACK_MODELS.slice(0, 3).map((model) => ({
  ...model,
  reasoning: true,
  attachment: true,
  input: ["text", "image", "video"],
}));

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url));

// Module-level so repeated plugin loads reuse one gateway.
let gatewayPromise = null;
let gatewayChild = null;
let gatewayOwned = false;
let stopping = false;
let activeClient = null;
let gatewayLib = null;
let inProcessGateway = null;

function clean(text) {
  return String(text ?? "").slice(0, 400);
}

function log(level, message) {
  try {
    activeClient?.app?.log?.({ body: { service: PROVIDER, level, message: clean(message) } });
  } catch {
    /* logging is best effort */
  }
  if (!activeClient?.app?.log) {
    if (level === "error") console.error(`[qwenapi] ${message}`);
    else if (level === "warn") console.warn(`[qwenapi] ${message}`);
  }
}

function originOf(host, port) {
  return `http://${host}:${port}`;
}

/** The account name the gateway reports (Qwen nickname), when it knows one. */
function accountNameOf(status) {
  const name = typeof status?.account?.name === "string" ? status.account.name.trim() : "";
  return name;
}

/** The account id, used when no nickname is known. */
function accountIdOf(status) {
  const id = typeof status?.account?.id === "string" ? status.account.id.trim() : "";
  return id;
}

/**
 * Magpie labels an `api` sign-in by auth.metadata.email, so record the name the
 * gateway found there. The key and any other metadata are kept as they were.
 */
async function rememberAccountName(client, auth, name) {
  if (!name || !auth || auth.type !== "api" || typeof auth.key !== "string") return;
  if (auth.metadata?.email === name) return;
  try {
    await client?.auth?.set?.({
      path: { id: PROVIDER },
      body: { ...auth, metadata: { ...(auth.metadata ?? {}), email: name } },
    });
  } catch (error) {
    log("warn", `cannot record the account name: ${error.message}`);
  }
}

function stringOption(magpie, options, key) {
  const candidates = [];
  try {
    candidates.push(magpie?.option?.(PROVIDER, key));
  } catch {
    /* older host */
  }
  candidates.push(options?.[key]);
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function numberOption(magpie, options, key) {
  const raw = stringOption(magpie, options, key);
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

// ---------------------------------------------------------------------------
// Qwen subscription OAuth (device code + web login)
// ---------------------------------------------------------------------------

function oauthHeaders() {
  return { accept: "application/json", "user-agent": OAUTH.userAgent };
}

function oauthErrorDetail(body) {
  const error = typeof body?.error === "string" ? body.error : "";
  const description =
    typeof body?.error_description === "string" ? body.error_description : "";
  const detail = [error, description].filter(Boolean).join(": ");
  return detail ? `（${detail}）` : "";
}

async function readJson(response) {
  let text = "";
  try {
    text = await response.text();
  } catch {
    return {};
  }
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function positiveInt(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

function safeHttpsUrl(raw) {
  if (typeof raw !== "string" || !raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function abortError(signal) {
  const error = new Error("登录已取消");
  error.name = "AbortError";
  error.signal = signal;
  return error;
}

/** setTimeout that rejects when the login is cancelled. */
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

/** The page Magpie opens; entry/paywallScene make the SPA show the Qwen Code plan. */
export function qwenAuthorizeUrl(userCode) {
  const params = new URLSearchParams({
    user_code: String(userCode),
    client: "cli",
    entry: "qwen_code",
    paywallScene: "plugin",
  });
  return `${OAUTH.authorizeUrl}?${params.toString()}`;
}

/** RFC 8628 device authorization request. */
export async function requestQwenDeviceCode(options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(`${OAUTH.authBase}${OAUTH.deviceCodePath}`, {
    method: "POST",
    headers: { ...oauthHeaders(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: OAUTH.clientId, scope: OAUTH.scope }),
    signal: options.signal,
  });
  const body = await readJson(response);
  if (!response.ok) {
    throw new Error(`启动 Qwen 网页登录失败（HTTP ${response.status}）${oauthErrorDetail(body)}`);
  }
  const deviceCode = String(body.device_code ?? "");
  const userCode = String(body.user_code ?? "");
  if (!deviceCode || !userCode) {
    throw new Error("Qwen 网页登录返回了无效的设备码，请重试。");
  }
  return {
    deviceCode,
    userCode,
    verificationUri: safeHttpsUrl(body.verification_uri),
    verificationUriComplete: safeHttpsUrl(body.verification_uri_complete),
    expiresIn: positiveInt(body.expires_in, 600),
    interval: positiveInt(body.interval, 5),
  };
}

async function postToken(fields, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(`${OAUTH.authBase}${OAUTH.tokenPath}`, {
    method: "POST",
    headers: { ...oauthHeaders(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    signal: options.signal,
  });
  return { response, body: await readJson(response) };
}

function tokensFromBody(body, previousRefreshToken) {
  const access = String(body.access_token ?? "");
  if (!access) throw new Error("Qwen 登录成功但没有返回 access_token。");
  const refresh = String(body.refresh_token ?? "") || previousRefreshToken || "";
  if (!refresh) throw new Error("Qwen 登录成功但没有返回 refresh_token。");
  return {
    access,
    refresh,
    expires: Date.now() + positiveInt(body.expires_in, 3600) * 1000,
  };
}

/** Poll the token endpoint until the user approves, then return Magpie's shape. */
export async function pollQwenDeviceToken(device, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? sleep;
  let intervalMs = Math.max(positiveInt(device.interval, 5), 2) * 1000;
  const deadline = Date.now() + positiveInt(device.expiresIn, 600) * 1000;

  while (Date.now() < deadline) {
    await sleepImpl(intervalMs, options.signal);
    const { response, body } = await postToken(
      {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        client_id: OAUTH.clientId,
        device_code: device.deviceCode,
      },
      { fetchImpl, signal: options.signal },
    );
    if (response.ok && body.access_token) return tokensFromBody(body);
    const error = String(body.error ?? "");
    if (error === "authorization_pending") continue;
    if (error === "slow_down") {
      intervalMs = Math.min(intervalMs * 1.5, 10_000);
      continue;
    }
    if (error === "expired_token") {
      throw Object.assign(new Error("设备码已过期，请重新发起网页登录。"), {
        code: "expired_token",
      });
    }
    if (error === "access_denied") {
      throw Object.assign(
        new Error("登录被拒绝，或该账号没有可用的 Qwen 订阅；请确认后重新网页登录。"),
        { code: "access_denied" },
      );
    }
    throw new Error(`Qwen 网页登录失败（HTTP ${response.status}）${oauthErrorDetail(body)}`);
  }
  throw Object.assign(new Error("设备码已过期，请重新发起网页登录。"), {
    code: "expired_token",
  });
}

/** Exchange a refresh token; invalid_grant marks the account as signed out. */
export async function refreshQwenToken(refreshToken, options = {}) {
  if (!refreshToken) {
    throw Object.assign(new Error("没有可用的 refresh token，请重新网页登录。"), {
      code: "invalid_grant",
      signIn: "expired",
    });
  }
  const { response, body } = await postToken(
    {
      grant_type: "refresh_token",
      client_id: OAUTH.clientId,
      refresh_token: String(refreshToken),
    },
    options,
  );
  if (response.ok && body.access_token) return tokensFromBody(body, String(refreshToken));
  const error = String(body.error ?? "");
  if (error === "invalid_grant" || response.status === 400 || response.status === 401) {
    throw Object.assign(new Error("Qwen 登录已失效，请在插件里重新网页登录。"), {
      code: "invalid_grant",
      signIn: "expired",
    });
  }
  throw new Error(`Qwen token 续期失败（HTTP ${response.status}）${oauthErrorDetail(body)}`);
}

function pickProfile(body) {
  const data = body?.data && typeof body.data === "object" ? body.data : body ?? {};
  const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
  const membership = data.membership ?? data.subscription ?? data.plan ?? {};
  return {
    email:
      text(data.email) ??
      text(data.mail) ??
      text(data.account?.email) ??
      text(data.user?.email),
    name:
      text(data.name) ??
      text(data.nickname) ??
      text(data.displayName) ??
      text(data.user?.name),
    plan:
      text(membership.name) ??
      text(membership.plan) ??
      text(membership.memberName) ??
      text(membership.memberType) ??
      text(data.memberName) ??
      text(data.memberType),
    expiresAt:
      Number(data.expiresAt ?? membership.expiresAt ?? membership.expireTime) || undefined,
  };
}

/** Optional profile lookup used for the account name and usage card. */
export async function fetchQwenProfile(accessToken, options = {}) {
  if (!accessToken) return null;
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`${OAUTH.authBase}${OAUTH.userInfoPath}`, {
      headers: { ...oauthHeaders(), authorization: `Bearer ${accessToken}` },
      signal: options.signal,
    });
    if (!response.ok) return null;
    return pickProfile(await readJson(response));
  } catch {
    return null;
  }
}

export function isOAuthAuth(auth) {
  if (!auth || typeof auth !== "object") return false;
  if (auth.type === "oauth") return true;
  return typeof auth.refresh === "string" && auth.refresh.length > 0;
}

/** Map api.qwen.ai/compatible-mode/v1/models to this plugin's model shape. */
export function mapQwenModels(payload) {
  const rows = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];
  const models = [];
  for (const row of rows) {
    const id = String(row?.id ?? "");
    if (!id) continue;
    const input = Array.isArray(row.input_modalities)
      ? row.input_modalities.filter((value) => typeof value === "string")
      : ["text"];
    const levels = Array.isArray(row.thinking_strength)
      ? row.thinking_strength.map((item) => String(item?.level ?? "")).filter(Boolean)
      : [];
    models.push({
      id,
      name: String(row.display_name ?? row.name ?? id),
      context: positiveInt(row.context_window_tokens, 1_000_000),
      output: positiveInt(row.max_output_tokens ?? row.max_tokens, 128_000),
      reasoning: levels.length > 0,
      attachment: input.includes("image") || input.includes("video"),
      input: input.length > 0 ? input : ["text"],
    });
  }
  return models;
}

function resolveCli(options) {
  const configured = options.cliPath || process.env.QWENAPI_CLI;
  if (configured) return resolve(String(configured));
  try {
    const require = createRequire(import.meta.url);
    return join(dirname(require.resolve("qwenapi/package.json")), "dist", "cli.cjs");
  } catch {
    /* qwenapi is not a package dependency */
  }
  // A local qwenapi checkout next to the plugin wins during development.
  const sibling = join(PLUGIN_DIR, "..", "dist", "cli.cjs");
  if (existsSync(sibling)) return sibling;
  // A plugin checkout ships its own zero-dependency gateway here.
  return join(PLUGIN_DIR, "gateway", "cli.cjs");
}

/** Prefer the plugin host's own Node/Bun so PATH does not need a `node`. */
function nodeBinary() {
  if (process.env.QWENAPI_NODE) return process.env.QWENAPI_NODE;
  const name = basename(process.execPath || "").toLowerCase();
  if (/^(node|bun)(\.exe)?$/.test(name)) return process.execPath;
  return "node";
}

function loadGatewayLib() {
  if (gatewayLib) return gatewayLib;
  const require = createRequire(import.meta.url);
  gatewayLib = require(join(PLUGIN_DIR, "gateway", "lib.cjs"));
  return gatewayLib;
}

function gatewayLogger() {
  const write = (level, message, meta) => {
    const extra = meta && typeof meta === "object" ? ` ${JSON.stringify(meta)}` : "";
    log(level, `${message}${extra}`);
  };
  return {
    debug: (message, meta) => write("debug", message, meta),
    info: (message, meta) => write("info", message, meta),
    warn: (message, meta) => write("warn", message, meta),
    error: (message, meta) => write("error", message, meta),
  };
}

/** Run the gateway inside the plugin host: no child process, no extra node. */
async function startInProcessGateway(options) {
  const lib = loadGatewayLib();
  const host = String(options.host ?? DEFAULT_HOST);
  const port = Number(options.port ?? DEFAULT_PORT);
  const config = lib.loadConfig({
    host,
    port,
    apiKey: options.apiKey ? String(options.apiKey) : null,
    signer: "auto",
  });
  const logger = gatewayLogger();
  const { bridge } = lib.createBridge(config, logger);
  let server = null;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    // Abort in-flight jobs first: server.close() waits for open connections,
    // and a streaming completion would otherwise block a re-login for minutes.
    try {
      await bridge.close?.();
    } catch {
      /* ignore */
    }
    await new Promise((resolve) => {
      if (!server) return resolve();
      try {
        server.close(() => resolve());
        server.closeAllConnections?.();
      } catch {
        resolve();
      }
    });
    if (inProcessGateway && inProcessGateway.server === server) inProcessGateway = null;
  };

  try {
    await bridge.connect();
    await bridge.auth();
    // Do not block the listener on the remote model panel; /v1/models fetches
    // it on demand and the plugin's discovery has its own short timeout.
    void bridge.listModels().catch(() => null);
    server = lib.createGatewayServer({
      bridge,
      config,
      logger,
      onShutdown: () => {
        void close();
      },
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => resolve());
    });
    inProcessGateway = { server, bridge, close, origin: originOf(host, port) };
    log("info", `in-process qwenapi gateway listening at ${originOf(host, port)}`);
  } catch (error) {
    await close();
    throw error;
  }
}

async function isHealthy(origin, apiKey) {
  try {
    const response = await fetch(`${origin}/health`, {
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : undefined,
      signal: AbortSignal.timeout(1200),
    });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.provider === "quantum" && body?.status === "ok";
  } catch {
    return false;
  }
}

async function ensureGateway(options) {
  const host = String(options.host ?? DEFAULT_HOST);
  const port = Number(options.port ?? DEFAULT_PORT);
  const origin = originOf(host, port);
  const apiKey = options.apiKey ? String(options.apiKey) : null;

  if (await isHealthy(origin, apiKey)) return origin;
  if (gatewayPromise) {
    await gatewayPromise;
    return origin;
  }

  gatewayPromise = (async () => {
    // Normal serving is in-process; the CLI is a fallback for hosts where the
    // bundled library cannot start (for example a restricted runtime).
    if (!inProcessGateway) {
      try {
        await startInProcessGateway(options);
        if (await isHealthy(origin, apiKey)) return;
      } catch (error) {
        log(
          "warn",
          `in-process qwenapi gateway unavailable: ${error.message}; falling back to CLI`,
        );
      }
    }
    if (inProcessGateway) {
      await inProcessGateway.close();
      inProcessGateway = null;
    }

    const cliPath = resolveCli(options);
    if (!existsSync(cliPath)) {
      throw new Error(
        `qwenapi CLI was not found at ${cliPath}. Set the plugin's cliPath option or QWENAPI_CLI.`,
      );
    }
    const node = nodeBinary();
    const args = [
      cliPath,
      "serve",
      "--host",
      host,
      "--port",
      String(port),
      "--log-level",
      "warn",
    ];
    if (options.apiKey) args.push("--api-key", String(options.apiKey));
    log("info", `starting qwenapi: ${node} ${cliPath} serve --port ${port}`);
    const child = spawn(node, args, {
      stdio: "ignore",
      windowsHide: true,
      detached: false,
    });
    gatewayChild = child;
    gatewayOwned = true;
    stopping = false;

    child.once("exit", (code, signal) => {
      if (gatewayChild === child) {
        gatewayChild = null;
        gatewayOwned = false;
        gatewayPromise = null;
      }
      if (code !== 0 && !stopping) {
        log(
          "warn",
          `qwenapi gateway exited (${code ?? signal}); is QianwenApp running and signed in?`,
        );
      }
      stopping = false;
    });
    child.once("error", (error) => {
      log("error", `cannot start qwenapi: ${error.message}`);
    });

    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (await isHealthy(origin, apiKey)) {
        log("info", `qwenapi gateway is ready at ${origin}`);
        return;
      }
      if (child.exitCode !== null) {
        throw new Error(
          `qwenapi exited with code ${child.exitCode}. Start QianwenApp, sign in, then retry.`,
        );
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    }
    throw new Error(`qwenapi did not become healthy within ${START_TIMEOUT_MS}ms.`);
  })().catch((error) => {
    gatewayPromise = null;
    throw error;
  });

  await gatewayPromise;
  return origin;
}

/**
 * Stop the running gateway (even one started by an earlier plugin host) so the
 * next start picks up a freshly exported session.
 */
async function stopGateway(options) {
  const host = String(options.host ?? DEFAULT_HOST);
  const port = Number(options.port ?? DEFAULT_PORT);
  const origin = originOf(host, port);
  const apiKey = options.apiKey ? String(options.apiKey) : null;
  if (inProcessGateway) {
    const current = inProcessGateway;
    inProcessGateway = null;
    gatewayPromise = null;
    try {
      await current.close();
    } catch {
      /* ignore */
    }
  }
  try {
    await fetch(`${origin}/shutdown`, {
      method: "POST",
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : undefined,
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    /* not running */
  }
  if (gatewayChild && gatewayOwned) {
    stopping = true;
    try {
      gatewayChild.kill();
    } catch {
      stopping = false;
    }
  }
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    if (!(await isHealthy(origin, apiKey))) {
      gatewayPromise = null;
      return;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 300));
  }
  throw new Error("the running qwenapi gateway did not stop; close it and retry.");
}

/**
 * One-time export: read cookies, auth material and the WSG signer key from the
 * running app into ~/.qwenapi/session.json. After this the app can be closed.
 */
async function exportSession(options) {
  const cliPath = resolveCli(options);
  if (!existsSync(cliPath)) {
    throw new Error(
      `qwenapi CLI was not found at ${cliPath}. Set the plugin's cliPath option or QWENAPI_CLI.`,
    );
  }
  const node = nodeBinary();
  log("info", "exporting the Qwen app login state (one time)");
  const child = spawn(node, [cliPath, "export", "--log-level", "warn"], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk) => {
    stdout += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  const timer = setTimeout(() => {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }, 120_000);
  let code;
  try {
    code = await new Promise((resolveExit, rejectExit) => {
      child.once("error", rejectExit);
      child.once("exit", resolveExit);
    });
  } finally {
    clearTimeout(timer);
  }
  if (code !== 0) {
    const message = (stderr || stdout || `qwenapi export exited with ${code}`).trim();
    throw new Error(message.slice(0, 400));
  }
  return stdout.trim();
}

/**
 * Domestic web login: opens a browser at www.qianwen.com, waits for the user
 * to sign in, and saves the qianwen.com cookies. Reuses the WSG key from an
 * earlier export, so no Qwen app process is needed after that first export.
 */
async function webLoginSession(options) {
  const cliPath = resolveCli(options);
  if (!existsSync(cliPath)) {
    throw new Error(
      `qwenapi CLI was not found at ${cliPath}. Set the plugin's cliPath option or QWENAPI_CLI.`,
    );
  }
  const node = nodeBinary();
  log("info", "opening the browser for the qianwen.com sign-in (one time)");
  const child = spawn(node, [cliPath, "web-login", "--log-level", "warn"], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk) => {
    stdout += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  const timer = setTimeout(() => {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }, 6 * 60 * 1000);
  let code;
  try {
    code = await new Promise((resolveExit, rejectExit) => {
      child.once("error", rejectExit);
      child.once("exit", resolveExit);
    });
  } finally {
    clearTimeout(timer);
  }
  if (code !== 0) {
    const message = (stderr || stdout || `qwenapi web-login exited with ${code}`).trim();
    throw new Error(message.slice(0, 400));
  }
  return stdout.trim();
}

function modelConfig(baseURL, model) {
  return {
    id: model.id,
    name: model.name,
    provider: { npm: NPM, api: baseURL },
    limit: {
      context: model.context ?? 1_000_000,
      output: model.output ?? 128_000,
    },
    reasoning: model.reasoning !== false,
    tool_call: true,
    attachment: model.attachment !== false,
    modalities: { input: model.input ?? ["text", "image"], output: ["text"] },
    cost: { input: 0, output: 0 },
  };
}

function configModels(baseURL, models) {
  return Object.fromEntries(models.map((model) => [model.id, modelConfig(baseURL, model)]));
}

async function discoverModels(baseURL, apiKey) {
  try {
    const response = await fetch(`${baseURL}/models`, {
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : undefined,
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const body = await response.json();
    const data = Array.isArray(body?.data) ? body.data : [];
    if (data.length === 0) return null;
    return data.map((model) => ({
      id: String(model.id),
      name: String(model.name ?? model.id),
      context: Number(model.context_window ?? 1_000_000) || 1_000_000,
      output: Number(model.max_tokens ?? 128_000) || 128_000,
    }));
  } catch {
    return null;
  }
}

async function discoverQwenModels(accessToken) {
  try {
    const response = await fetch(`${OAUTH.apiBase}/models`, {
      headers: {
        ...oauthHeaders(),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const models = mapQwenModels(await response.json());
    return models.length > 0 ? models : null;
  } catch {
    return null;
  }
}

/**
 * Refresh the OAuth access token when it is close to expiry. Magpie calls
 * `auth.refresh` too; this covers OpenCode and hot-reloaded accounts.
 */
async function ensureAccess(auth, client) {
  const expires = Number(auth?.expires) || 0;
  if (!isOAuthAuth(auth) || !auth.refresh) return auth?.access;
  if (expires && expires - Date.now() > OAUTH.refreshLeadMs) return auth.access;
  const tokens = await refreshQwenToken(auth.refresh);
  try {
    await client?.auth?.set?.({
      path: { id: PROVIDER },
      body: {
        ...auth,
        type: "oauth",
        access: tokens.access,
        refresh: tokens.refresh,
        expires: tokens.expires,
      },
    });
  } catch {
    /* persistence is best effort; the refreshed token still works this round */
  }
  return tokens.access;
}

/**
 * The plugin function Magpie / OpenCode 1.x calls.
 * @param {{ client?: any, magpie?: any }} host
 * @param {Record<string, unknown>} options
 */
export async function QwenApiPlugin({ client, magpie } = {}, options = {}) {
  activeClient = client ?? null;

  const host = stringOption(magpie, options, "host") ?? DEFAULT_HOST;
  const port = numberOption(magpie, options, "port") ?? DEFAULT_PORT;
  const baseURL = `${originOf(host, port)}/v1`;
  const configuredKey =
    stringOption(magpie, options, "apiKey") ||
    (typeof process.env.QWENAPI_API_KEY === "string" && process.env.QWENAPI_API_KEY.trim()
      ? process.env.QWENAPI_API_KEY.trim()
      : undefined);
  const apiKey = configuredKey ? String(configuredKey) : DEFAULT_KEY;
  const gatewayOptions = {
    host,
    port,
    apiKey: configuredKey ? String(configuredKey) : null,
    cliPath: stringOption(magpie, options, "cliPath"),
  };

  /** The sign-in result metadata that names the account (Magpie reads email). */
  async function accountMetadata() {
    try {
      const response = await fetch(`${originOf(host, port)}/status`, {
        headers: configuredKey ? { authorization: `Bearer ${apiKey}` } : undefined,
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return {};
      const name = accountNameOf(await response.json());
      return name ? { metadata: { email: name } } : {};
    } catch {
      return {};
    }
  }

  const fallbackModels = configModels(baseURL, FALLBACK_MODELS);
  const fallbackOAuthModels = configModels(OAUTH.apiBase, FALLBACK_OAUTH_MODELS);

  return {
    async config(cfg) {
      cfg.provider ??= {};
      const existing = cfg.provider[PROVIDER] ?? {};
      cfg.provider[PROVIDER] = {
        ...existing,
        name: "千问GO",
        npm: NPM,
        api: baseURL,
        models: { ...fallbackModels, ...(existing.models ?? {}) },
      };
    },

    auth: {
      provider: PROVIDER,
      single: true,
      maxConcurrency: 2,
      icon: ICON,
      refreshLead: OAUTH.refreshLeadMs,
      methods: [
        {
          type: "oauth",
          label: "网页登录（国际版 Qwen 订阅，无需千问 App）",
          async authorize(_inputs, context = {}) {
            const signal = context?.signal;
            const device = await requestQwenDeviceCode({ signal });
            log("info", `Qwen 网页登录：设备码 ${device.userCode}`);
            return {
              url: qwenAuthorizeUrl(device.userCode),
              instructions: `在浏览器里确认登录。设备码 ${device.userCode}，${
                Math.max(1, Math.round(device.expiresIn / 60))
              } 分钟内有效。`,
              method: "auto",
              async callback(_code, callbackContext = {}) {
                const callbackSignal = callbackContext?.signal ?? signal;
                const tokens = await pollQwenDeviceToken(device, {
                  signal: callbackSignal,
                });
                const profile = await fetchQwenProfile(tokens.access, {
                  signal: callbackSignal,
                });
                log(
                  "info",
                  `Qwen 网页登录成功${profile?.email ? `：${profile.email}` : ""}`,
                );
                return {
                  type: "success",
                  access: tokens.access,
                  refresh: tokens.refresh,
                  expires: tokens.expires,
                  ...(profile?.email ? { accountId: profile.email } : {}),
                  ...(profile
                    ? {
                        metadata: {
                          email: profile.email,
                          name: profile.name,
                          plan: profile.plan,
                        },
                      }
                    : {}),
                };
              },
            };
          },
        },
        {
          type: "api",
          keyless: true,
          label: "导入千问 App 登录态（一次性，之后无需 App）",
          placeholder: DEFAULT_KEY,
          async authorize() {
            try {
              // Free the app's inspector first: the export will open its own.
              await stopGateway(gatewayOptions);
              await exportSession(gatewayOptions);
              await ensureGateway(gatewayOptions);
              log("info", "登录态已导出；之后可以不启动千问 App");
              return { type: "success", key: apiKey, ...(await accountMetadata()) };
            } catch (error) {
              throw new Error(error.message);
            }
          },
        },
        {
          type: "api",
          keyless: true,
          label: "网页登录（国内千问，无需 App）",
          placeholder: DEFAULT_KEY,
          async authorize() {
            try {
              await stopGateway(gatewayOptions);
              await webLoginSession(gatewayOptions);
              await ensureGateway(gatewayOptions);
              log("info", "国内网页登录完成；之后不需要启动千问 App");
              return { type: "success", key: apiKey, ...(await accountMetadata()) };
            } catch (error) {
              throw new Error(error.message);
            }
          },
        },
        {
          type: "api",
          keyless: true,
          label: "本地千问GO 网关（使用千问 App 登录态或已导出的会话）",
          placeholder: DEFAULT_KEY,
          async authorize() {
            try {
              await stopGateway(gatewayOptions);
              await ensureGateway(gatewayOptions);
            } catch (error) {
              throw new Error(error.message);
            }
            return { type: "success", key: apiKey, ...(await accountMetadata()) };
          },
        },
      ],
      async refresh(auth) {
        if (!isOAuthAuth(auth) || !auth.refresh) return {};
        const tokens = await refreshQwenToken(auth.refresh);
        return {
          access: tokens.access,
          refresh: tokens.refresh,
          expires: tokens.expires,
        };
      },
      async loader(getAuth) {
        const auth = await getAuth();
        if (!auth) return {};
        if (isOAuthAuth(auth)) {
          const access = await ensureAccess(auth, client);
          if (!access) {
            const error = new Error("Qwen 网页登录已失效，请在插件里重新网页登录。");
            error.signIn = "expired";
            throw error;
          }
          return {
            baseURL: OAUTH.apiBase,
            apiKey: access,
            headers: { "x-dashscope-authtype": "qwen-oauth" },
            fetch: (input, init = {}) => {
              const headers = new Headers(init.headers ?? {});
              if (!headers.has("user-agent")) headers.set("user-agent", OAUTH.userAgent);
              if (!headers.has("x-dashscope-authtype")) {
                headers.set("x-dashscope-authtype", "qwen-oauth");
              }
              return fetch(input, { ...init, headers });
            },
          };
        }
        try {
          await ensureGateway(gatewayOptions);
        } catch (error) {
          log("error", error.message);
          throw error;
        }
        return { baseURL, apiKey: auth.key ?? apiKey };
      },
      async usage(getAuth) {
        const auth = await getAuth?.();
        if (isOAuthAuth(auth)) {
          const access = await ensureAccess(auth, client).catch(() => null);
          const profile = access ? await fetchQwenProfile(access) : null;
          return {
            plan: profile?.plan ?? "Qwen 订阅（国际版）",
            ...(profile?.email ?? auth.accountId
              ? { user: profile?.email ?? auth.accountId }
              : {}),
            ...(profile?.expiresAt
              ? { until: new Date(profile.expiresAt).toISOString() }
              : {}),
            windows: [],
          };
        }
        // Magpie reads usage() on its own — often right after it (re)starts and
        // before any chat request has gone through loader(). The gateway is a
        // child process that does not survive a Magpie/app restart, so start it
        // here; otherwise the quota card stays empty until the first completion.
        try {
          await ensureGateway(gatewayOptions);
        } catch (error) {
          log("warn", `cannot start qwenapi for the quota read: ${error.message}`);
        }
        try {
          const response = await fetch(`${originOf(host, port)}/status`, {
            headers: configuredKey ? { authorization: `Bearer ${apiKey}` } : undefined,
            signal: AbortSignal.timeout(5000),
          });
          if (!response.ok) return { plan: "qwenapi", windows: [] };
          const status = await response.json();
          const scopes = Array.isArray(status?.quota?.scopes) ? status.quota.scopes : [];
          const ordered = [...scopes].sort((a, b) => {
            const rank = (scope) => (scope?.scope === "5H" ? 0 : scope?.scope === "WEEKLY" ? 1 : 2);
            return rank(a) - rank(b);
          });
          const windows = ordered.map((scope) => {
            const used = Math.min(100, Math.max(0, Number(scope?.usedPercent ?? 0)));
            const label =
              scope?.scope === "5H" ? "5 小时" : scope?.scope === "WEEKLY" ? "每周" : String(scope?.scope ?? "额度");
            const total = Number(scope?.freqTotal);
            const balance = Number(scope?.freqBalance);
            const hasCounts = Number.isFinite(total) && total > 0 && Number.isFinite(balance);
            const resetsAt = Number(scope?.refreshAt);
            return {
              name: `千问 · ${label}`,
              used,
              ...(Number.isFinite(resetsAt) && resetsAt > 0
                ? { resetsAt: new Date(resetsAt).toISOString() }
                : {}),
              display: hasCounts ? `${balance} / ${total}` : `${used}%`,
              amount: hasCounts ? balance : used,
              limit: hasCounts ? total : 100,
              unit: hasCounts ? "requests" : "%",
              span: scope?.scope === "5H" ? 5 * 3600 : scope?.scope === "WEEKLY" ? 7 * 24 * 3600 : 0,
            };
          });
          const plan =
            status?.membership?.memberName ??
            status?.membership?.memberType ??
            "千问桌面端";
          const name = accountNameOf(status);
          if (name) await rememberAccountName(client, auth, name);
          const user = name || accountIdOf(status);
          return { plan, ...(user ? { user } : {}), windows };
        } catch {
          return { plan: "千问桌面端", windows: [] };
        }
      },
    },

    provider: {
      id: PROVIDER,
      async models(provider, { auth } = {}) {
        if (isOAuthAuth(auth)) {
          const live = await discoverQwenModels(auth.access);
          return live ? configModels(OAUTH.apiBase, live) : fallbackOAuthModels;
        }
        if (!auth) return provider?.models ?? fallbackModels;
        const live = await discoverModels(baseURL, configuredKey ? String(configuredKey) : null);
        return live ? configModels(baseURL, live) : (provider?.models ?? fallbackModels);
      },
    },

    async dispose() {
      // Leave an already-running gateway alone. If this plugin started it, keep
      // it too by default: Magpie may reload plugins, and stopping the gateway
      // would invalidate in-flight sessions. Set QWENAPI_PLUGIN_STOP=1 to stop.
      if (process.env.QWENAPI_PLUGIN_STOP === "1" && inProcessGateway) {
        const current = inProcessGateway;
        inProcessGateway = null;
        gatewayPromise = null;
        try {
          await current.close();
        } catch {
          /* ignore */
        }
      }
      if (process.env.QWENAPI_PLUGIN_STOP === "1" && gatewayChild && gatewayOwned) {
        stopping = true;
        try {
          gatewayChild.kill();
        } catch {
          stopping = false;
        }
      }
    },
  };
}

export default { id: PROVIDER, server: QwenApiPlugin };
