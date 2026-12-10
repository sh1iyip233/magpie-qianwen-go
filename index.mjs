/**
 * magpie-qwenapi — a Magpie / OpenCode 1.x provider plugin for qwenapi.
 *
 * It does two things:
 *   1. starts `qwenapi serve` when it is not already running;
 *   2. registers the `qwenapi` provider with Magpie, pointing at
 *      http://127.0.0.1:8317/v1 and listing the Qwen models.
 *
 * No secret is stored: qwenapi uses the already-running QianwenApp session.
 * The local gateway is loopback-only; the auth "key" is a placeholder that
 * qwenapi ignores unless it was started with --api-key.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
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

/** Static fallback catalog; `provider.models` refreshes it from /v1/models. */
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

// Module-level so repeated plugin loads reuse one gateway.
let gatewayPromise = null;
let gatewayChild = null;
let gatewayOwned = false;
let stopping = false;
let activeClient = null;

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
  }
  return undefined;
}

function numberOption(magpie, options, key) {
  const raw = stringOption(magpie, options, key);
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function resolveCli(options) {
  const configured = options.cliPath || process.env.QWENAPI_CLI;
  if (configured) return resolve(String(configured));
  try {
    const require = createRequire(import.meta.url);
    return join(dirname(require.resolve("qwenapi/package.json")), "dist", "cli.js");
  } catch {
    /* qwenapi is not a package dependency */
  }
  const here = dirname(fileURLToPath(import.meta.url));
  const sibling = join(here, "..", "dist", "cli.js");
  if (existsSync(sibling)) return sibling;
  // This repository's default location. Set QWENAPI_CLI/cliPath if moved.
  return "D:/qwenapi/dist/cli.js";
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
    const cliPath = resolveCli(options);
    if (!existsSync(cliPath)) {
      throw new Error(
        `qwenapi CLI was not found at ${cliPath}. Set the plugin's cliPath option or QWENAPI_CLI.`,
      );
    }
    const node = process.env.QWENAPI_NODE || "node";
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

function modelConfig(baseURL, model) {
  return {
    id: model.id,
    name: model.name,
    provider: { npm: NPM, api: baseURL },
    limit: {
      context: model.context ?? 1_000_000,
      output: model.output ?? 128_000,
    },
    reasoning: true,
    tool_call: true,
    attachment: true,
    modalities: { input: ["text", "image"], output: ["text"] },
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

  // The plugin's job is to make the provider usable; start early and let the
  // auth loader retry if this first attempt fails.
  void ensureGateway(gatewayOptions).catch((error) => {
    log("warn", `qwenapi auto-start: ${error.message}`);
  });

  const fallbackModels = configModels(baseURL, FALLBACK_MODELS);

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
      methods: [
        {
          type: "api",
          keyless: true,
          label: "本地千问GO 网关（无需登录；请先登录千问 App）",
          placeholder: DEFAULT_KEY,
          async authorize() {
            try {
              await ensureGateway(gatewayOptions);
            } catch (error) {
              throw new Error(error.message);
            }
            return { type: "success", key: apiKey };
          },
        },
      ],
      async loader(getAuth) {
        const auth = await getAuth();
        if (!auth) return {};
        try {
          await ensureGateway(gatewayOptions);
        } catch (error) {
          log("error", error.message);
          throw error;
        }
        return { baseURL, apiKey: auth.key ?? apiKey };
      },
      async usage() {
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
          return { plan, windows };
        } catch {
          return { plan: "千问桌面端", windows: [] };
        }
      },
    },

    provider: {
      id: PROVIDER,
      async models(provider, { auth } = {}) {
        if (!auth) return provider?.models ?? fallbackModels;
        const live = await discoverModels(baseURL, configuredKey ? String(configuredKey) : null);
        return live ? configModels(baseURL, live) : (provider?.models ?? fallbackModels);
      },
    },

    async dispose() {
      // Leave an already-running gateway alone. If this plugin started it, keep
      // it too by default: Magpie may reload plugins, and stopping the gateway
      // would invalidate in-flight sessions. Set QWENAPI_PLUGIN_STOP=1 to stop.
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
