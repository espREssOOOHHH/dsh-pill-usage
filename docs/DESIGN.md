# 设计调研：侧栏底部「用量与预算」胶囊

本文记录最初在 DSH 0.2.3-alpha.2（Desktop，profile `desktop`）上实现该插件前的调研结论与设计取舍；0.1.1 已适配 DSH 0.3，并验证到 `0.3.0-rc.3`；0.2.1 修复了 DeepSeek 账本的 provider 归属，详见第 14 节。

## 1. 结论

- **位置**：注册到 `sidebar.footer.action`（list slot，`order: 10`）。它由 `ui-sidebar` 的 `SidebarRoot` 渲染在 `settingsArea` 正上方；`settingsArea` 内的 `settings.launcher` 正是显示登录名的账号行。因此胶囊会紧贴账号名上方，是「不改动宿主 UI 的前提下最靠近登录名」的位置。
- **数据**：Host 端把「今日 + 近 7 天 token」「钱包余额」「估算消费」「DeepSeek 后台链接」合成一个只读 JSON，通过同源路由 `GET /dsh-usage-pill/state` 提供给浏览器端。token 与消费只统计 DSH 第一方 DeepSeek provider（`deepseek-account`、`deepseek-official`）服务的步骤；其他 provider 不计入。
- **弹窗**：悬停或点击胶囊，在胶囊上方弹出一个 portal 到 `document.body` 的 7 天面板：每天一行，显示日期、token 横向条形图、token 数、估算消费；顶部是 7 天合计，底部是余额和「DeepSeek 用量后台 ↗」链接。
- **额度进度条**：DeepSeek 账户 API 只暴露钱包余额（CNY/USD 金额），没有 token 配额，也没有账单明细。因此进度条的分母是**插件配置中自设的预算 `budget`**，已用额 = max(0, 预算 − 余额)；消费是按 `prices` 单价对 token 桶的**估算**，界面明确标注「估算消费 / 非平台账单」。

## 2. 运行版本与发布约束

| 事实 | 值 |
|---|---|
| 运行版本 | `0.3.0-rc.3`（0.2.0 起验证，0.2.1 修复归属；最初为 `0.2.3-alpha.2`） |
| 安装形态 | Desktop（`app.asar`），profile 目录 `/Users/lhuna/.dsh/profiles/desktop` |
| 版本声明 | `engines.dsh: "^0.2.3-alpha.2 || ^0.3.0-rc.1"` |
| 客户端平台 | `dsh.client.platform: "web"`（Desktop 的 Web GUI） |

## 3. Slot 调研

`cordis_inspect` Client `Slots.listSubTree` 的实测结果（节选）：

| Slot | 基数 | 现状 | 结论 |
|---|---|---|---|
| `sidebar.settings` | single | 被 `ui-settings-general` 占用，声明 notice / launcher / trigger | 替换会丢掉整个 Settings 区，不可用 |
| `settings.launcher` | single | 被 `ui-settings-account` 占用：头像 + 登录名按钮，点击打开账户菜单（Settings / 反馈 / 退出登录） | 直接替换会**丢失账户菜单**，属于 `shadows-shipped-ui`，不可接受 |
| `settings.notice` | single | 被账户通知（额度不足提示等）占用 | 替换会破坏额度告警，不可用 |
| `settings.launcher.notifications` | single | 由通知占用者自己渲染 | 同上 |
| `sidebar.footer.action` | list | 与内置的 Plugins 入口共用一行（`display:flex`，内置项 `width:100%`） | ✅ 采用。slot 内容被包在 `div[data-slot='sidebar.footer.action']`（`display:contents`）中，胶囊样式通过 `:has()` 定位其 flex 父级并改为纵向排列，使 Plugins 行和胶囊各占满宽；胶囊仍紧贴 `settingsArea`（账号行）上方 |

