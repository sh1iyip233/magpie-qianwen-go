# 千问GO（magpie-qwenapi）

千问GO —— Magpie 的 **provider 插件**：把 Qwen 订阅注册成 Magpie 的 OpenAI 兼容模型来源。提供四种登录方式：

1. **导入千问 App 登录态（首次，之后无需 App）**：在千问 App 正在运行时点一次，插件会让 `qwenapi export` 导出 cookie、auth 和 WSG 签名密钥；之后启动网关不再需要 App。首次推荐用它保存静态签名密钥。
2. **网页登录（国内千问，无需 App）**：打开浏览器登录 `www.qianwen.com`，插件读取网页 cookie 和 `cna`（作为 `ut`）保存会话。需要先用方式 1 保存过 WSG 密钥；之后 cookie 过期只需重新网页登录，不用再碰 App。
3. **本地网关（国内千问）**：启动 `qwenapi serve`，实时复用千问桌面端的登录态与国内会员额度。需要千问 App 在后台运行。
4. **网页登录（国际版 Qwen 订阅）**：`qwen.ai` 的 Qwen Code 订阅 OAuth 设备码流程，在浏览器里确认一下即可。**不需要安装或启动千问桌面端**，模型请求直接发往 `https://api.qwen.ai/compatible-mode/v1`。注意：这是**国际版**，不是国内千问（`qianwen.com`）的高级套餐。

插件图标使用千问桌面端的官方 logo。

仓库：<https://github.com/sh1iyip233/magpie-qianwen-go>

> 本仓库**内置了 qwenapi 网关**：`gateway/lib.cjs` 在插件进程内直接启动 HTTP 服务（没有子进程），`gateway/cli.cjs` 只用于一次性 `export` / `web-login` 和受限运行时的回退。下载插件即可使用国内导入/网页登录/本地网关，不需要另外构建网关。只有你想用本地最新的 qwenapi 源码时，才设置 `QWENAPI_CLI=<目录>\dist\cli.cjs`。国际版网页登录（OAuth）不经过网关。

> 这不是 MCP server，也不是 Magpie 的 MCP 工具。不要加到 **Library › MCP servers**；它应该作为 **Plugin / Provider** 安装。

## 前置条件

**网页登录（国内千问，无需 App）**

- Windows 10/11。
- 安装 Edge 或 Chrome（插件用固定的安装路径启动一个临时浏览器窗口）。
- 已经通过“导入千问 App 登录态”保存过 WSG 签名密钥（或设置了 `QWENAPI_WSG_KEY`）。
- 能访问 `www.qianwen.com` 并完成登录（手机号/扫码/SSO）。

**网页登录（国际版，无需千问 App）**

- Windows 10/11。
- 一个可用的 **国际版** Qwen 账号订阅（`qwen.ai` 的 Qwen Code **Plus / Pro**；免费 OAuth 额度已于 2026-04 停止）。
- Magpie 能访问 `auth.qwen.ai`、`chat.qwen.ai` 和 `api.qwen.ai`。
- 不需要千问桌面端、不需要 Node、不需要构建 `qwenapi`。
- **国内千问高级套餐不适用于这条路径**：国内会员属于 `qianwen.com`；国内请用上面的“网页登录（国内千问）”或本地网关。

**本地网关（国内千问，复用千问桌面端）**

- 千问桌面端已安装、**正在运行并已登录**。
- 网关已内置：正常请求在插件进程内用 `gateway/lib.cjs` 启动，不需要子进程、`pnpm install` 或构建。
- 运行网关需要 Node.js 或 Bun。插件会优先用自身运行时（`process.execPath`）；如果 Magpie 宿主不是 Node/Bun，设置 `QWENAPI_NODE` 为 `node.exe` 的绝对路径。
- 可选：想用本地 `qwenapi` 源码的最新构建，设置 `QWENAPI_CLI=<目录>\dist\cli.cjs`，或把插件放在 `qwenapi` 仓库的 `magpie-plugin` 目录里（会优先用 `../dist/cli.cjs`）。

## 国内会员为什么不能“抓登录态”直接用

