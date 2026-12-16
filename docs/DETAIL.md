![Usage capsule and its seven-day popover above the account row in the sidebar foot](preview.svg)

# Usage and budget pill

A capsule at the sidebar foot, directly above the account row. It shows today’s token usage, the DeepSeek wallet balance, and a budget bar; hover or click it for the usage popover. A two-segment switch at the top of the popover changes the source between **DeepSeek** and **OpenCode Go**.

## At a glance

- **DeepSeek** — today’s DeepSeek-provider tokens and wallet balance; the popover has seven daily rows with tokens and estimated spend, plus the DeepSeek usage console link. Only steps served by DSH’s first-party DeepSeek providers (`deepseek-account` and `deepseek-official`) are counted; OpenCode Go or custom-provider usage is excluded.
- **OpenCode Go** — the 5-hour rolling window is the hero (percentage, bar, reset countdown), with weekly and monthly rows below, and a link to the OpenCode Console.
- The capsule follows the selected source and remembers the choice. The collapsed sidebar rail shows a 36 px progress ring for the same source.
- 70% is amber and 90% is red. Each source carries its own meter; the DeepSeek bar is measured against the self-set `budget`, not a platform quota.

## Install and enable

```
Plugins → Add plugin → https://github.com/espREssOOOHHH/dsh-pill-usage
```

Enable **Usage and budget pill**, then reload the page. For a local clone, use **Add plugin → local directory path**, or for a CLI-managed profile add the package and bundle row as shown in the README. DSH `^0.2.3-alpha.2 || ^0.3.0-rc.1` is required. A signed-in DeepSeek account is needed for the wallet balance and console link; local first-party DeepSeek token usage still appears when signed out.

## OpenCode Go key

The Go tab reads its key through a DSH **credential reference** — an environment-variable-shaped name, never a literal value in plugin config. The default reference is `OPENCODE_GO_API_KEY`:

```sh
export OPENCODE_GO_API_KEY=oc_sk_...   # launch environment
# or put the line in <project>/.env or $DSH_HOME/.env
```

DSH’s credential store resolves, in order: a stored `.credentials.yaml` ref, the launch environment, the project `.env`, and `$DSH_HOME/.env`. The default reference name is the same one the DSH LLM provider uses, so one entry serves both. `opencodeGo.apiKeyEnv` only names the reference. The Host resolves it on every request, so saving or rotating a credential takes effect without restarting the plugin or editing the profile; a new value invalidates the 60-second meter cache.

For people who also run the OpenCode CLI, the Host falls back to `OPENCODE_AUTH_CONTENT` and `~/.local/share/opencode/auth.json` (`opencode-go`, then `opencode`). `opencodeGo.authFile` points at a different auth file. The key stays on the Host and is never included in a response or logged.

## Configuration

All fields are optional. Put this under the bundle row in the profile patch (the bundle’s `cordis.patch.yml` shows the same shape in comments):

```yaml
- id: dsh-usage-pill
  name: '@local/dsh-usage-pill'
  config:
    budget: 100        # self-set budget for the DeepSeek bar, in currency
    currency: CNY      # CNY or USD
    refreshSeconds: 60 # capsule poll interval, clamped to 15–600
    peakMultiplier: 2
    opencodeGo:
      apiKeyEnv: OPENCODE_GO_API_KEY
      # authFile: ~/.local/share/opencode/auth.json
      # usageUrl: https://opencode.ai/inference/go/v1/usage
```

`prices` overrides the per-million-token estimate (`input`, `output`, `cacheRead`, `cacheWrite`). It defaults to the DeepSeek Flash off-peak list price in the configured currency.

## How the data is read

- **DeepSeek ledger** — folded from local Session logs and live `session/event` updates for the last seven days. Only events served by the first-party DeepSeek providers `deepseek-account` and `deepseek-official` count; provider-bearing events (`request/header`, `request/context`, `assistant/message`) name the route and streamed attempts inherit that Session’s latest route. Other providers, including OpenCode Go, are excluded even when the model id contains `deepseek`. The balance and console URL come from `deepseekAccount`.
- **OpenCode Go** — `GET https://opencode.ai/inference/go/v1/usage` with the resolved key returns `rolling` (5 hours), `weekly`, and `monthly` meters, each carrying `status`, `percent`, and `resetsAt`. Successful reads are cached for 60 seconds; failures for 15 seconds.
- The browser calls two same-origin, owner-only Host routes: `GET /dsh-usage-pill/state` and `GET /dsh-usage-pill/opencode-go`. Non-owner requests get `403`; non-GET requests get `405`. No Session content is uploaded.

## States to expect

| State | What you see |
|---|---|
| No key in the credential reference | 未配置 / Not set up, with a hint telling you to set `OPENCODE_GO_API_KEY` |
| 401 from OpenCode | 密钥无效 / Invalid key |
| 403 from OpenCode | 此密钥未开通 Go / Go is not active for this key, plus the server’s explanation |
| Refresh failed after a good read | the last values stay in place and the view is marked stale |
| DeepSeek signed out or offline | account parts show signed out/unavailable; local first-party DeepSeek tokens still appear |

The Go limits are maintained by OpenCode, not DSH; a meter may trail an in-flight request. The `budget` percentage is a DSH display choice and never changes the provider’s limits.

## Develop

`index.js` is the Host half (ledger, folding, account caches, two routes, Go credential lookup); `client.js` is the browser half (capsule, source switch, portaled popover); `cordis.patch.yml` is the bundle row and defaults; `docs/DESIGN.md` records the API research and rationale. Run `node --check index.js` and `node --check client.js` after edits.

License: GPL-3.0.