布局依据：`ui-sidebar/src/client/SidebarRoot.tsx` 的 `footArea` 先渲染 `footerActions`（`sidebar.footer.action`），再渲染 `settingsArea`（`sidebar.settings`）；`ui-settings-general/src/client/SettingsRoot.tsx` 在 `settingsArea` 内先渲染 `settings.notice`，再渲染 `settings.launcher`（登录名）与连接状态。

slot 渲染器会在每个 slot 外再包一层 `div[data-slot="<key>"]`（`display:contents`）；自 0.2.3-alpha.2 起，list slot 的每个 winner 还会多一层 `[data-slot-item]`（同样是 `display:contents`）。因此胶囊的 `:has()` 选择器写成 `div:has(> [data-slot='sidebar.footer.action'] .dsh-usage-pill-root)`，用后代匹配兼容有无 `[data-slot-item]` 的两种结构，并命中真正的 flex 父级。

折叠为 56px 导航栏时，胶囊改为 36px 的环形进度按钮（`title` / `aria-label` 带完整数值），点击同样弹出 7 天面板。

## 4. 数据源调研

| 需求 | 候选 API | 结论 |
|---|---|---|
| 按天 token | 内置没有「按天累计」的服务 | 自行从会话事件汇总；只计第一方 DeepSeek provider 的样本 |
| 每会话 token | `tokenUsage` 投影（`@deepseek-ai/dsh-token-meter`），view 为 `{uncachedInputTokens, outputTokens, cacheReadTokens, cacheWriteTokens}` | 只有**整会话**总量，不能拆天；用于对齐折叠语义 |
| 会话清单 | Host `sessionController.list({}, signal)` → `SessionSummary[]`，含 `updatedAt` | 用来挑出「近 7 天活跃」的会话 |
| 会话日志 | `sessionQuery.readSession(id)` → `{session, events, inheritedEventCount}`；`assistant/message`/`assistant/attempt` 带 `usage` 和事件时间 | 回溯近 7 天用量 |
| 实时事件 | `session/event(session, event)`（post-commit emit） | 插件运行期间增量累计 |
| 账户余额 | `deepseekAccount.getBalance(AccountClientMetadata)` → `{status:'ready', value: AccountWallet[], bonusWallets: AccountWallet[]} | {status:'failed'} | null` | 与「设置 → 账户」页同源；`null` = 未登录 |
| 后台链接 | `deepseekAccount.getState()` → `AccountView.links`：`usageUrl` / `topUpUrl` | 面板中的「DeepSeek 用量后台 ↗」直接使用 `usageUrl` |
| token 配额 / 账单 | 无。`get_user_summary` 只解析 `normal_wallets` / `bonus_wallets` | 进度条用自设预算；消费用单价估算 |

### 关键语义（与 `tokenUsage` 投影对齐）

`dsh-token-meter/src/usage-projection.ts` 的规则：

1. 每个 `(turn, step)` 保留**最后一次** usage 样本；新样本替换旧样本（`addReplacing`）。
2. `llm/retry-started` 清空该 step 的「最后样本」槽，使重试后的新样本**累加**而不是替换。
3. 同一步内 `assistant/attempt` 与随后 `assistant/message` 都带 usage 时，最终只计 message 的样本。

本插件按同样规则折叠，但把每次样本记到**样本事件所在的本地日期**：

- 7 天的 `days` 是 `Map<'YYYY-MM-DD', buckets>`。
- 每会话的 `counted` 记录该 step 当前计入的 `{buckets, dayKey}`；替换时从旧日减、往新日加，因此跨天完成的一步只会在最终样本所在日计一次。
- 重试时冻结旧样本（保留在旧日），新 attempt 另计。
- 窗口外的样本只用于替换判断，不进入总量。

## 5. 架构与传输