国内千问（`qianwen.com`）的聊天接口 `chat2.qianwen.com` 需要三样由**千问 App 原生桥**提供的东西：

- `chrome.account.getUserInfo` → `kps_wg` / `sign_wg` / `vcode` / `utdId`
- `chrome.publicParamsPrivate.ucParams` → `ut` 等公共参数
- `chrome.quarkWirelessSecurityGuardPrivate.sign` → 每个请求的 `sign`

国内网页版的 JS 里，这三个调用也是直接走 `chrome.*`（它是 App 内嵌的 web 应用），没有可复用的纯 JS 签名实现。所以单独导出 cookie 只能证明“你是这个账号”，不能产生请求签名；没有 App 进程时，`chat2.qianwen.com` 会拒绝请求。

不过签名本身是可复现的。逆向 `qianwen.dll` 后确认，App 的 `wsg.sign` 实际是：

```text
sign = hex(15351, 2 bytes) + HMAC-SHA1(key, value_to_sign)
```

其中 `key` 是 App 数据表里的固定字符串（Windows 场景）。`qwenapi export` 在 App 运行时：

1. 通过 `quantum.cookies` 取 `chat2.qianwen.com` 的 cookie；
2. 通过 `account.getAuthInfo` 取 `kps_wg` / `sign_wg` / `vcode` / `utdId`；
3. 通过 `publicParams.expand` 取 UC 参数；
4. 从 App 进程内存读取该场景的 WSG key；
5. 保存到 `~/.qwenapi/session.json`（仅当前用户可读；Windows 上用 ACL 限制）。

之后 `qwenapi serve --signer native` 用 Node `fetch` + HMAC 直接请求 `chat2.qianwen.com`，不再需要 App 进程。密钥只在导出时读取，不写进插件源码。

进一步实测发现，`chat2.qianwen.com` **只需要 cookie + `cna`（作为 `ut`）+ sign**：

- 去掉 `X-U-KPS-WG` / `X-U-SIGN-WG` / `X-U-VCODE` 仍然返回 200；
- 去掉除 `ut` 以外的 UC 参数仍然返回 200；
- `cna` 就是网页的 UTDID，可以直接当 `ut`。

也就是说，**账号信息可以完全来自网页登录的 cookie**，不需要 App 的 `kps_wg` / `sign_wg`。唯一还来自 App 的是那个静态 WSG 签名密钥（第一次 `export` 保存，之后不变）。

因此：
- 第一次：App 在线，点“导入千问 App 登录态”保存 WSG 密钥和 cookie。
- 之后 cookie 过期：点 **“网页登录（国内千问，无需 App）”**，在浏览器登录一次即可，不用再启动 App。
- 想完全不用国内 App、也不用任何导出 → 用国际版 Qwen 订阅 OAuth（网页登录方式），或改用国内百炼/Model Studio 的 API key（属于另一套计费，不是会员额度）。

## 安装到 Magpie

1. 打开 Magpie。
2. 进入 **Library → Plugins**（不是 MCP servers）。
3. 添加插件（二选一）：
   - **GitHub 源**（如果你的 Magpie 支持）：`github:sh1iyip233/magpie-qianwen-go`
   - **本地目录**：先克隆仓库，再在 Magpie 里选择该目录：
     ```bash
     git clone https://github.com/sh1iyip233/magpie-qianwen-go.git D:\magpie-qianwen-go
     ```
4. 安装后打开 **Providers / Models**，找到 **千问GO**（provider ID 仍是 `qwenapi`）。
5. 选择登录方式：
   - **导入千问 App 登录态（首次，之后无需 App）**：保持千问 App 正在运行并已登录，点这个按钮。插件会运行 `qwenapi export` 导出 cookie / auth / WSG 密钥，然后重启网关；之后可以关闭千问 App。
   - **网页登录（国内千问，无需 App）**：打开浏览器登录 `www.qianwen.com`，插件读取网页 cookie 和 `cna` 保存会话。需要先做过一次导入（保存 WSG key）；之后 cookie 过期只需重新点它。
   - **本地千问GO 网关（使用千问 App 登录态或已导出的会话）**：keyless，不需要 API Key；插件会自动启动 `qwenapi serve`。有导出文件时用离线签名，没有时连 App。
   - **网页登录（国际版 Qwen 订阅，无需千问 App）**：点击后 Magpie 会打开 `chat.qwen.ai` 授权页，确认页面上的设备码并登录即可。登录期间按钮会等待，完成后 token 由 Magpie 保存并自动续期。
