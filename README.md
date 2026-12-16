# dsh-pill-usage

[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-0.2.3%2B%20%7C%200.3-0f1115)](https://github.com/deepseek-ai/deepseek-harness)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)

[English](#english) · [简体中文](#中文)

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) bundle that puts today's
DeepSeek-provider token usage, the DeepSeek wallet balance, and a budget bar into a capsule at the
**sidebar foot, directly above the signed-in account row**. Hover or click the capsule for a
**seven-day panel** with per-day tokens, estimated spend, and a direct link to the DeepSeek usage
console.

<img src="docs/images/panel-light-zh.png" alt="Usage capsule above the account row with its seven-day popover open, light theme" width="760">

<sub>Preview rendered from the plugin's own stylesheet; values are illustrative. Light theme, Chinese UI.</sub>

## English

### Why

DeepSeek Harness already records provider-reported token usage per Session, and the account service
exposes the prepaid wallet balance. Neither is visible while you work. This bundle turns the local
Session logs of DSH's first-party DeepSeek providers (`deepseek-account` and `deepseek-official`)
into a seven-day DeepSeek usage and spending view — excluding OpenCode Go and any other provider —
without uploading Session content or changing any Session.

### Features

- **At-a-glance capsule** — today's DeepSeek token total (first-party providers only), wallet balance,
  a thin budget bar, and the used percentage. The bar turns amber at 70% and red at 90%.
- **Seven-day popover** — a per-day token bar chart, per-day estimated spend, and the week's totals.
  Today is highlighted; yesterday and the current range are labeled.
- **OpenCode Go tab** — a two-segment switch at the top of the popover flips to OpenCode Go: the 5-hour
  rolling meter is the hero (percentage, bar, reset countdown), with weekly and monthly rows below. The
  collapsed capsule follows the selected tab and remembers it.
- **Console link** — opens the signed-in account's DeepSeek usage page in a new tab.
- **Hover with intent** — opens after 300 ms, so moving the pointer past the footer does not flash the
  panel. Click to pin it. Outside click, Escape, or leaving the panel closes it.
- **Native to the UI** — every color, border, and shadow is a host `--dsw-*` theme token, so light,
  dark, and future themes work without extra CSS. The collapsed rail shows a 36 px progress ring.
- **Bilingual** — Chinese and English strings follow the host locale.
- **Local-first** — DeepSeek usage is folded from local Session logs plus live `session/event`
  updates and is restricted to the first-party DeepSeek providers; usage from OpenCode Go and other
  providers is ignored. Only the wallet balance and the console URL are read from the account
  service. The Go tab requests the OpenCode usage endpoint with the key from an environment-shaped
  DSH credential reference; Session content is never uploaded.

### Screenshots

<img src="docs/images/panel-dark-en.png" alt="Seven-day usage popover in the dark theme, English UI" width="760">

<sub>Dark theme, English UI. The popover is portaled above the capsule so the sidebar cannot clip it.</sub>

### Install

Requires DeepSeek Harness `^0.2.3-alpha.2 || ^0.3.0-rc.1` (tested on 0.3.0-rc.3; Desktop or any Web
profile with the account service), and a signed-in DeepSeek account for the balance and console link.
First-party DeepSeek token usage still appears when signed out. The OpenCode Go tab is optional and needs an
`OPENCODE_GO_API_KEY` credential reference (see [Configuration](#configuration)).

**From GitHub — Desktop**

1. Open **Plugins → Add plugin**.
2. Enter the repository address: `https://github.com/espREssOOOHHH/dsh-pill-usage`.
3. Choose **Install**, enable the **Usage and budget pill** bundle, then reload the page (⌘R / Ctrl+R).

**From a local clone**

```bash
git clone https://github.com/espREssOOOHHH/dsh-pill-usage.git
```

Use **Plugins → Add plugin → local directory path** and pick the clone. For a CLI-managed profile, add
the package and the bundle row instead:

```jsonc
// ~/.dsh/profiles/<name>/package.json
{
  "dependencies": {
    "@local/dsh-usage-pill": "file:/absolute/path/to/dsh-pill-usage"
  },
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@local/dsh-usage-pill"]
    }
  }
}
```

Then restart the profile. On Desktop the profile is `desktop`; use the Desktop-installed command or the
Plugins page rather than the npm CLI.

### Usage

The capsule sits between the **Plugins** row and the account row:

```
今日  18.5M · ¥45.20
▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░
已用 55%        预算 ¥100.00
```

- **今日 / Today** — DeepSeek tokens used since local midnight by the first-party providers
  (`deepseek-account` or `deepseek-official`): input + output + cache reads + cache writes. Hover the
  capsule for the exact split. Sessions routed to OpenCode Go or another provider do not contribute.
- **Balance** — the prepaid DeepSeek wallet in the configured currency.
- **Progress bar** — compares the balance with your self-set `budget`; it is **not** a platform token
  quota. The caption reads 预算 / Budget for that reason.
- **Popover** — hover for 300 ms or click. Each row shows the local date, a relative token bar, the
  exact token count, and the estimated cost. The footer shows the balance and the console link.
- **OpenCode Go tab** — the **DeepSeek ｜ OpenCode Go** switch at the top of the popover changes the
  source. The 5-hour rolling meter is the hero: a large percentage, a bar, and a reset countdown; the
  weekly and monthly meters sit below it. The capsule follows the selected source and remembers the
  choice in `localStorage`; the collapsed rail's ring uses the 5-hour percentage.

Keyboard: Tab to the capsule, Enter/Space to open, Escape to close. Focus returns to the capsule when
the panel closes and focus was inside it. While the popover is open, Tab reaches the selected segment
of the source switch and Left/Right move between DeepSeek and OpenCode Go.

### Configuration

Set these on the bundle row in the profile patch; all fields are optional.

```yaml
- id: dsh-usage-pill
  name: '@local/dsh-usage-pill'
  config:
    budget: 100        # self-set budget for the bar, in `currency`
    currency: CNY      # CNY or USD
    refreshSeconds: 60 # capsule poll interval, clamped to 15–600
    prices:            # off-peak, per million tokens, in `currency`
      input: 1         #   cache-miss input
      output: 4
      cacheRead: 0.02  #   cache-hit input
      cacheWrite: 1
    peakMultiplier: 2  # peak-hour multiplier (DeepSeek list price: 2)
    opencodeGo:        # all fields optional; defaults shown
      apiKeyEnv: OPENCODE_GO_API_KEY  # DSH credential reference, never the secret itself
      # authFile: ~/.local/share/opencode/auth.json  # extra OpenCode CLI fallback
      # usageUrl: https://opencode.ai/inference/go/v1/usage
```

The Go key is an environment-shaped DSH credential reference. Put
`OPENCODE_GO_API_KEY=...` in your launch environment, the project `.env`, or `$DSH_HOME/.env` (or
save it in DSH's credential store); `apiKeyEnv` only names that reference. The Host reads the value
through `ctx.credentials.resolve` on every request, so rotating it takes effect without a restart, and
the value never reaches the browser. With the default reference name, the same entry serves the DSH
provider and this capsule. For people who run the OpenCode CLI beside DSH, both are additionally tried:
`OPENCODE_AUTH_CONTENT` and `authFile` (`opencode-go`, then `opencode`).

The Go meters come from `GET https://opencode.ai/inference/go/v1/usage` (`rolling` is the 5-hour
window). The Host reads them at most once a minute (fifteen seconds after a failure) and never exposes
the key to the browser; a missing key shows "not configured", a 401 shows "invalid key", and a 403
shows the server's explanation.

Defaults follow the official `deepseek-flash` off-peak list price:
CNY `1 / 4 / 0.02 / 1`, USD `0.15 / 0.6 / 0.003 / 0.15` per million tokens
([pricing page](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)). Override `prices` for
`deepseek-v4-pro` or a plan with different rates. Set a price to `0` to stop estimating that bucket.

Peak hours are Beijing time, Monday–Friday 09:00–12:00 and 14:00–18:00; weekends are off-peak.
Chinese public holidays are not modeled, so a holiday weekday is estimated at the peak rate.

The bar is hidden — and the balance still shown — when `budget` is `0`, the wallet currency does not
match `currency`, or no wallet is available.

### How the numbers are produced

| Value | Source |
|---|---|
| Today and per-day tokens | Only steps served by DSH's first-party DeepSeek providers — `deepseek-account` (signed-in account) or `deepseek-official` (API key) — are counted. Sessions are discovered through `sessionController.list()`, read from the live Session store or `sessionQuery.readSession()`, and then kept current by live `session/event` updates. The provider comes from `request/header`, `request/context`, or an assistant message's `source.provider`; streamed `assistant/attempt` samples use the latest route in that Session. Provider-reported `usage` is folded like the host `tokenUsage` projection: a newer sample for a step replaces the older one, and a retry keeps the previous attempt and adds the replacement. |
| Wallet balance | `deepseekAccount.getBalance()` — the same prepaid wallet the Account settings page reads. |
| Console link | `deepseekAccount.getState().links.usageUrl`. |
| Estimated spend | Configured per-million-token prices applied to input, output, cache-read, and cache-write buckets, times `peakMultiplier` during peak hours. This is an estimate, **not** a platform invoice. |
| OpenCode Go meters | `GET https://opencode.ai/inference/go/v1/usage` with the resolved Go key: `rolling` (5 hours), `weekly`, and `monthly`; each carries `status`, `percent`, and `resetsAt`. |

The browser calls two same-origin, owner-authenticated routes registered by the Host half:
`GET /dsh-usage-pill/state` for the DeepSeek ledger and `GET /dsh-usage-pill/opencode-go` for the Go
meters. Non-owner requests get `403`; non-GET requests get `405`. No Session content leaves the machine,
and no Session is resumed or modified.

### Limits

- **Local calendar.** Days start at local midnight on the Host machine, so they match the browser's
  calendar on a normal Desktop install.
- **DeepSeek official providers only.** The DeepSeek tab counts `deepseek-account` and
  `deepseek-official` sessions; OpenCode Go and custom-provider sessions are excluded even when their
  model id contains `deepseek`. A Session may switch providers between steps, and each step follows
  the provider that served it. OpenCode Go usage is shown as its quota meters on the Go tab, not as
  DeepSeek tokens.
- **First load.** The initial request rebuilds the seven-day ledger from Session logs once; a very
  large history makes the first popover a little slower. Live events keep it current afterwards.
- **Not a quota.** The DeepSeek account API exposes wallet balances, not a token quota or invoice
  breakdown. The percent and the cost are derived from your budget and prices.
- **Placement.** The shipped account launcher is one owner-rendered button, so the capsule cannot be
  appended inside it. It uses `sidebar.footer.action`, the last free slot directly above the account
  row. That slot shares a nowrap row with the shipped Plugins entry, so the capsule's stylesheet stacks
  the row into a column.
- **Signed out or offline.** The capsule shows 未登录 / Signed out or 暂不可用 / Unavailable for the
  account parts and keeps the first-party DeepSeek token counts. A failed refresh keeps the last
  result and marks it stale.
- **OpenCode Go.** Its limits are maintained by OpenCode, not DSH; the tab shows the meter snapshot from
  the API, which may trail an in-flight request. A missing key shows 未配置 / Not set up, a 401 shows
  密钥无效 / Invalid key, and a 403 shows the server's explanation. The key stays on the Host.
- **Forked Sessions.** Events inherited from a parent Session are not counted again in the child.
- **Uninstall.** Removing the bundle removes the capsule, the popover, and the route.

### Development

The plugin is plain JavaScript with no build step:

- `index.js` — the Host half: the seven-day ledger, live folding, balance/link caches, the two HTTP
  routes, and the OpenCode Go credential-reference lookup.
- `client.js` — the browser half: the lazy client module, the capsule, the source switch, and the
  portaled popover.
- `cordis.patch.yml` — the bundle's row and default configuration.
- `docs/DESIGN.md` — API research and design rationale.

```bash
node --check index.js
node --check client.js
```

The screenshots in this README were rendered from `client.js`'s stylesheet with illustrative data;
they are previews, not captures of a running session.

### License

[GPL-3.0](LICENSE).

---

## 中文

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件：在左侧栏底部、登录账号行
的正上方加入一个胶囊，显示**今日 DeepSeek 官方 provider 的 token 用量、DeepSeek 钱包余额，以及
自设预算的进度条**。悬停或点击胶囊会弹出**近 7 天面板**：每天用多少 token、估算消费多少，并附上
直接打开 DeepSeek 用量后台的链接。

<img src="docs/images/panel-light-zh.png" alt="侧栏底部的用量胶囊与近 7 天弹窗（浅色主题）" width="760">

<sub>预览图使用插件自身的样式表渲染，数据仅作示意；浅色主题、中文界面。</sub>

### 为什么做这个

DeepSeek Harness 已经按会话记录服务商返回的 token 用量，账户服务也提供钱包余额，但工作时都看不到。
这个插件把两者放到侧栏一瞥可见的位置，并把本机会话日志中 **DeepSeek 第一方 provider**
（`deepseek-account` 与 `deepseek-official`）的用量汇总成近 7 天视图——OpenCode Go 及其他 provider
不计入——不上传任何会话内容，也不改动任何会话。

### 功能

- **一瞥即见** — 今日 DeepSeek 官方 provider 的 token 总量、钱包余额、细进度条和使用百分比；
  进度条到 70% 变琥珀色、90% 变红。
- **近 7 天弹窗** — 每天一条 token 横向条形图、当天估算消费，以及一周合计。今天高亮，昨天与日期
  区间有明确标注。
- **OpenCode Go 页签** — 弹窗顶部的 **DeepSeek ｜ OpenCode Go** 开关切换来源：5 小时滚动窗口作为主视觉
  （百分比、进度条、重置倒计时），下方是本周与本月两行。胶囊跟随所选来源，并把选择记在 `localStorage`；
  折叠导航栏的圆环也使用 5 小时百分比。
- **用量后台链接** — 新标签页打开当前账号的 DeepSeek 用量页面。
- **克制的悬停** — 停留 300ms 才打开，鼠标扫过侧栏底部不会闪出面板；点击可固定。点击外部、按
  Escape 或移出面板即关闭。
- **贴合原生界面** — 颜色、边框、阴影全部使用宿主 `--dsw-*` 主题 token，浅色、深色及未来主题无需
  额外 CSS；侧栏收起时显示 36px 的进度环。
- **中英双语** — 跟随宿主语言。
- **本地优先** — DeepSeek 用量来自本机会话日志加实时 `session/event` 更新，且只统计第一方
  DeepSeek provider，OpenCode Go 等其他 provider 的用量会被忽略；只向账户服务读取余额和后台链接。
  Go 页签会用环境变量风格的 DSH 凭据引用，向 OpenCode 用量接口请求额度；会话内容不会上传。

### 安装

需要 DeepSeek Harness `^0.2.3-alpha.2 || ^0.3.0-rc.1`（已在 0.3.0-rc.3 上验证；Desktop 或带账户
服务的 Web profile），并登录 DeepSeek 账号以显示余额与后台链接；未登录时仍显示 DeepSeek 官方
provider 的本地 token 用量。
OpenCode Go 页签为可选项，需要 `OPENCODE_GO_API_KEY` 凭据引用（见[配置](#配置)）。

**从 GitHub 安装（Desktop）**

1. 打开 **Plugins → Add plugin**。
2. 填入仓库地址：`https://github.com/espREssOOOHHH/dsh-pill-usage`。
3. 点击 **Install**，启用 **用量与预算胶囊**，然后刷新页面（⌘R / Ctrl+R）。

**从本地克隆安装**

```bash
git clone https://github.com/espREssOOOHHH/dsh-pill-usage.git
```

在 **Plugins → Add plugin → 本地目录路径** 中选择克隆下来的目录。CLI 管理的 profile 也可以直接写
依赖与 bundle 列表：

```jsonc
// ~/.dsh/profiles/<name>/package.json
{
  "dependencies": {
    "@local/dsh-usage-pill": "file:/绝对路径/dsh-pill-usage"
  },
  "dsh": {
    "profile": {
      "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@local/dsh-usage-pill"]
    }
  }
}
```

然后重启该 profile。Desktop 的 profile 名为 `desktop`，请使用 Desktop 自带的命令或 Plugins 页面，
不要用 npm 全局 CLI 修改它。

### 使用

胶囊位于 **Plugins** 行与账号行之间：

- **今日** — 本地零点以来由 DeepSeek 官方 provider（`deepseek-account` 或 `deepseek-official`）
  服务的 token 用量：输入 + 输出 + 缓存读取 + 缓存写入。悬停胶囊可看精确拆分。走 OpenCode Go
  或其他 provider 的会话不计入。
- **余额** — 配置币种下的 DeepSeek 预付钱包余额。
- **进度条** — 用余额与你设置的 `budget` 比较，**不是**平台的 token 配额；所以文案写作「预算」。
- **弹窗** — 悬停 300ms 或点击打开；每行显示日期、相对 token 条形图、精确 token 数与估算消费。
  底部是余额和「DeepSeek 用量后台 ↗」链接。
- **OpenCode Go 页签** — 弹窗顶部的来源开关切到 OpenCode Go 后，5 小时滚动窗口是主视觉，下面是本周与本月；
  底部有状态点与「OpenCode 控制台 ↗」链接。

键盘：Tab 聚焦胶囊，Enter/空格打开，Escape 关闭；关闭时若焦点在面板内会还给胶囊。弹窗打开时，Tab 可到
来源开关的当前选中段，左右方向键在 DeepSeek 与 OpenCode Go 之间切换。

### 配置

在 profile patch 的 bundle 行上配置，全部可选：

```yaml
- id: dsh-usage-pill
  name: '@local/dsh-usage-pill'
  config:
    budget: 100        # 进度条使用的自设预算，单位为 currency
    currency: CNY      # CNY 或 USD
    refreshSeconds: 60 # 轮询间隔，限制在 15–600 秒
    prices:            # 闲时单价，单位：currency / 百万 token
      input: 1         #   未命中缓存的输入
      output: 4
      cacheRead: 0.02  #   命中缓存的输入
      cacheWrite: 1
    peakMultiplier: 2  # 高峰时段倍率（DeepSeek 官方为 2）
    opencodeGo:        # 字段全部可选，下面为默认值
      apiKeyEnv: OPENCODE_GO_API_KEY  # DSH 凭据引用名，不是密钥本身
      # authFile: ~/.local/share/opencode/auth.json  # OpenCode CLI 的额外回退
      # usageUrl: https://opencode.ai/inference/go/v1/usage
```

Go 密钥通过环境变量风格的 DSH 凭据引用读取：把 `OPENCODE_GO_API_KEY=...` 放进启动环境、项目的
`.env` 或 `$DSH_HOME/.env`（或存进 DSH 凭据库），`apiKeyEnv` 只写这个引用名。Host 每次请求都会通过
`ctx.credentials.resolve` 解析，因此轮换密钥无需重启，密钥也不会下发到浏览器。使用默认引用名时，DSH
的 LLM provider 与这个胶囊共用同一份凭据。若本机同时使用 OpenCode CLI，还会额外尝试
`OPENCODE_AUTH_CONTENT` 与 `authFile`（先 `opencode-go`，再 `opencode`）。

Go 用量来自 `GET https://opencode.ai/inference/go/v1/usage`（`rolling` 即 5 小时窗口）。Host 端最多
每分钟读取一次（失败后 15 秒），密钥不会下发到浏览器；缺少密钥显示「尚未配置」，401 显示「密钥无效」，403
显示服务端给出的原因。

默认值采用官方 `deepseek-flash` 闲时价格：人民币 `1 / 4 / 0.02 / 1`，美元
`0.15 / 0.6 / 0.003 / 0.15`（每百万 token，见
[官方价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)）。使用
`deepseek-v4-pro` 或不同套餐时请覆盖 `prices`。把某一项设为 `0` 可停止估算该类 token。

高峰时段为北京时间周一至周五 09:00–12:00、14:00–18:00，周末为闲时；未建模中国法定节假日，因此
节假日的工作日会按高峰价估算。

当 `budget` 为 `0`、钱包币种与 `currency` 不匹配或没有钱包时，进度条隐藏，余额仍会显示。

### 数据口径

| 数值 | 来源 |
|---|---|
| 今日 / 每日 token | 只统计由 DeepSeek 第一方 provider（`deepseek-account` 账号登录或 `deepseek-official` API Key）服务的步骤。会话通过 `sessionController.list()` 发现，从实时会话存储或 `sessionQuery.readSession()` 读取，再由实时 `session/event` 保持更新。provider 取自 `request/header`、`request/context` 或助手消息的 `source.provider`；流式的 `assistant/attempt` 样本沿用该会话最近一次请求的 provider。服务商返回的 `usage` 按宿主 `tokenUsage` 的方式折叠：同一步骤的新样本替换旧样本，重试保留上一次并累加新请求。 |
| 钱包余额 | `deepseekAccount.getBalance()`，与「设置 → 账户」读取的是同一个预付钱包。 |
| 后台链接 | `deepseekAccount.getState().links.usageUrl`。 |
| 估算消费 | 按配置的百万 token 单价乘以输入、输出、缓存读取、缓存写入用量，高峰时段再乘 `peakMultiplier`。这是估算，**不是**平台账单。 |
| OpenCode Go 用量 | 用解析出的 Go 密钥请求 `GET https://opencode.ai/inference/go/v1/usage`：`rolling`（5 小时）、`weekly`、`monthly`，各自带 `status`、`percent`、`resetsAt`。 |

浏览器调用 Host 端注册的两个同源、仅 owner 可访问的路由：DeepSeek 账本
`GET /dsh-usage-pill/state` 与 Go 用量 `GET /dsh-usage-pill/opencode-go`。非 owner 返回 `403`，非 GET
返回 `405`。会话内容不会离开本机，也不会恢复或修改任何会话。

### 限制

- **本地日历** — 以 Host 机器的本地零点划分，正常 Desktop 安装下与浏览器日历一致。
- **只统计 DeepSeek 官方 provider** — DeepSeek 页签只计入 `deepseek-account` 与 `deepseek-official`；
  OpenCode Go 或自定义 provider 的会话不计入，即使模型 id 里含有 `deepseek`。同一会话在不同步骤之间
  切换 provider 时，每个步骤按其实际 provider 归属。OpenCode Go 的用量只在 Go 页签以额度 meter 显示，
  不会算作 DeepSeek token。
- **首次加载** — 第一次请求会从会话日志重建近 7 天账本，历史很大时首个弹窗稍慢；之后靠实时事件保持更新。
- **不是配额** — DeepSeek 账户接口只提供钱包余额，没有 token 配额或账单明细；百分比和消费都由预算与单价推导。
- **位置** — 官方账号入口是一个整体按钮，无法在内部追加内容，因此使用账号行正上方的
  `sidebar.footer.action` 槽位；该槽位与官方 Plugins 行共享一个不换行的 flex 行，所以插件样式把该行改为纵向排列。
- **未登录或离线** — 账户相关区域显示「未登录」或「暂不可用」，DeepSeek 官方 provider 的本地 token
  照常显示；刷新失败时保留上次结果并标记为过期。
- **OpenCode Go** — 限额由 OpenCode 维护，不是 DSH；页签显示接口返回的额度快照，可能略滞后于正在进行中的请求。
  缺少密钥显示「未配置」，401 显示「密钥无效」，403 显示服务端给出的原因；密钥始终留在 Host。
- **分叉会话** — 从父会话继承的事件不会在子会话中重复计数。
- **卸载** — 移除 bundle 会同时移除胶囊、弹窗和路由。

### 开发

插件是纯 JavaScript，无构建步骤：

- `index.js` — Host 端：七日账本、实时折叠、余额/链接缓存、两条 HTTP 路由，以及 OpenCode Go 的凭据引用解析。
- `client.js` — 浏览器端：懒加载客户端模块、胶囊、来源开关、portal 弹窗。
- `cordis.patch.yml` — bundle 行与默认配置。
- `docs/DESIGN.md` — API 调研与设计说明。

```bash
node --check index.js
node --check client.js
```

README 中的截图由 `client.js` 的样式表渲染，数据仅作示意，不是真实会话的屏幕截图。

### 许可

[GPL-3.0](LICENSE)。
