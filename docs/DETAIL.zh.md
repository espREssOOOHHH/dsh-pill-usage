![侧栏底部账号行上方的用量胶囊与近 7 天弹窗](preview.svg)

# 用量与预算胶囊

胶囊位于侧栏底部、账号行正上方，显示今日 token 用量、DeepSeek 钱包余额与预算进度条；悬停或点击打开用量弹窗。弹窗顶部的双段开关可在 **DeepSeek** 与 **OpenCode Go** 之间切换来源。

## 一眼看懂的两种来源

- **DeepSeek** — 胶囊显示今日由 DeepSeek 官方 provider 服务的 token 与钱包余额；弹窗是近 7 天每日 token、估算消费与 DeepSeek 用量后台链接。只统计 DSH 第一方 DeepSeek provider（`deepseek-account` 与 `deepseek-official`）服务的步骤；OpenCode Go 或自定义 provider 的用量不计入。
- **OpenCode Go** — 5 小时滚动窗口作为主视觉（百分比、进度条、重置倒计时），下面两行是本周与本月，底部有 OpenCode 控制台链接。
- 胶囊跟随所选来源并记住选择；折叠导航栏的 36px 圆环也显示同一来源的进度。
- 70% 变琥珀色、90% 变红色。DeepSeek 的条以自设 `budget` 为分母，**不是**平台配额。

## 安装与启用

```
Plugins → Add plugin → https://github.com/espREssOOOHHH/dsh-pill-usage
```

启用 **用量与预算胶囊** 后刷新页面。本地克隆用 **Add plugin → 本地目录路径**；CLI 管理的 profile 可按下文 README 写入依赖与 bundle 行。需要 DeepSeek Harness `^0.2.3-alpha.2 || ^0.3.0-rc.1`。余额与后台链接需要登录 DeepSeek 账号；未登录时第一方 DeepSeek provider 的本地 token 用量照常显示。

## OpenCode Go 密钥

Go 页签通过 DSH **凭据引用**读取密钥——它是环境变量形状的名字，插件配置里只写引用名，绝不写密钥本身。默认引用名是 `OPENCODE_GO_API_KEY`：

```sh
export OPENCODE_GO_API_KEY=oc_sk_...   # 启动环境
# 或写进 <项目>/.env 或 $DSH_HOME/.env
```

DSH 凭据存储按以下顺序解析：`.credentials.yaml` 中的 refs ＞ 启动环境 ＞ 项目 `.env` ＞ `$DSH_HOME/.env`。默认引用名与 DSH LLM provider 使用的是同一个，因此一份凭据两边通用。`opencodeGo.apiKeyEnv` 只指定引用名。Host 每次请求都会重新解析，所以保存或轮换凭据后无需重启插件或修改 profile；新值会使 60 秒的用量缓存立即失效。

若本机同时使用 OpenCode CLI，Host 还会回退尝试 `OPENCODE_AUTH_CONTENT` 与 `~/.local/share/opencode/auth.json`（先 `opencode-go`，再 `opencode`）。可用 `opencodeGo.authFile` 指定其他 auth 文件。密钥只在 Host 内使用，不会出现在响应里，也不写日志。

## 配置

全部字段可选，写在 profile patch 的 bundle 行下（bundle 自带的 `cordis.patch.yml` 注释里也有同样形状）：

```yaml
- id: dsh-usage-pill
  name: '@local/dsh-usage-pill'
  config:
    budget: 100        # DeepSeek 进度条的自设预算，单位 currency
    currency: CNY      # CNY 或 USD
    refreshSeconds: 60 # 胶囊轮询间隔，限制在 15–600 秒
    peakMultiplier: 2
    opencodeGo:
      apiKeyEnv: OPENCODE_GO_API_KEY
      # authFile: ~/.local/share/opencode/auth.json
      # usageUrl: https://opencode.ai/inference/go/v1/usage
```

`prices` 可覆盖百万 token 的估算单价（`input`、`output`、`cacheRead`、`cacheWrite`），默认按当前币种的 DeepSeek Flash 闲时价。

## 数据怎么来

- **DeepSeek 账本** — 从本机会话日志与实时 `session/event` 汇总近 7 天，只统计第一方 DeepSeek provider `deepseek-account` 与 `deepseek-official` 服务的步骤；带 provider 的 `request/header`、`request/context`、`assistant/message` 事件确定归属，流式 attempt 沿用该会话最近一次请求的 provider。OpenCode Go 等其他 provider 不计入，即使模型 id 含有 `deepseek`。余额与后台链接来自 `deepseekAccount`。
- **OpenCode Go** — 用解析出的密钥请求 `GET https://opencode.ai/inference/go/v1/usage`，返回 `rolling`（5 小时）、`weekly`、`monthly` 三个 meter，各带 `status`、`percent`、`resetsAt`；成功结果缓存 60 秒，失败缓存 15 秒。
- 浏览器调用两个同源、仅 owner 可访问的 Host 路由：`GET /dsh-usage-pill/state` 与 `GET /dsh-usage-pill/opencode-go`。非 owner 返回 `403`，非 GET 返回 `405`；不上传任何会话内容。

## 常见状态

| 状态 | 显示 |
|---|---|
| 凭据引用中没有密钥 | 未配置 / Not set up，并提示设置 `OPENCODE_GO_API_KEY` |
| OpenCode 返回 401 | 密钥无效 / Invalid key |
| OpenCode 返回 403 | 此密钥未开通 Go / Go is not active for this key，并附服务端原因 |
| 成功读取后刷新失败 | 保留上次数值并标记过期 |
| DeepSeek 未登录或离线 | 账户部分显示未登录/暂不可用；第一方 DeepSeek provider 的本地 token 照常显示 |

Go 的限额由 OpenCode 维护，不是 DSH；meter 可能略滞后于正在进行中的请求。`budget` 百分比只是 DSH 内的显示选择，不会改变服务商限额。

## 开发

`index.js` 是 Host 端（账本、折叠、账户缓存、两条路由、Go 凭据解析）；`client.js` 是浏览器端（胶囊、来源开关、portal 弹窗）；`cordis.patch.yml` 是 bundle 行与默认配置；`docs/DESIGN.md` 记录 API 调研与设计取舍。修改后运行 `node --check index.js` 与 `node --check client.js`。

许可：GPL-3.0。