6. 在模型列表里选择（网页登录会从 `/models` 实时刷新；下面是回退列表）：
   - `qwen4-max`（默认，旗舰）
   - `qwen3.8-max`
   - `qwen3.8-flash`
   - 本地网关还可能有 `deepseek-v4.1-flash-1017`、`mobile-office-assis-flash-l20d`

> 显示名是 **千问GO**；provider ID 仍是 `qwenapi`，所以模型引用是 `qwenapi/qwen4-max`。npm 包名 `magpie-qwenapi` 只是安装标识（npm 名称不能包含空格/中文）。

> 插件是单账号模式：网页登录会替换之前的本地网关登录，反之亦然。想换回来，重新点另一种登录方式即可。

当前 Magpie 已支持 `github:` 源；如果 GitHub 安装失败，改用上面的本地克隆目录。**不要**为此把它加到 MCP servers。

## 它做了什么

- Magpie/OpenCode 1.x 插件函数 `QwenApiPlugin({ client, magpie }, options)`。
- `config(cfg)`：向 `cfg.provider.qwenapi` 注入：
  - `name: "千问GO"`（provider 显示名）
  - `npm: "@ai-sdk/openai-compatible"`
  - `api: "http://127.0.0.1:8317/v1"`
  - 模型与 context/output limits
  - 插件图标取自千问桌面端官方图标（裁掉四周留白，填满 Magpie 图标位）
  - 插件列表标题来自 `package.json` 的 `magpie.name`（`千问GO`）
- `auth.methods`：四种登录方式。
  - **`api` 导入登录态**：保持千问 App 运行时运行 `qwenapi export`（首次），然后停止并重启本地网关；之后网关用导出的会话离线签名。
  - **`api` 网页登录（国内）**：运行 `qwenapi web-login`，打开 Edge/Chrome 临时窗口到 `www.qianwen.com`；读取 cookie + `cna`（作为 `ut`）保存会话，复用已保存的 WSG key，然后重启网关。
  - **`api` 本地网关**：keyless，`authorize()` 先停掉旧网关，再启动一个（`serve` 默认 `--signer auto`：有导出文件就用离线会话，没有就连 App），返回占位 key `local`。
  - **`oauth` 网页登录（国际版）**：向 `auth.qwen.ai/api/oauth/device/code` 申请设备码，返回 Magpie 需要的
    `{ url, instructions, method: "auto", callback }`；浏览器打开
    `chat.qwen.ai/authorize?...&entry=qwen_code&paywallScene=plugin`。`callback` 按 RFC 8628
    轮询 `auth.qwen.ai/api/oauth/token`（处理 `authorization_pending` / `slow_down`），成功后把
    `access` / `refresh` / `expires` 交给 Magpie 保存。
- `auth.refresh`：国际版网页登录的账号用 `refresh_token` 续期；`invalid_grant` 会标记为需要重新登录。
- `auth.loader`：
  - 国际版网页登录账号 → `{ baseURL: "https://api.qwen.ai/compatible-mode/v1", apiKey: access }`，
    并提供一个 `fetch`，强制 `User-Agent: QwenCode/...` 与 `x-dashscope-authtype: qwen-oauth`
    （`api.qwen.ai` 前面的 WAF 会拒绝默认 HTTP 客户端的 UA）。
  - 本地账号 → 确保 qwenapi 已启动，返回本地 `baseURL` 与占位 key。
- `provider.models`：国际版网页登录账号从 `api.qwen.ai/compatible-mode/v1/models` 刷新；本地账号从
  qwenapi `GET /v1/models` 刷新；失败时回退到内置列表。
