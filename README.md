# 千问GO（magpie-qwenapi）

千问GO —— Magpie 的 **provider 插件**：把本地 `qwenapi` 网关注册成 Magpie 的 OpenAI 兼容模型来源，并在需要时自动启动 `qwenapi serve`。插件图标使用千问桌面端的官方 logo。

仓库：<https://github.com/sh1iyip233/magpie-qianwen-go>

> 本仓库只包含 Magpie 插件，不包含 `qwenapi` 网关本身。网关需要单独在本机构建，插件默认从 `D:\qwenapi\dist\cli.js` 启动它。

> 这不是 MCP server，也不是 Magpie 的 MCP 工具。不要加到 **Library › MCP servers**；它应该作为 **Plugin / Provider** 安装。

## 前置条件

- Windows 10/11。
- 千问桌面端已安装、**正在运行并已登录**。
- `qwenapi` 已构建（本仓库不含网关源码，需单独准备）：
  ```bash
  cd D:\qwenapi
  pnpm install
  pnpm build
  qwenapi doctor
  ```
  如果网关在别的目录，设置 `QWENAPI_CLI=<该目录>\dist\cli.js`。
- Node.js 在 PATH 中（qwenapi 本身需要 Node）。如果 Magpie 进程找不到 `node`，设置 `QWENAPI_NODE` 为 `node.exe` 的绝对路径。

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
5. 点击它的连接方式 **“本地千问GO 网关（无需登录；请先登录千问 App）”**。这是 keyless 方式，不需要输入 API Key。
6. 在模型列表里选择：
   - `qwen4-max`（默认，旗舰）
   - `qwen3.8-max`
   - `qwen3.8-flash`
   - `deepseek-v4.1-flash-1017`
   - `mobile-office-assis-flash-l20d`

> 显示名是 **千问GO**；provider ID 仍是 `qwenapi`，所以模型引用是 `qwenapi/qwen4-max`。npm 包名 `magpie-qwenapi` 只是安装标识（npm 名称不能包含空格/中文）。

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
- `auth.methods`：一个 keyless 的本地连接方式，`authorize()` 返回占位 key `local`。
- `auth.loader`：确保 qwenapi 已启动，然后返回 `{ baseURL, apiKey }`。
- `provider.models`：从 `GET /v1/models` 动态刷新模型；失败时回退到内置列表。
- `auth.usage`：从 qwenapi `/status` 读取千问的 **5 小时 / 每周**额度，并用账号的会员等级（如「高级套餐」）作为套餐名显示已用百分比和重置时间。
- 插件加载、连接和请求时都会确保 qwenapi 运行；已运行则复用：
  ```text
  node D:\qwenapi\dist\cli.js serve --host 127.0.0.1 --port 8317
  ```
  如果 8317 已经有健康的 qwenapi，则直接复用，不会重复启动。

qwenapi 的登录/额度来自正在运行的千问桌面端；插件本身不保存任何 cookie 或 token。

## 配置项

插件 options（如果 Magpie 插件卡片暴露了 options）或环境变量：

| option | 默认值 | 说明 |
| --- | --- | --- |
| `host` | `127.0.0.1` | qwenapi 监听地址；不要改成公网 |
| `port` | `8317` | qwenapi 端口 |
| `apiKey` | 空 | 显式设置时，插件会用 `--api-key` 启动 qwenapi，并让 provider 使用同一个 key |
| `cliPath` | 自动解析 | `qwenapi/dist/cli.js` 的绝对路径；插件被复制到别处时使用 |

环境变量：

- `QWENAPI_CLI`：`dist/cli.js` 的绝对路径。
- `QWENAPI_NODE`：`node.exe` 的绝对路径（GUI 启动 Magpie 时 PATH 可能不同）。
- `QWENAPI_API_KEY`：显式 API key（同 `apiKey` option）。
- `QWENAPI_PLUGIN_STOP=1`：插件卸载时停止它启动的 qwenapi；默认不停止，便于 Magpie 热重载复用。

默认不设置 API key，因为 qwenapi 只监听 `127.0.0.1`，任何本地占位 key 都会被接受。若要锁住网关，设置 `apiKey` option 后，插件会以 `--api-key` 启动 qwenapi。

## 验证

不需要启动 Magpie，也可以直接验证插件的 hook：

```bash
cd D:\magpie-qianwen-go   # 或本仓库所在目录
node --check index.mjs

node --input-type=module -e "
const mod = await import('./index.mjs');
const hooks = await mod.QwenApiPlugin(
  { client: { app: { log: console.log } }, magpie: { option: () => undefined } },
  {},
);
const cfg = {};
await hooks.config(cfg);
console.log(Object.keys(cfg.provider.qwenapi.models));
console.log(await hooks.auth.methods[0].authorize());
"
```

已实测：

- `config` 注入 provider/模型。
- `auth` keyless 授权和 loader。
- 自动启动 qwenapi + `/health` + 动态 `/v1/models`。
- dispose 停止（`QWENAPI_PLUGIN_STOP=1` 时）。
- 插件模块语法与默认导出。

**尚未实测**：Magpie Library 的实际安装 UI（取决于你的 Magpie 版本是否提供本地目录入口）。

## 故障排查

| 现象 | 处理 |
| --- | --- |
| Magpie 里找不到 qwenapi | 确认装的是 **Plugins**，不是 MCP servers；确认插件目录有 `package.json` 和 `index.mjs`。 |
| 插件名/图标还是旧的 | 重启 Magpie；仍不更新就在 Library 里移除后重新添加 `D:\qwenapi\magpie-plugin`。 |
| provider 显示未连接 | 点击“本地 qwenapi 网关”连接方式；确认 QianwenApp 已登录。 |
| 请求报连接失败 | 先手动 `qwenapi doctor` / `qwenapi serve`，确认 8317 正常；再看 Magpie 日志里的 `[qwenapi]` 行。 |
| 启动报 `qwenapi CLI was not found` | 设置 `cliPath` option 或 `QWENAPI_CLI=D:\qwenapi\dist\cli.js`。 |
| 启动报 `node` 找不到 | 设置 `QWENAPI_NODE=C:\Program Files\nodejs\node.exe`。 |
| API key 401 | 如果设置了 `apiKey` option，插件的 health/models 请求会带同一个 key；检查 qwenapi 是否是用同一个 key 启动的。 |
| 9229 被占用 | qwenapi 需要千问 agent host 的 Node inspector；关闭其他 9229 调试器，或重启千问 App。 |

## 安全与合规

- qwenapi 只监听回环地址；不要改成 `0.0.0.0`。
- 插件不读取/不保存千问 cookie；登录态由千问桌面端的原生网络栈使用。
- 使用订阅额度于 Magpie 可能违反千问服务条款；仅建议个人本机、自己账号使用。
- 千问 App 更新可能改变 Quantum 接口；`qwenapi doctor` 是最快的检查方式。