```
┌──────────── Browser (client.js) ─────────────┐
│ sidebar.footer.action                        │
│   ├─ 胶囊：今日 token / 余额 / 预算条         │
│   └─ 悬停/点击 → portal 到 body 的 7 天面板   │
│        poll GET /dsh-usage-pill/state (60s)  │
│        + 打开时立即刷新                       │
└───────────────────┬──────────────────────────┘
                    │ same-origin fetch, auth required (Cookie)
┌───────────────────▼───── Host (index.js) ────┐
│ webServer.register({ auth:'required' })      │
│   owner principal check                      │
│ days: 启动/跨天时 sessionController.list      │
│       + readSession / live snapshotEvents    │
│       + session/event 实时 fold（7 天窗口）   │
│ cost: prices × token buckets                 │
│ balance: deepseekAccount.getBalance (60s缓存) │
│ links:   deepseekAccount.getState (5min缓存)  │
└──────────────────────────────────────────────┘
```

### 为什么不用其他传输

| 方案 | 问题 |
|---|---|
| 自定义 Typert `@Remote` 服务 | 需要代码生成器产出 host/client artifact，手写 bundle 无法提供 |
| 客户端直接读 `ctx.remote.account` | 需要生成客户端 artifact 与 `AccountClientMetadata`，且无法拿到「近 7 天」聚合 |
| 客户端 retain 每个会话读 `tokenUsage` | 只能得到整会话总量；还会为每个会话开启本地 scope，开销和副作用都大 |
| 客户端逐条读会话事件 | 客户端只有窗口化历史；`tokenUsage` 不带时间维度 |
| 服务端渲染 HTML + iframe | 违反 DSH UI 规范，拿不到主题与 locale |

`webServer` 路由 + 同源 `fetch` 是唯一不需要生成器、又能复用宿主认证的通道。路由默认 `auth: 'required'`，Handler 再按 `peer.principal.kind === 'owner'` 拒绝非所有者。

## 6. 折叠与回溯细节

- 启动时：`sessionController.list()` 取 `updatedAt >= 窗口起点` 的会话（外加全部 live 会话）；live 会话用 `sessions.get(id).snapshotEvents()`，冷会话用 `sessionQuery.readSession(id)`；跳过 `seq < inheritedEventCount` 的 fork 继承前缀，避免与父会话重复计费。
- 回溯与实时事件之间的竞态：回溯期间到达的 `session/event` 先进缓冲区；回溯提交后按每个会话的最大已计 `seq` 水位重放，序号不大于水位的丢弃，避免重复计数。
- 跨天：任意请求/事件发现本地零点变化时清空窗口状态并重新回溯。
- 归属：只有第一方 DeepSeek provider 的 usage 样本进入 `days` 与 `fold.counted`。`request/header`、`request/context` 和 `assistant/message` 的 `source.provider` 会更新该会话当前的 `provider`；`assistant/attempt` 没有自己的 provider 字段，沿用最近一次请求的 provider。`opencode-go`、自定义网关等其他 provider 即使模型名含 `deepseek` 也不会被计入；会话中途切换 provider 时按步骤归属。
- 失败：单个会话读取失败只记录日志并跳过；余额/链接读取失败分别降级，不阻塞 token 数据。

## 7. 弹窗设计

参考同类产品的用量面板（OpenAI / Vercel / Claude 的 usage 页、GitHub Copilot 的用量卡片）的做法：**顶部总量、按天横向条形图、每天一行数字、底部账户与外部入口**。没有做花哨的折线图或多序列图表，因为 7 行数据用横向条最易读，也最接近宿主「列表 + 数值」的视觉语言。

结构：

1. **头部**：标题「近 7 天用量」+ 日期范围（如 `11/19 – 11/25 · 含今天`）+ 关闭按钮。
2. **汇总**：`28.0M`（7 天 tokens）与 `¥0.84`（估算消费）两枚大数字，下面 10px 标签。消费数字的 `title` 给出单价依据。
3. **列表**：7 行；每行 `日期 | 横向条 | token | 消费`。今天行有浅色底和更饱和的条形；昨天显示「昨天」，其余显示 `M/D`。每行 `title` 给出完整日期和精确 token 数。
4. **底部**：余额 + 「DeepSeek 用量后台 ↗」链接（新标签页，`noopener noreferrer`，`aria-label` 说明新标签页），下面是「仅统计 DeepSeek 官方 provider；消费按配置单价估算，非平台账单」的 11px 说明。
5. **空状态**：近 7 天没有用量时显示「近 7 天暂无用量」，而不是一排空条。