- `auth.usage`：网页登录显示账号与套餐；本地方式从 qwenapi `/status` 读取千问的
  **5 小时 / 每周**额度，并用会员等级（如「高级套餐」）作为套餐名显示已用百分比和重置时间。
  同时读取 `/status` 的 `account`（千问昵称，如 `Qwen2240`）作为账号名：额度卡片显示该昵称，
  并写回登录态的 `metadata.email`，替代 Magpie 对 `api` 登录默认显示的「API key」。
  昵称来自导出的登录态、千问桌面端 Local Storage 缓存（`account_info_atom`）或网页首页的
  `window._USER_`；不需要额外登录。
- 只有选择本地网关/导入方式后，插件才会在**自己的进程内**启动网关：`gateway/lib.cjs` 的 `createBridge` + `createGatewayServer` 监听 `127.0.0.1:8317`。正常使用没有子进程，也不需要 PATH 里有 `node`。
- 如果插件宿主不是 Node/Bun，或进程内启动失败（例如宿主限制 `process._debugProcess`），会自动回退到 `gateway/cli.cjs serve` 子进程。
- 如果 8317 已经有健康的 qwenapi，则直接复用，不会重复启动。
- 重新登录/导入时，插件会关闭进程内网关（或 `POST /shutdown` 关闭上一个插件宿主启动的网关），再启动新的，确保切到刚导出的会话。

国际版网页登录只把 OAuth token 交给 Magpie 保存；导入/国内网页登录方式让 qwenapi 把 cookie / auth / WSG 密钥写到 `~/.qwenapi/session.json`（仅当前用户可读）。插件本身不保存这些内容。

## 配置项

以下配置影响**本地网关/导入登录态**方式；网页登录方式不使用这些配置。

插件 options（如果 Magpie 插件卡片暴露了 options）或环境变量：

| option | 默认值 | 说明 |
| --- | --- | --- |
| `host` | `127.0.0.1` | qwenapi 监听地址；不要改成公网 |
| `port` | `8317` | qwenapi 端口 |
| `apiKey` | 空 | 显式设置时，插件会用 `--api-key` 启动 qwenapi，并让 provider 使用同一个 key |
| `cliPath` | 自动解析 | 仅在回退到子进程/一次性命令时使用的 `cli.cjs`；默认内置 `gateway/cli.cjs` |

环境变量：

- `QWENAPI_CLI`：网关 `cli.cjs` 的绝对路径（默认用内置 `gateway/cli.cjs`）。
- `QWENAPI_NODE`：`node.exe` 的绝对路径（GUI 启动 Magpie 时 PATH 可能不同）。
- `QWENAPI_API_KEY`：显式 API key（同 `apiKey` option）。
- `QWENAPI_PLUGIN_STOP=1`：插件卸载时停止它启动的 qwenapi；默认不停止，便于 Magpie 热重载复用。

默认不设置 API key，因为 qwenapi 只监听 `127.0.0.1`，任何本地占位 key 都会被接受。若要锁住网关，设置 `apiKey` option 后，插件会以 `--api-key` 启动 qwenapi。

## 验证

不需要启动 Magpie，也可以直接验证插件的 hook：

```bash
cd D:\magpie-qianwen-go   # 或本仓库所在目录
node --check index.mjs
npm test                  # 18 个单元测试：设备码/轮询/续期/模型映射/loader/callback 契约

node --input-type=module -e "
const mod = await import('./index.mjs');
const hooks = await mod.QwenApiPlugin(
  { client: { app: { log: console.log } }, magpie: { option: () => undefined } },
  {},
);
const cfg = {};
await hooks.config(cfg);
console.log(Object.keys(cfg.provider.qwenapi.models));
const oauth = hooks.auth.methods.find((method) => method.type === 'oauth');
const started = await oauth.authorize(undefined, {});
console.log(started.url);          // 打开它并确认登录即可
console.log(started.instructions); // 设备码
console.log(await hooks.provider.models(null, { auth: { type: 'oauth', access: 'x', refresh: 'y', expires: Date.now() + 3600000 } }));
"
```

