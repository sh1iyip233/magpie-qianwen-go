import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isOAuthAuth,
  mapQwenModels,
  pollQwenDeviceToken,
  qwenAuthorizeUrl,
  QwenApiPlugin,
  refreshQwenToken,
  requestQwenDeviceCode,
} from "../index.mjs";

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const noSleep = async () => {};

describe("device code login", () => {
  it("requests a device code with the Qwen Code client and scope", async () => {
    let seen;
    const fetchImpl = async (url, init) => {
      seen = { url: String(url), init };
      return jsonResponse(200, {
        device_code: "device-1",
        user_code: "ABCD-EFGH",
        verification_uri: "https://chat.qwen.ai/device",
        verification_uri_complete: "https://chat.qwen.ai/device?user_code=ABCD-EFGH",
        expires_in: 600,
        interval: 5,
      });
    };
    const device = await requestQwenDeviceCode({ fetchImpl });
    assert.equal(seen.url, "https://auth.qwen.ai/api/oauth/device/code");
    assert.equal(seen.init.method, "POST");
    assert.match(seen.init.headers["user-agent"], /^QwenCode\//);
    assert.equal(seen.init.body.get("client_id"), "qwen-code-cli");
    assert.equal(seen.init.body.get("scope"), "model:invoke profile:read");
    assert.deepEqual(
      { deviceCode: device.deviceCode, userCode: device.userCode, expiresIn: device.expiresIn },
      { deviceCode: "device-1", userCode: "ABCD-EFGH", expiresIn: 600 },
    );
  });

  it("rejects a non-2xx device response", async () => {
    const fetchImpl = async () => jsonResponse(400, { error: "invalid_client" });
    await assert.rejects(() => requestQwenDeviceCode({ fetchImpl }), /HTTP 400.*invalid_client/);
  });

  it("builds the browser URL with the Qwen Code entry and plugin paywall", () => {
    const url = new URL(qwenAuthorizeUrl("ABCD-EFGH"));
    assert.equal(url.origin, "https://chat.qwen.ai");
    assert.equal(url.pathname, "/authorize");
    assert.equal(url.searchParams.get("user_code"), "ABCD-EFGH");
    assert.equal(url.searchParams.get("client"), "cli");
    assert.equal(url.searchParams.get("entry"), "qwen_code");
    assert.equal(url.searchParams.get("paywallScene"), "plugin");
  });
});

describe("device token polling", () => {
  it("polls through authorization_pending and returns tokens", async () => {
    const calls = [];
    const fetchImpl = async (_url, init) => {
      calls.push(init.body.get("grant_type"));
      if (calls.length === 1) return jsonResponse(400, { error: "authorization_pending" });
      return jsonResponse(200, {
        access_token: "access-1",
        refresh_token: "refresh-1",
        expires_in: 3600,
      });
    };
    const tokens = await pollQwenDeviceToken(
      { deviceCode: "device-1", interval: 2, expiresIn: 600 },
      { fetchImpl, sleepImpl: noSleep },
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[0], "urn:ietf:params:oauth:grant-type:device_code");
    assert.equal(tokens.access, "access-1");
    assert.equal(tokens.refresh, "refresh-1");
    assert.ok(tokens.expires > Date.now());
  });

  it("keeps waiting after slow_down", async () => {
    let poll = 0;
    const intervals = [];
    const fetchImpl = async () => {
      poll += 1;
      if (poll === 1) return jsonResponse(400, { error: "slow_down", interval: 7 });
      return jsonResponse(200, {
        access_token: "a",
        refresh_token: "r",
        expires_in: 60,
      });
    };
    const tokens = await pollQwenDeviceToken(
      { deviceCode: "d", interval: 2, expiresIn: 600 },
      {
        fetchImpl,
        sleepImpl: async (ms) => {
          intervals.push(ms);
        },
      },
    );
    assert.equal(poll, 2);
    assert.deepEqual(intervals, [2000, 3000]);
    assert.equal(tokens.access, "a");
  });

  it("surfaces an expired device code", async () => {
    const fetchImpl = async () => jsonResponse(400, { error: "expired_token" });
    await assert.rejects(
      () =>
        pollQwenDeviceToken(
          { deviceCode: "d", interval: 2, expiresIn: 600 },
          { fetchImpl, sleepImpl: noSleep },
        ),
      (error) => error.code === "expired_token",
    );
  });

  it("surfaces a denied login", async () => {
    const fetchImpl = async () => jsonResponse(400, { error: "access_denied" });
    await assert.rejects(
      () =>
        pollQwenDeviceToken(
          { deviceCode: "d", interval: 2, expiresIn: 600 },
          { fetchImpl, sleepImpl: noSleep },
        ),
      (error) => error.code === "access_denied",
    );
  });
});

describe("token refresh", () => {
  it("returns fresh tokens", async () => {
    const fetchImpl = async (_url, init) => {
      assert.equal(init.body.get("grant_type"), "refresh_token");
      assert.equal(init.body.get("refresh_token"), "old-refresh");
      return jsonResponse(200, {
        access_token: "new-access",
        refresh_token: "new-refresh",
        expires_in: 3600,
      });
    };
    const tokens = await refreshQwenToken("old-refresh", { fetchImpl });
    assert.equal(tokens.access, "new-access");
    assert.equal(tokens.refresh, "new-refresh");
  });

  it("marks invalid_grant as an expired sign-in", async () => {
    const fetchImpl = async () => jsonResponse(400, { error: "invalid_grant" });
    await assert.rejects(
      () => refreshQwenToken("dead", { fetchImpl }),
      (error) => error.code === "invalid_grant" && error.signIn === "expired",
    );
  });

  it("rejects a refresh without a refresh token", async () => {
    await assert.rejects(() => refreshQwenToken(""), /重新网页登录/);
  });
});

describe("model mapping", () => {
  it("maps api.qwen.ai model rows", () => {
    const models = mapQwenModels({
      data: [
        {
          id: "qwen4-max",
          display_name: "Qwen4-Max",
          context_window_tokens: 1_000_000,
          input_modalities: ["text", "image", "video"],
          thinking_strength: [{ level: "low" }, { level: "high" }],
        },
      ],
    });
    assert.deepEqual(models[0], {
      id: "qwen4-max",
      name: "Qwen4-Max",
      context: 1_000_000,
      output: 128_000,
      reasoning: true,
      attachment: true,
      input: ["text", "image", "video"],
    });
  });

  it("ignores rows without an id", () => {
    assert.deepEqual(mapQwenModels({ data: [{ display_name: "x" }] }), []);
  });
});

describe("auth shape", () => {
  it("recognises OAuth accounts, not local keys", () => {
    assert.equal(isOAuthAuth({ type: "oauth", access: "a", refresh: "r" }), true);
    assert.equal(isOAuthAuth({ refresh: "r" }), true);
    assert.equal(isOAuthAuth({ type: "api", key: "local" }), false);
    assert.equal(isOAuthAuth(null), false);
  });

  it("loads the OAuth account against api.qwen.ai with the QwenCode user agent", async () => {
    const hooks = await QwenApiPlugin({ client: {}, magpie: {} }, {});
    const loaded = await hooks.auth.loader(async () => ({
      type: "oauth",
      access: "access-1",
      refresh: "refresh-1",
      expires: Date.now() + 3_600_000,
    }));
    assert.equal(loaded.baseURL, "https://api.qwen.ai/compatible-mode/v1");
    assert.equal(loaded.apiKey, "access-1");
    assert.equal(loaded.headers["x-dashscope-authtype"], "qwen-oauth");
    assert.equal(typeof loaded.fetch, "function");
  });

  it("completes the Magpie oauth callback contract", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const target = String(url);
      if (target.endsWith("/api/oauth/device/code")) {
        assert.equal(init.method, "POST");
        return jsonResponse(200, {
          device_code: "d-1",
          user_code: "U-1",
          expires_in: 600,
          interval: 2,
        });
      }
      if (target.endsWith("/api/oauth/token")) {
        return jsonResponse(200, {
          access_token: "a-1",
          refresh_token: "r-1",
          expires_in: 3600,
        });
      }
      if (target.endsWith("/api/oauth/userinfo")) {
        return jsonResponse(200, {
          email: "u@example.com",
          name: "U",
          membership: { name: "Pro" },
        });
      }
      return jsonResponse(404, {});
    };
    try {
      const hooks = await QwenApiPlugin({ client: {}, magpie: {} }, {});
      const started = await hooks.auth.methods[0].authorize(undefined, {});
      assert.equal(started.method, "auto");
      assert.equal(typeof started.callback, "function");
      assert.ok(started.url.startsWith("https://chat.qwen.ai/authorize?"));
      assert.match(started.instructions, /U-1/);
      const result = await started.callback(undefined, {});
      assert.equal(result.type, "success");
      assert.equal(result.access, "a-1");
      assert.equal(result.refresh, "r-1");
      assert.equal(result.accountId, "u@example.com");
      assert.ok(result.expires > Date.now());
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("refreshes an expired OAuth account before loading it", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      assert.ok(String(url).endsWith("/api/oauth/token"));
      return jsonResponse(200, {
        access_token: "new-access",
        refresh_token: "new-refresh",
        expires_in: 3600,
      });
    };
    const saved = [];
    try {
      const hooks = await QwenApiPlugin(
        { client: { auth: { set: async (value) => saved.push(value) } }, magpie: {} },
        {},
      );
      const loaded = await hooks.auth.loader(async () => ({
        type: "oauth",
        access: "old-access",
        refresh: "old-refresh",
        expires: Date.now() - 1000,
      }));
      assert.equal(loaded.apiKey, "new-access");
      assert.equal(saved.length, 1);
      assert.equal(saved[0].body.access, "new-access");
      assert.equal(saved[0].body.refresh, "new-refresh");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("adds the QwenCode user agent to requests made through loader.fetch", async () => {
    const http = await import("node:http");
    const server = http.createServer((req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          userAgent: req.headers["user-agent"],
          authType: req.headers["x-dashscope-authtype"],
        }),
      );
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    try {
      const hooks = await QwenApiPlugin({ client: {}, magpie: {} }, {});
      const loaded = await hooks.auth.loader(async () => ({
        type: "oauth",
        access: "access-1",
        refresh: "refresh-1",
        expires: Date.now() + 3_600_000,
      }));
      const response = await loaded.fetch(`http://127.0.0.1:${port}/echo`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const echoed = await response.json();
      assert.match(echoed.userAgent, /^QwenCode\//);
      assert.equal(echoed.authType, "qwen-oauth");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe("provider config", () => {
  it("registers the provider and its sign-in methods", async () => {
    const hooks = await QwenApiPlugin({ client: {}, magpie: {} }, {});
    const cfg = {};
    await hooks.config(cfg);
    assert.equal(cfg.provider.qwenapi.name, "千问GO");
    assert.equal(cfg.provider.qwenapi.npm, "@ai-sdk/openai-compatible");
    assert.ok(cfg.provider.qwenapi.models["qwen4-max"]);
    assert.deepEqual(
      hooks.auth.methods.map((method) => method.type),
      ["oauth", "api", "api", "api"],
    );
    assert.match(hooks.auth.methods[0].label, /国际版/);
    assert.match(hooks.auth.methods[0].label, /无需千问 App/);
    assert.match(hooks.auth.methods[1].label, /导入千问 App 登录态/);
    assert.match(hooks.auth.methods[1].label, /之后无需 App/);
    assert.match(hooks.auth.methods[2].label, /网页登录（国内千问/);
    assert.match(hooks.auth.methods[3].label, /已导出的会话/);
  });
});