交互：

- **悬停意图**：指针在胶囊上停留 300ms 才打开（避免路过登录名时误弹），移出 180ms 后关闭；指针进入面板会取消关闭。
- **点击**固定打开（再次点击关闭），避免面板在移动鼠标时消失；点击外部、按 Escape 关闭。点击打开会把焦点移到面板，Escape 或关闭按钮在焦点位于面板内时归还给胶囊；焦点在输入框时 Escape 只关闭面板、不抢焦点。
- 打开时立即刷新一次数据；之后按 `refreshSeconds` 轮询，页面重新可见/聚焦时也会刷新。
- 面板通过 `ReactDOM.createPortal` 挂到 `document.body`，避免侧栏的 `overflow`/动画裁切；用 `getBoundingClientRect()` 以 `position: fixed` 定位在胶囊上方，左边缘与胶囊对齐并向右展开，窗口过窄时自动夹紧。
- 主题全部使用 `--dsw-alias-*`：`bg-overlay` 背景、`border-l1` 边框、`shadow-lv2` 阴影、`brand-primary` 条形、`label-primary/secondary` 文字、`bg-skeleton` 轨道；条形在深色/浅色主题都可见。
- 减少动效偏好下关闭入场动画与条形过渡。

## 8. 消费估算

平台没有按天的账单/费用接口。面板的「消费」是：

```
cost(day) = (input × price.input + output × price.output
           + cacheRead × price.cacheRead + cacheWrite × price.cacheWrite) / 1M
```

`prices` 是**空闲时段**单价，可在配置中覆盖；`peakMultiplier` 默认 2（官方高峰价 = 空闲价 ×2）。计费时段按样本事件时间判断：北京时间周一至周五 09:00–12:00、14:00–18:00 为高峰，其余（含周末）为空闲；中国法定节假日未建模，节假日的工作日会按高峰估算。

默认值取自官方 `deepseek-flash` 价目（2026-11 抓取，链接见下）：CNY 空闲 `输入 ¥1/M、输出 ¥4/M、缓存命中 ¥0.02/M、缓存写入 ¥1/M`；USD `$0.15 / $0.6 / $0.003 / $0.15`。`cacheWrite` 默认等于输入价（DeepSeek 不单独列缓存写入价）。界面标注「估算」，并在说明里明确「非平台账单」，避免与真实扣费混淆。

