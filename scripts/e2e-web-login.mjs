/**
 * End-to-end check for the 网页登录 (Qwen OAuth) path.
 *
 * Run it after signing in through Magpie: it finds the qwenapi OAuth account
 * in Magpie's local gateway, sends one tiny chat through the plugin, and
 * prints the reply. It never prints a token.
 *
 *   node scripts/e2e-web-login.mjs
 *
 * Uses MAGPIE_ADDR when set, else ~/.config/magpie/gateway.json.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function magpieAddr() {
  if (process.env.MAGPIE_ADDR) return process.env.MAGPIE_ADDR;
  const path = join(homedir(), ".config", "magpie", "gateway.json");
  return JSON.parse(readFileSync(path, "utf8")).addr;
}

async function main() {
  const addr = magpieAddr();
  const headers = { authorization: "Bearer magpie" };
  const accountsResponse = await fetch(
    `http://${addr}/v1/magpie/accounts?provider=qwenapi`,
    { headers, signal: AbortSignal.timeout(5000) },
  );
  if (!accountsResponse.ok) {
    throw new Error(`Magpie accounts endpoint returned HTTP ${accountsResponse.status}`);
  }
  const accounts = (await accountsResponse.json())?.data ?? [];
  if (accounts.length === 0) {
    console.error("qwenapi 还没有账号：先在 Magpie 里点“网页登录”。");
    process.exitCode = 1;
    return;
  }
  console.log("accounts:");
  for (const account of accounts) {
    console.log(
      `  ${account.pin}  kind=${account.kind}  ${account.label ?? ""}  ${account.user ?? ""}`,
    );
  }

  const oauth =
    accounts.find((account) => typeof account.user === "string" && account.user.includes("@")) ??
    accounts.find((account) => account.label && account.label !== "API key");
  if (!oauth) {
    console.error(
      "没有找到网页登录账号（只有本地 API key）。先在 Magpie 里点“网页登录（Qwen 账号订阅）”。",
    );
    process.exitCode = 1;
    return;
  }

  console.log(`\nchat through ${oauth.pin} …`);
  const response = await fetch(`http://${addr}/v1/chat/completions`, {
    method: "POST",
    headers: {
      ...headers,
      "content-type": "application/json",
      "x-magpie-account": encodeURIComponent(oauth.pin),
    },
    body: JSON.stringify({
      model: "qwenapi/qwen4-max",
      messages: [{ role: "user", content: "只回复两个字：正常" }],
      max_tokens: 16,
      stream: false,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  console.log(`HTTP ${response.status}`);
  console.log(text.slice(0, 2000));
  if (!response.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