已实测：

- `config` 注入 provider/模型。
- 网页登录：向真实 `auth.qwen.ai` 申请设备码成功，生成的 `chat.qwen.ai/authorize` 链接可在浏览器打开；`invalid_grant` 会正确标记为需要重新登录。
- 用真实 QQ 账号完成了设备码授权：Magpie 里出现 `qwenapi/…` 的 OAuth 账号，token 获取和请求链路正常。
- `api.qwen.ai/compatible-mode/v1/models` 实时返回 `qwen4-max`、`qwen3.8-max`、`qwen3.8-flash`，插件能正确映射。
- 国际版网页登录账号的 `loader` 返回远端 baseURL，并在 `fetch` 里补上 `QwenCode` UA；本地账号仍走 qwenapi。
- **该真实账号没有国际版 Qwen 订阅**：`/chat/completions` 返回 `403 membership_required`。这证明请求链路已经打通，但网页登录只适用于 `qwen.ai` 的 Plus/Pro 账号，不适用于国内千问高级套餐。
- `auth` keyless 授权和 loader、自动启动 qwenapi + `/health` + 动态 `/v1/models`、dispose 停止。
- **国内离线模式**：`qwenapi export` 从运行中的 App 导出 15 个 cookie、10 个 UC 参数和 2 个 WSG key；`serve --signer native` 启动后 `/status` 显示 `native-session`，`/v1/models` 返回 7 个模型，`/v1/chat/completions` 非流式返回 `OK`、流式返回合法 `chat.completion.chunk` + `[DONE]`。请求只走 Node `fetch`，不连接 App。
- **关闭千问 App 后复测**：`taskkill /IM qianwen.exe` 后再请求 native 网关，`/status` 仍是 `native-session`、额度仍可读、对话仍返回 `OK`。
- **网页 cookie 会话**：用同一份 cookie + `cna`（作为 `ut`），把 `kps_wg`/`sign_wg` 置空，native 网关仍返回 200 / `OK`；请求只带 cookie、`x-device-id` 和 sign，不带任何 `X-U-*`。
- **`qwenapi web-login` 启动/清理**：打开 Edge、连上 CDP、等待登录；未登录超时后会关闭整个浏览器进程树并删除临时 profile（无残留）。真实浏览器登录需要你本人扫码/输手机号，未代做。
- 测试：网关 41 个、插件 18 个，全部通过。
- **工具调用**：native 模式下带 `tools` / `tool_choice` 的请求返回标准 `tool_calls`（`finish_reason: "tool_calls"`），`reasoning_content` 也保留。
- 插件“导入千问 App 登录态”按钮：导出成功 → 停掉旧网关 → 启动新网关 → `/health` 正常。
- 插件模块语法与默认导出。

网页登录完成后，用下面的脚本验证“真实对话”链路（通过 Magpie 本地网关，固定使用 qwenapi 账号，不打印 token）：

```bash
node scripts/e2e-web-login.mjs
```

**尚未实测**：真实账号在 Edge/Chrome 里完成 `www.qianwen.com` 登录（需要你本人扫码/输手机号；命令的浏览器启动、cookie 读取和清理已验证）；Magpie Library 的实际安装 UI；一个有国际版订阅账号的成功对话（当前测试账号在国际版没有订阅）。

## 故障排查