来源：[DeepSeek API 模型 & 价格（中文）](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) / [English](https://api-docs.deepseek.com/quick_start/pricing/)。价格可能调整，配置可覆盖。

## 9. 已知限制

1. **余额 ≠ token 配额**：进度条的分母是用户设置的「预算」，不是平台配额；`budget` 设为 `0` 时不画进度。
2. **消费是估算**：没有账单接口；单价可能随平台调价而过时，配置可覆盖。若账户是订阅/套餐制，估算与真实花费可能无关。
3. **多币种**：只汇总 `currency` 指定的币种；该币种不存在时显示第一个可用钱包的余额，但不计算百分比。
4. **时区**：以 Host 本机时区零点为界；Desktop 本机场景与浏览器一致，远程浏览器访问远程 Host 时跟随 Host 时区。
5. **跨天请求**：同一请求的 attempt 与最终 message 落在不同天时，最终样本计入其后一天。
6. **回溯成本**：首次加载会读取近 7 天活跃会话的完整日志一次；会话很多/很长时首屏会慢一些。
7. **只读**：不追加事件、不恢复会话、不修改任何 Session。
8. **归档会话**：会话清单只含可见会话；当天用量计入后被归档的会话，在下次重建账本时不再计入。
9. **provider 归属**：DeepSeek 页签只统计 `deepseek-account` 与 `deepseek-official`；OpenCode Go、自定义网关等其他 provider 不计入，即使模型 id 中含有 `deepseek`。缺少 provider 信息的样本会被保守排除，避免把他方用量误计为 DeepSeek 官方 API。OpenCode Go 的用量只以额度 meter 出现在 Go 页签，不折算成 DeepSeek token。

## 10. 验证方式

- `node --check` 检查 Host/Client 语法与 manifest JSON。
- 安装后通过 `cordis_inspect` Client `Slots.listSubTree` 的 `sidebar.footer.action` 确认 `id: dsh-usage-pill` 已注册。
- 路由检查：未认证返回 401（随机路径 404），非 owner 403、非 GET 405（mock）。
- 用 mock 的 Host 服务验证 7 天折叠、跨天替换、重试累加、首请求等待回溯。
- 无浏览器控制时，只能验证路由、manifest、图标/详情资源；悬停/点击弹窗、条形图与链接的视觉呈现需用户确认。

## 11. 后续可做

- 更长周期（30 天）与按模型拆分（需要把模型名一并折叠）。
- 用平台官方账单/用量 API 替代估算（若未来开放）。
- 预算告警、Settings 卡片编辑预算与单价。

## 12. DSH 0.3 兼容性（0.1.1 起）

- **版本门禁**：`engines.dsh` 从 `^0.2.3-alpha.2` 放宽为 `^0.2.3-alpha.2 || ^0.3.0-rc.1`。0.3.0-rc.1 是预发布版本，`>=0.2.3-alpha.2 <0.4.0` 这类范围在 semver 默认规则下不会包含它，所以必须显式写出 0.3 的预发布比较项。
- **DOM**：0.3 的 list slot 仍把每个 winner 包进 `[data-slot-item]`；胶囊的 `:has()` 选择器改为后代匹配，兼顾 0.2 与 0.3。
- **运行时**：客户端已运行在 React 19，组件只使用 `useState/useEffect/useLayoutEffect/useCallback/useRef` 与 `createPortal`，没有使用 React 19 移除的 API。
- **Host API**：`sessionController.list`、`sessionQuery.readSession`、`sessions.get`、`webServer.register`、`deepseekAccount.getBalance/getState` 在 0.3.0-rc.1 至 rc.3 的签名与返回结构与插件读取的字段一致；余额钱包字段仍为 `{ currency, balance }`。
- **rc.2 复核**：`0.3.0-rc.1 → rc.2` 的升级指南只涉及 CUA 相关变更（`cua-bundle-retired`、`cua-native-cleanup`），与插件使用的 Host API、Slot、主题 token 无关；插件行与客户端 Slot 在 rc.2 上均为 active。
- **rc.3 复核（0.2.0）**：`0.3.0-rc.2 → rc.3` 的升级指南只涉及 Chat 预设工具、Computer Use 技能与默认开启、CUA 构建清理，未触及插件使用的接口。0.2.0 的 OpenCode Go 页签通过 `ctx.credentials.resolve` 解析凭据；该方法在 rc.3 中仍是同一签名。两条 Host 路由 `GET /dsh-usage-pill/state` 与 `GET /dsh-usage-pill/opencode-go` 均已注册（未认证返回 401），`sidebar.footer.action` 中 `dsh-usage-pill` 为 active，`0.3.0-rc.3` 满足 `engines.dsh`。

## 13. OpenCode Go 页签（0.2.0）

- **目标**：同一胶囊里切换查看第三方服务用量，首个服务是 OpenCode Go，重点是 5 小时滚动窗口。
- **入口**：弹窗顶部一个双段开关（DeepSeek ｜ OpenCode Go，`role=radiogroup`，左右方向键切换）。选择写入 `localStorage['dsh-usage-pill.source']`，收起状态的胶囊跟随该选择：Go 页签下第一行显示「Go · 5h」、滚动窗口百分比，右侧是重置倒计时（或「已达上限」/「未配置」）；进度条与阈值和 DeepSeek 页签一致（70% 琥珀、90% 红）；折叠导航栏的圆环同样取滚动窗口百分比。
- **Go 面板结构**：主视觉只放 5 小时窗口——大号百分比、8px 进度条、倒计时一行；下面两行「本周 / 本月」（标签 ｜ 条 ｜ 百分比，悬停显示重置时间）；底部状态点（正常 / 已达上限 / 密钥问题）+「OpenCode 控制台 ↗」；最后一行说明数据来源与刷新频率。未配置密钥时主视觉显示提示，下面给出填写位置；401 显示「密钥无效」，403 显示服务端原因。
- **数据**：Host 新增 `GET /dsh-usage-pill/opencode-go`（`auth: 'required'` + owner 校验，仅 GET），代理 `GET https://opencode.ai/inference/go/v1/usage`，Bearer 为 Go 密钥。响应归一化为 `{ status: 'ready', usage: { rolling, weekly, monthly } }`，每个 meter 为 `{ status: 'ok'|'rate-limited', percent: 0–100, resetsAt: ISO }`；失败归一化为 `invalid`（401）、`unentitled`（403，附 `message`）、`unavailable`（网络/格式错误）、`unconfigured`（无密钥，不发起请求）。成功结果缓存 60 秒，失败缓存 15 秒。
- **密钥解析**：`opencodeGo.apiKeyEnv`（默认 `OPENCODE_GO_API_KEY`）是一个 DSH 凭据引用名，不是密钥本身。Host 每次请求通过 `ctx.credentials.resolve(ref)` 读取；默认的本地凭据存储按「`.credentials.yaml` 的 refs ＞ 启动环境 ＞ 项目 `.env` ＞ `$DSH_HOME/.env`」的顺序取值，所以同一份 `OPENCODE_GO_API_KEY` 既供 DSH 的 LLM provider 使用，也供胶囊读取。没有 credentials 服务时退回读取进程环境。为兼容同时使用 OpenCode CLI 的人，最后再尝试 `OPENCODE_AUTH_CONTENT`（JSON 中的 `opencode-go` / `opencode`）和 `~/.local/share/opencode/auth.json`（同名字段；`opencodeGo.authFile` 可改路径）。解析结果只在 Host 内使用，缓存按密钥区分（轮换立即失效），密钥不写日志、不下发到浏览器。
- **轮询**：只在来源选中 Go 时每 60 秒拉一次；切换到 Go、打开弹窗都会立即拉一次（Host 侧缓存 60 秒，不会放大上游请求）。
- **设计取舍**：参考 OpenCode Console、Vercel Usage、Claude 用量页的「一个主数字 + 一条进度条 + 次级条目」结构；不做折线图或多序列图，三个 meter 用横向条最直观，也和现有 7 天条形图视觉一致。颜色全部沿用 `--dsw-alias-*` token。

## 14. 用量归属修复（0.2.1）

- **现象**：2026-12-16 当天没有调用 DeepSeek 官方 API，DeepSeek 页签仍显示约 88.77M token 与估算消费。
- **原因**：0.2.0 的账本从近 7 天所有活跃会话折叠 `usage`，未检查 provider。当天本机会话全部通过 `opencode-go` provider 的 `deepseek-v4.1-flash` 模型运行（DSH 默认模型已指向 OpenCode Go），模型名含 `deepseek` 但请求并未经过 DeepSeek 官方 API，却被计入 DeepSeek 账本。
- **修复**：`foldEvent` 只让 `DEEPSEEK_PROVIDERS`（`deepseek-account`、`deepseek-official`）的样本进入 `days` 与 `fold.counted`；`providerOf` 从 `request/header`、`request/context` 和 `assistant/message.source.provider` 读取 provider，`assistant/attempt` 沿用同一会话最近一次请求的 provider。非官方 provider 的样本不修改日汇总，也不计估算消费；会话中途切换 provider 时按步骤归属。
- **验证**：用本机真实近 7 天日志和 mock Host 服务回放，修复前今日 88.77M、周合计 417.73M；修复后今日 0.00M、周合计 171.59M，且周内仅剩 `deepseek-account` 的 12/11–12/15 用量。12/15 的 `opencode-go` 用量不再混入 DeepSeek 页签；OpenCode Go 的额度仍由 Go 页签单独显示。