| 现象 | 处理 |
| --- | --- |
| Magpie 里找不到 qwenapi | 确认装的是 **Plugins**，不是 MCP servers；确认插件目录有 `package.json` 和 `index.mjs`。 |
| 插件名/图标还是旧的 | 重启 Magpie；仍不更新就在 Library 里移除后重新添加 `D:\qwenapi\magpie-plugin`。 |
| provider 显示未连接 | 网页登录：重新点击“网页登录”并在浏览器确认设备码。本地网关：确认 QianwenApp 已登录。 |
| 网页登录页打不开或一直等待 | 确认 `chat.qwen.ai` 能访问；设备码 10 分钟内有效，过期后重新点击登录。 |
| 网页登录报 `access_denied` / 要求订阅 | 该账号没有可用的 Qwen Code 订阅（Plus/Pro）；换账号或改用本地网关方式。 |
| 网页登录后请求报 401 | token 已失效：在 Magpie 里重新网页登录；插件会自动用 refresh token 续期。 |
| 网页登录后请求报 `403 membership_required` | 该账号没有国际版 Qwen Plus/Pro。国内千问高级套餐不适用；改回“本地千问GO 网关”方式。 |
| 请求报 405 / 返回 HTML | 请求被 `api.qwen.ai` 的 WAF 拦截；确认请求经过插件的 `loader.fetch`（它会补 `QwenCode/...` UA）。 |
| 导入登录态失败 | 千问 App 必须正在运行并已登录；确认 9229 没被其他调试器占用；看 Magpie 日志里的 `[qwenapi]` 行。 |
| 导入后仍是 App 模式 | 再点一次“导入千问 App 登录态”或“本地千问GO 网关”；插件会先 `POST /shutdown` 停掉旧网关再启动。 |
| 国内网页登录没有打开浏览器 | 需要安装 Edge 或 Chrome（插件只用固定安装路径）；确认没有被安全软件拦截。 |
| 国内网页登录超时 | 在打开的浏览器里完成 `www.qianwen.com` 登录；默认等 5 分钟，超时后重新点。 |
| 国内网页登录报没有 WSG key | 先点一次“导入千问 App 登录态”保存密钥（或设置 `QWENAPI_WSG_KEY`）；之后网页登录不再需要 App。 |
| 网页登录后请求报 `EX012 参数缺失:ut` | 网页 cookie 里没有 `cna`；重新登录并确认浏览器允许 cookie。 |
| 离线模式报 401 / `not_logged_in` | 导出会话过期：让千问 App 在线一次，重新点“导入千问 App 登录态”。 |
| 离线模式报 `sign_failed` / 没有 WSG key | 重新导入；导出时 App 必须保持登录。 |
| 请求报连接失败 | 本地网关方式：先手动 `qwenapi doctor` / `qwenapi serve`，确认 8317 正常；再看 Magpie 日志里的 `[qwenapi]` 行。 |
| 启动报 `qwenapi CLI was not found` | 确认插件目录有 `gateway/cli.cjs`；或设置 `cliPath` option / `QWENAPI_CLI=D:\qwenapi\dist\cli.cjs`。 |
| 启动报 `node` 找不到 | 设置 `QWENAPI_NODE=C:\Program Files\nodejs\node.exe`。 |
| API key 401 | 如果设置了 `apiKey` option，插件的 health/models 请求会带同一个 key；检查 qwenapi 是否是用同一个 key 启动的。 |
| 9229 被占用 | qwenapi 需要千问 agent host 的 Node inspector；关闭其他 9229 调试器，或重启千问 App。 |

## 安全与合规

- qwenapi 只监听回环地址；不要改成 `0.0.0.0`。
- 网页登录只把 OAuth 的 `access` / `refresh` token 交给 Magpie 的账号存储；插件本身不保存 cookie 或密码。
- 本地网关方式不读取/不保存千问 cookie；登录态由千问桌面端的原生网络栈使用。
- 导入/国内网页登录的 `~/.qwenapi/session.json` 等同登录 cookie（含 cookie、`cna`、可选的 `kps_wg`/`sign_wg`、WSG key）：仅当前用户可读，不要分享、不要提交、不要放进备份；删除它即可撤销本机离线访问。
- 国内网页登录使用一个临时浏览器 profile（`%TEMP%\qwenapi-web-*`）；登录完成后会关闭整个浏览器进程树并删除该目录。
- 使用订阅额度于 Magpie 可能违反千问服务条款；仅建议个人本机、自己账号使用，不要多账号轮询或分享 token。
- 客户端 ID、登录端点或模型列表可能随 Qwen Code 更新而变化；`npm test` 只能覆盖本地逻辑，端点变化时以实际登录结果为准。
- 千问 App 更新可能改变 Quantum 接口；`qwenapi doctor` 是最快的检查方式。
