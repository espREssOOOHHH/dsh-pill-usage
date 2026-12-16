import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Host half of the dsh-usage-pill bundle: folds committed Session events into
 * the seven-day token and estimated-spend ledger served to the sidebar capsule.
 *
 * The ledger always covers the last seven local days. Live Sessions fold from
 * the in-memory store, cold Sessions are read through the session query service,
 * and events committed while the plugin runs fold as they arrive. A per-step
 * provider sample replaces its previous sample while a retry adds a separate
 * request, mirroring the host tokenUsage projection. Only the two first-party
 * DeepSeek providers (`deepseek-account` and `deepseek-official`) feed this
 * ledger; usage from other providers, such as OpenCode Go or a custom gateway,
 * is excluded even when its model name ends in `deepseek`. Spend is estimated from
 * configurable per-million-token prices because the platform exposes only
 * wallet balances, not a billing breakdown.
 *
 * One authenticated, owner-only route, GET /dsh-usage-pill/state, serves the
 * ledger with the wallet balances and the account usage link; other methods get
 * 405. A second owner-only route, GET /dsh-usage-pill/opencode-go, proxies the
 * OpenCode Go usage meters (5-hour rolling, weekly, monthly) with the Go key
 * resolved from a DSH credential reference (an env-shaped name such as
 * `OPENCODE_GO_API_KEY`) or OpenCode's own auth file; the key itself never
 * leaves the Host. The browser half (`client.js`) renders the capsule, the
 * source switch, and the two popover views.
 */

/** Same-origin route the browser half polls. */
const STATE_PATH = '/dsh-usage-pill/state'
/** Days shown by the capsule popover, including today. */
const WINDOW_DAYS = 7
/**
 * First-party DeepSeek LLM provider IDs counted by the DeepSeek ledger.
 * `deepseek-account` is the signed-in account route and `deepseek-official`
 * is the API-key route; other providers are excluded by the provider filter.
 */
const DEEPSEEK_PROVIDERS = new Set(['deepseek-account', 'deepseek-official'])
/** One local calendar day in milliseconds; calendar arithmetic uses Date, not this. */
const DAY_MS = 86_400_000
/** Same-origin route serving the OpenCode Go usage meters. */
const OPENCODE_PATH = '/dsh-usage-pill/opencode-go'
/** Official OpenCode Go usage endpoint; `opencodeGo.usageUrl` may override it. */
const OPENCODE_USAGE_URL = 'https://opencode.ai/inference/go/v1/usage'
/** DSH credential reference the Go key is read from by default. */
const DEFAULT_OPENCODE_KEY_ENV = 'OPENCODE_GO_API_KEY'
/** How long a successful Go usage read is served from cache. */
const OPENCODE_TTL_MS = 60_000
/** How long a failed Go usage read is served from cache, so polls do not hammer. */
const OPENCODE_ERROR_TTL_MS = 15_000

/**
 * Create the fold state of one Session.
 * @returns a fresh fold with no provider, no last sample and an empty counted map.
 */
function createFold() {
  return {
    /**
     * Latest provider named by a request header, request context or settled
     * message in this Session's own events; undefined until one names it.
     */
    provider: undefined,
    /** Last provider sample `{ key, buckets }` for the session, or null. */
    last: null,
    /** Buckets currently counted in the window, keyed by `turn:step`. */
    counted: new Map(),
  }
}

/**
 * Create an empty token bucket total.
 * @returns zeroed `input`, `output`, `cacheRead` and `cacheWrite` counters.
 */
function zeroBuckets() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
}

/**
 * Project one provider usage report into our buckets.
 * @param usage - `TokenUsage` from an assistant settlement or stream chunk.
 * @returns the four disjoint buckets; missing values count as zero and negative
 *   values are clamped.
 */
function bucketsOf(usage) {
  return {
    input: Math.max(0, Number(usage.inputTokens) || 0),
    output: Math.max(0, Number(usage.outputTokens) || 0),
    cacheRead: Math.max(0, Number(usage.cacheReadTokens) || 0),
    cacheWrite: Math.max(0, Number(usage.cacheWriteTokens) || 0),
  }
}

/**
 * Add one bucket value into a running total, mutating `target` in place.
 * @param target - bucket total to mutate; not replaced.
 * @param buckets - value added field by field to `target`.
 */
function addBuckets(target, buckets) {
  target.input += buckets.input
  target.output += buckets.output
  target.cacheRead += buckets.cacheRead
  target.cacheWrite += buckets.cacheWrite
}

/**
 * Subtract one bucket value from a running total, mutating `target` in place.
 * @param target - bucket total to mutate; not replaced.
 * @param buckets - value removed field by field from `target`.
 */
function subtractBuckets(target, buckets) {
  target.input -= buckets.input
  target.output -= buckets.output
  target.cacheRead -= buckets.cacheRead
  target.cacheWrite -= buckets.cacheWrite
}

/**
 * Compare two bucket totals field by field.
 * @param left - first bucket total.
 * @param right - second bucket total.
 * @returns whether all four counters are equal.
 */
function sameBuckets(left, right) {
  return left.input === right.input
    && left.output === right.output
    && left.cacheRead === right.cacheRead
    && left.cacheWrite === right.cacheWrite
}

/**
 * Read the last `usage` chunk carried by an assistant stream record list.
 * @param stream - persisted `AssistantStreamRecord[]`.
 * @returns the provider usage, or undefined.
 */
function streamUsage(stream) {
  if (!Array.isArray(stream)) return undefined
  let found
  for (const record of stream) {
    if (record === null || typeof record !== 'object') continue
    if (record.type !== 'chunk') continue
    const chunk = record.chunk
    if (chunk !== null && typeof chunk === 'object' && chunk.type === 'usage' && chunk.usage !== undefined) {
      found = chunk.usage
    }
  }
  return found
}

/**
 * The usage one durable settlement reports, if any.
 * @param event - committed Session event.
 * @returns the provider usage, or undefined.
 */
function usageOf(event) {
  if (event.type === 'assistant/message' && event.data?.usage !== undefined) return event.data.usage
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined
  return streamUsage(event.data?.stream)
}

/**
 * Read the model provider one Session event names, if any. A request header or
 * request context states the route of an outgoing call and a settled assistant
 * message carries its source; a streamed `assistant/attempt` has no provider of
 * its own and therefore uses the latest provider stored in the fold.
 * @param event - committed Session event.
 * @returns the provider id, or undefined when this event names none.
 */
function providerOf(event) {
  if (event.type === 'request/header') {
    const provider = event.data?.header?.config?.provider
    if (typeof provider === 'string' && provider !== '') return provider
  }
  if (event.type === 'request/context') {
    const provider = event.data?.provider
    if (typeof provider === 'string' && provider !== '') return provider
  }
  if (event.type === 'assistant/message') {
    const provider = event.data?.message?.source?.provider
    if (typeof provider === 'string' && provider !== '') return provider
  }
  return undefined
}

/**
 * Build the `turn:step` key that identifies one billable step of a session.
 * @param event - Session event carrying `turn` and `step` fields.
 * @returns the `turn:step` key, with missing fields stringified as `undefined`.
 */
function stepKey(event) {
  return `${String(event.data?.turn)}:${String(event.data?.step)}`
}

/**
 * Find local midnight of the calendar day containing `timestamp`.
 * @param timestamp - local time in epoch milliseconds.
 * @returns epoch milliseconds of that day's 00:00 local time.
 */
function startOfDay(timestamp) {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/**
 * Format the local calendar day containing `timestamp` as `YYYY-MM-DD`.
 * @param timestamp - local time in epoch milliseconds.
 * @returns the day label used as a key in `state.days`.
 */
function dayKeyOf(timestamp) {
  const date = new Date(timestamp)
  return `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/**
 * Local midnights of the window ending at `todayStart`, oldest first.
 * @param todayStart - local midnight of today.
 * @returns seven `{ key, start }` cells, one per day in the window.
 */
function windowDays(todayStart) {
  const cells = []
  for (let offset = WINDOW_DAYS - 1; offset >= 0; offset -= 1) {
    const date = new Date(todayStart)
    date.setDate(date.getDate() - offset)
    const start = date.getTime()
    cells.push({ key: dayKeyOf(start), start })
  }
  return cells
}

/**
 * Fold one committed event into a session fold and the day buckets of the
 * current window. Mirrors the host tokenUsage projection: one sample per step
 * replaces its previous sample, while a retry freezes the previous sample and
 * adds the replacement. A replacement is moved to the day of the new sample.
 * Provider-bearing events update `fold.provider`; usage is counted only when
 * the sample's provider is in `DEEPSEEK_PROVIDERS`, so other providers' samples
 * never reach `days` or `fold.counted`. Mutates `fold` in place and, for
 * in-window samples, `days` in place.
 * @param fold - the session fold state.
 * @param event - committed Session event.
 * @param days - mutable `Map<dayKey, buckets>` for the window.
 * @param windowStart - first millisecond of the window.
 * @param windowEnd - first millisecond after the window.
 * @param costAt - `(buckets, timestamp) => number` price estimator for a sample.
 */
function foldEvent(fold, event, days, windowStart, windowEnd, costAt) {
  const namedProvider = providerOf(event)
  if (namedProvider !== undefined) fold.provider = namedProvider
  if (event.type === 'llm/retry-started') {
    const key = stepKey(event)
    if (fold.last !== null && fold.last.key === key) fold.last = null
    // A retried attempt is an extra billed request: what was counted stays.
    fold.counted.delete(key)
    return
  }
  const usage = usageOf(event)
  if (usage === undefined) return
  // Only DeepSeek's first-party providers belong in this DeepSeek ledger.
  if (!DEEPSEEK_PROVIDERS.has(namedProvider ?? fold.provider)) return
  const key = stepKey(event)
  const buckets = bucketsOf(usage)
  if (fold.last !== null && fold.last.key === key && sameBuckets(fold.last.buckets, buckets)) return
  if (event.time >= windowStart && event.time < windowEnd) {
    const dayKey = dayKeyOf(event.time)
    let target = days.get(dayKey)
    if (target === undefined) {
      target = { buckets: zeroBuckets(), cost: 0 }
      days.set(dayKey, target)
    }
    const cost = costAt(buckets, event.time)
    const previous = fold.counted.get(key)
    if (previous !== undefined) {
      const previousDay = days.get(previous.dayKey)
      if (previousDay !== undefined) {
        subtractBuckets(previousDay.buckets, previous.buckets)
        previousDay.cost -= previous.cost
      }
    }
    addBuckets(target.buckets, buckets)
    target.cost += cost
    fold.counted.set(key, { buckets, dayKey, cost })
  } else {
    // A sample outside the window only informs replacement, never a total.
    fold.counted.delete(key)
  }
  fold.last = { key, buckets }
}

/**
 * Sum the four buckets into one billable token count.
 * @param totals - bucket total.
 * @returns input plus output plus cache read plus cache write.
 */
function totalOf(totals) {
  return totals.input + totals.output + totals.cacheRead + totals.cacheWrite
}

/**
 * Write one JSON response and disable caching for it.
 * @param res - ServerResponse to write to.
 * @param status - HTTP status code.
 * @param body - JSON-serializable response body.
 */
function sendJson(res, status, body) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.statusCode = status
  res.end(JSON.stringify(body))
}

/**
 * Read the API key from one OpenCode auth entry, which may be a bare string
 * or an object with a `key` field.
 * @param entry - one `auth.json` provider entry.
 * @returns the trimmed key, or an empty string.
 */
function opencodeKeyOf(entry) {
  if (typeof entry === 'string') return entry.trim()
  if (entry !== null && typeof entry === 'object' && typeof entry.key === 'string') return entry.key.trim()
  return ''
}

/**
 * Expand a leading `~` or `~/` in a configured file path.
 * @param file - path from config.
 * @returns the path with the home directory expanded.
 */
function expandHome(file) {
  if (file === '~') return os.homedir()
  if (file.startsWith('~/')) return path.join(os.homedir(), file.slice(2))
  return file
}

/**
 * Whether `value` can name a DSH credential reference. The grammar matches
 * `@deepseek-ai/dsh-credentials`: a POSIX shell identifier.
 * @param value - candidate reference name.
 * @returns true when the name can be passed to `ctx.credentials.resolve`.
 */
function isCredentialRef(value) {
  return typeof value === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value)
}

/**
 * Resolve the OpenCode Go key without ever logging it. The primary source is
 * the DSH credential reference named by `opencodeGo.apiKeyEnv` (default
 * `OPENCODE_GO_API_KEY`): `ctx.credentials.resolve` gives the stored value
 * first, then the launch environment, the project `.env`, and `$DSH_HOME/.env`.
 * That is the same lookup the DSH LLM provider uses for `apiKeyEnv`, so one
 * entry serves both. When no credentials service is mounted, read the launch
 * environment directly. Finally, for people who run the OpenCode CLI beside
 * DSH, fall back to `OPENCODE_AUTH_CONTENT` and OpenCode's own `auth.json`.
 * @param ctx - Host plugin context (for the optional credentials service).
 * @param config - the row's `opencodeGo` config.
 * @returns the key, or an empty string when none is configured.
 */
async function resolveOpencodeKey(ctx, config) {
  const keyEnv = isCredentialRef(config?.apiKeyEnv)
    ? config.apiKeyEnv
    : DEFAULT_OPENCODE_KEY_ENV
  const credentials = ctx.get('credentials')
  let serviceAnswered = false
  if (credentials !== undefined && typeof credentials.resolve === 'function') {
    try {
      const hit = await credentials.resolve(keyEnv)
      serviceAnswered = true
      const stored = typeof hit?.value === 'string' ? hit.value.trim() : ''
      if (stored !== '') return stored
    } catch (error) {
      // A broken store must not turn the whole capsule into an error; log the
      // reference name only and fall back to the launch environment.
      console.error('[dsh-usage-pill] credential lookup failed', {
        ref: keyEnv,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
  const env = typeof process === 'undefined' ? {} : process.env ?? {}
  // With a credentials service mounted, its answer is authoritative: an unset
  // reference is not re-read from the launch environment here (the local
  // store already layers that environment, .env files, and its stored keys).
  if (!serviceAnswered) {
    const fromEnv = String(env[keyEnv] ?? '').trim()
    if (fromEnv !== '') return fromEnv
  }
  const content = String(env.OPENCODE_AUTH_CONTENT ?? '').trim()
  if (content !== '') {
    try {
      const parsed = JSON.parse(content)
      const key = opencodeKeyOf(parsed?.['opencode-go']) || opencodeKeyOf(parsed?.opencode)
      if (key !== '') return key
    } catch {
      // Malformed JSON in the variable: fall through to the auth file.
    }
  }
  const file = typeof config?.authFile === 'string' && config.authFile.trim() !== ''
    ? expandHome(config.authFile.trim())
    : path.join(os.homedir(), '.local', 'share', 'opencode', 'auth.json')
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return opencodeKeyOf(parsed?.['opencode-go']) || opencodeKeyOf(parsed?.opencode)
  } catch {
    return ''
  }
}

/**
 * Clamp one usage percentage to the 0–100 whole numbers the Go API promises.
 * @param value - raw `percent` field.
 * @returns an integer between 0 and 100.
 */
function clampPercent(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.min(100, Math.max(0, Math.round(number)))
}

/**
 * Normalize one Go usage meter.
 * @param raw - one `usage` entry from the Go API.
 * @returns `{ status, percent, resetsAt }`, or null when absent.
 */
function opencodeMeter(raw) {
  if (raw === null || typeof raw !== 'object') return null
  return {
    status: raw.status === 'rate-limited' ? 'rate-limited' : 'ok',
    percent: clampPercent(raw.percent),
    resetsAt: typeof raw.resetsAt === 'string' ? raw.resetsAt : null,
  }
}

/**
 * Fetch the Go usage meters with the caller's key.
 * @param key - OpenCode Go API key.
 * @param url - usage endpoint.
 * @returns a normalized snapshot; `invalid` for 401, `unentitled` for 403.
 */
async function readOpencodeUsage(key, url) {
  const response = await fetch(url, {
    method: 'GET',
    headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 401) return { status: 'invalid' }
  if (response.status === 403) {
    let message
    try {
      const body = await response.json()
      message = typeof body?.error?.message === 'string' ? body.error.message : undefined
    } catch {
      // The status alone is enough to explain the case.
    }
    return { status: 'unentitled', message }
  }
  if (!response.ok) throw new Error(`Go usage HTTP ${String(response.status)}`)
  const body = await response.json()
  const usage = body?.usage
  if (usage === null || typeof usage !== 'object') throw new Error('Go usage response has no meters')
  const meters = {
    rolling: opencodeMeter(usage.rolling),
    weekly: opencodeMeter(usage.weekly),
    monthly: opencodeMeter(usage.monthly),
  }
  if (meters.rolling === null) throw new Error('Go usage response has no rolling meter')
  return { status: 'ready', usage: meters }
}

/** Services this Host half reads. */
export const inject = ['sessionController', 'sessionQuery', 'sessions', 'webServer']

/** Default off-peak per-million-token prices for deepseek-flash (DeepSeek list price). */
const DEFAULT_PRICES = {
  CNY: { input: 1, output: 4, cacheRead: 0.02, cacheWrite: 1 },
  USD: { input: 0.15, output: 0.6, cacheRead: 0.003, cacheWrite: 0.15 },
}
/** Default peak multiplier: peak rates are twice the off-peak rates. */
const DEFAULT_PEAK_MULTIPLIER = 2

/**
 * Whether one timestamp falls in DeepSeek's peak billing window. Peak hours are
 * Beijing time Monday–Friday 09:00–12:00 and 14:00–18:00; weekends and Chinese
 * public holidays are off-peak. Holidays are not modeled here, so a holiday
 * weekday is estimated at the peak rate.
 * @param timestamp - event time in epoch milliseconds.
 * @returns whether the peak multiplier applies.
 */
function isPeakTime(timestamp) {
  // China Standard Time has no daylight saving: shift to UTC+8 and read UTC parts.
  const beijing = new Date(timestamp + 8 * 3_600_000)
  const weekday = beijing.getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  const hour = beijing.getUTCHours()
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}

/**
 * Resolve one configured price, honoring an explicit zero.
 * @param value - configured value.
 * @param fallback - default for the active currency.
 * @returns the non-negative price per million tokens.
 */
function priceOf(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : fallback
}

/**
 * Start the Host half: build the seven-day ledger, follow live Session events,
 * and serve capsule state on one authenticated route.
 *
 * The route enforces `auth: 'required'`: a caller whose principal is not the
 * owner gets 403, and any non-GET request gets 405 with `allow: GET`. A failure
 * while building a snapshot yields a 500 response. The route and the event
 * subscription are disposed with the plugin.
 * @param ctx - the Host plugin context; services are read through `ctx.get`.
 * @param config - row config: `budget`, `currency`, `refreshSeconds`, `prices`,
 *   `peakMultiplier`, and `opencodeGo` (`apiKeyEnv`, `authFile`, `usageUrl`);
 *   unset or invalid values fall back to the defaults.
 */
export function apply(ctx, config) {
  const currency = config?.currency === 'USD' ? 'USD' : 'CNY'
  const priceDefaults = DEFAULT_PRICES[currency]
  const prices = {
    input: priceOf(config?.prices?.input, priceDefaults.input),
    output: priceOf(config?.prices?.output, priceDefaults.output),
    cacheRead: priceOf(config?.prices?.cacheRead, priceDefaults.cacheRead),
    cacheWrite: priceOf(config?.prices?.cacheWrite, priceDefaults.cacheWrite),
  }
  const configuredPeak = Number(config?.peakMultiplier)
  const peakMultiplier = Number.isFinite(configuredPeak) && configuredPeak >= 1
    ? configuredPeak
    : DEFAULT_PEAK_MULTIPLIER
  const budgetValue = Number(config?.budget)
  const quota = {
    budget: Number.isFinite(budgetValue) && budgetValue > 0 ? budgetValue : 100,
    currency,
  }
  const configuredRefresh = Number(config?.refreshSeconds)
  const refreshSeconds = Number.isFinite(configuredRefresh)
    ? Math.min(600, Math.max(15, configuredRefresh))
    : 60

  const account = ctx.get('deepseekAccount')
  const opencodeUrl = typeof config?.opencodeGo?.usageUrl === 'string'
    && /^https?:\/\//i.test(config.opencodeGo.usageUrl)
    ? config.opencodeGo.usageUrl
    : OPENCODE_USAGE_URL
  /** Last Go usage read: `{ at, key, value }`, keyed by the resolved secret. */
  let opencodeCache = { at: 0, key: '', value: null }
  const todayStart = startOfDay(Date.now())
  const state = {
    todayStart,
    windowStart: windowDays(todayStart)[0].start,
    windowEnd: todayStart + DAY_MS,
    days: new Map(),
    folds: new Map(),
    computedAt: 0,
  }
  let balanceCache = { at: 0, value: null }
  let linksCache = { at: 0, value: null }
  let disposed = false
  let backfilling = false
  let refreshing
  let pending = []

  /**
   * Replace the ledger with an empty window starting at `nextTodayStart`.
   * Mutates `state` in place: both timestamps, the day map, the fold map and
   * the computed time.
   * @param nextTodayStart - local midnight of the new window's last day.
   */
  function resetWindow(nextTodayStart) {
    state.todayStart = nextTodayStart
    state.windowStart = windowDays(nextTodayStart)[0].start
    state.windowEnd = nextTodayStart + DAY_MS
    state.days = new Map()
    state.folds = new Map()
    state.computedAt = 0
  }

  /**
   * Roll the ledger over when local midnight has passed.
   * @returns whether a new window was installed; a rollover also discards
   *   pending events and starts a rebuild.
   */
  function ensureWindow() {
    const nextTodayStart = startOfDay(Date.now())
    if (nextTodayStart === state.todayStart) return false
    resetWindow(nextTodayStart)
    pending = []
    void refresh().catch(() => undefined)
    return true
  }

  /**
   * Read one session's committed events without activating it.
   * @param sessionId - Session identity.
   * @param summary - catalog summary for format status.
   * @returns events and inherited prefix length, or undefined when unreadable.
   */
  async function readEvents(sessionId, summary) {
    const live = ctx.sessions.get(sessionId)
    if (live !== undefined) return { events: live.snapshotEvents(), inherited: live.inheritedEventCount }
    if (summary?.formatStatus === 'migration-required') return undefined
    const snapshot = await ctx.sessionQuery.readSession(sessionId)
    return { events: snapshot.events, inherited: snapshot.inheritedEventCount }
  }

  /**
   * Rebuild the seven-day ledger from every Session active in the window, then
   * replay events buffered while the rebuild ran.
   * Concurrent calls share the in-flight rebuild; a disposed plugin or a
   * rollover abandons the result.
   * @returns the shared promise that settles after the rebuild commits.
   */
  function refresh() {
    if (refreshing !== undefined) return refreshing
    refreshing = (async () => {
      const windowStart = state.windowStart
      const windowEnd = state.windowEnd
      const days = new Map()
      const folds = new Map()
      const maxSeq = new Map()
      backfilling = true
      try {
        const listed = await ctx.sessionController.list({}, AbortSignal.timeout(20_000))
        const candidates = (listed?.items ?? []).filter(item =>
          item.updatedAt >= windowStart || ctx.sessions.get(item.sessionId) !== undefined)
        for (const item of candidates) {
          if (disposed || state.windowStart !== windowStart) return
          try {
            const read = await readEvents(item.sessionId, item)
            if (read === undefined) continue
            const fold = createFold()
            let max = read.inherited - 1
            for (const event of read.events) {
              if (event.seq < read.inherited) continue
              foldEvent(fold, event, days, windowStart, windowEnd, costAt)
              if (event.seq > max) max = event.seq
            }
            folds.set(item.sessionId, fold)
            maxSeq.set(item.sessionId, max)
          } catch (error) {
            console.error('[dsh-usage-pill] session read failed', {
              sessionId: item.sessionId,
              message: error instanceof Error ? error.message : String(error),
            })
          }
        }
        if (disposed || state.windowStart !== windowStart) return
        state.days = days
        state.folds = folds
        state.computedAt = Date.now()
        // Replay events committed while the rebuild read the logs; the seq
        // watermark makes a re-count impossible.
        const buffered = pending
        pending = []
        for (const [sessionId, event] of buffered) {
          if (event.seq <= (maxSeq.get(sessionId) ?? -1)) continue
          ingest(sessionId, event)
        }
      } finally {
        backfilling = false
        refreshing = undefined
      }
    })()
    return refreshing
  }

  /**
   * Fold one newly committed event into the live ledger, mutating `state` in
   * place. Events outside the window are dropped by `foldEvent`.
   * @param sessionId - Session that committed it.
   * @param event - the committed event.
   */
  function ingest(sessionId, event) {
    if (!ensureWindow() && event.time < state.windowStart) return
    let fold = state.folds.get(sessionId)
    if (fold === undefined) {
      fold = createFold()
      state.folds.set(sessionId, fold)
    }
    foldEvent(fold, event, state.days, state.windowStart, state.windowEnd, costAt)
    state.computedAt = Date.now()
  }

  /**
   * Follow live Session events, buffering them while a rebuild is in flight so
   * `refresh` can replay them by sequence number.
   * @param session - Session that committed the event.
   * @param event - the committed event.
   */
  ctx.on('session/event', (session, event) => {
    if (disposed) return
    if (backfilling) {
      pending.push([session.id, event])
      return
    }
    ingest(session.id, event)
  })

  /**
   * Read the account balance, cached briefly so the poll does not hammer the
   * Platform.
   * @returns the balance query outcome, null when signed out, or `unavailable`.
   */
  async function readBalance() {
    if (account === undefined) return { status: 'unavailable' }
    if (Date.now() - balanceCache.at < 60_000) return balanceCache.value
    try {
      const value = await account.getBalance({
        version: '0.1.0',
        locale: String(Intl.DateTimeFormat().resolvedOptions().locale || 'zh'),
        timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
      })
      balanceCache = { at: Date.now(), value }
      return value
    } catch (error) {
      console.error('[dsh-usage-pill] balance read failed', {
        message: error instanceof Error ? error.message : String(error),
      })
      balanceCache = { at: Date.now(), value: { status: 'failed' } }
      return balanceCache.value
    }
  }

  /**
   * Read the account's browser links (usage page), cached for five minutes.
   * @returns `{ usageUrl, topUpUrl }`, or null when unavailable.
   */
  async function readLinks() {
    if (account === undefined) return null
    if (Date.now() - linksCache.at < 300_000) return linksCache.value
    try {
      const view = await account.getState()
      const usageUrl = view?.links?.usageUrl
      const value = typeof usageUrl === 'string' && /^https?:\/\//i.test(usageUrl)
        ? { usageUrl, topUpUrl: view.links.topUpUrl }
        : null
      linksCache = { at: Date.now(), value }
      return value
    } catch (error) {
      console.error('[dsh-usage-pill] account links read failed', {
        message: error instanceof Error ? error.message : String(error),
      })
      linksCache = { at: Date.now(), value: null }
      return null
    }
  }

  /**
   * Estimate the spend of one usage sample, applying the peak multiplier from
   * the sample's own timestamp.
   * @param buckets - the sample's token buckets.
   * @param timestamp - event time in epoch milliseconds.
   * @returns the estimated amount in the active currency.
   */
  function costAt(buckets, timestamp) {
    const multiplier = isPeakTime(timestamp) ? peakMultiplier : 1
    return (
      buckets.input * prices.input
      + buckets.output * prices.output
      + buckets.cacheRead * prices.cacheRead
      + buckets.cacheWrite * prices.cacheWrite
    ) * multiplier / 1_000_000
  }

  /**
   * Make sure the window ledger exists before answering: the first request may
   * arrive before activation finished, and a midnight rollover may have reset
   * it. A failed rebuild is retried once; the next poll tries again.
   * @returns after the ledger is computed or both attempts are exhausted.
   */
  async function ensureComputed() {
    ensureWindow()
    for (let attempt = 0; attempt < 2 && state.computedAt === 0 && !disposed; attempt += 1) {
      if (refreshing === undefined) void refresh().catch(() => undefined)
      try {
        await refreshing
      } catch {
        // refresh logs its own failure; serve the empty ledger this time.
      }
    }
  }

  /**
   * Build the capsule and popover state body served to the browser. Reads and
   * caches the account balance and links, so it may wait on account I/O.
   * @returns today's buckets, the seven day cells, week totals, account
   *   balances, links, quota, prices and refresh metadata.
   */
  async function snapshot() {
    await ensureComputed()
    const balance = await readBalance()
    const links = await readLinks()
    const days = []
    const weekBuckets = zeroBuckets()
    let weekCost = 0
    for (const cell of windowDays(state.todayStart)) {
      const entry = state.days.get(cell.key)
      const buckets = entry?.buckets ?? zeroBuckets()
      const cost = Math.max(0, entry?.cost ?? 0)
      addBuckets(weekBuckets, buckets)
      weekCost += cost
      days.push({
        key: cell.key,
        start: cell.start,
        tokens: { ...buckets, total: totalOf(buckets) },
        cost,
      })
    }
    const todayBuckets = state.days.get(dayKeyOf(state.todayStart))?.buckets ?? zeroBuckets()
    return {
      today: dayKeyOf(state.todayStart),
      window: { start: state.windowStart, end: state.windowEnd, days: WINDOW_DAYS },
      tokens: { ...todayBuckets, total: totalOf(todayBuckets) },
      week: { tokens: { ...weekBuckets, total: totalOf(weekBuckets) }, cost: weekCost },
      days,
      balance: balance === null
        ? { status: 'signed-out' }
        : {
          status: balance.status,
          wallets: balance.status === 'ready' ? balance.value : [],
          bonusWallets: balance.status === 'ready' ? balance.bonusWallets : [],
        },
      links: links ?? undefined,
      quota: { ...quota, prices, peakMultiplier },
      refreshSeconds,
      updatedAt: state.computedAt,
    }
  }

  /**
   * Serve the OpenCode Go usage meters from cache, refreshing them at most once
   * per minute (fifteen seconds after a failure). The key is resolved on every
   * request, so rotating the DSH credential takes effect without a restart; a
   * different key also invalidates the cache. `unconfigured` is never fetched.
   * @returns the normalized snapshot with an `updatedAt` watermark.
   */
  async function readOpencode() {
    let key
    try {
      key = await resolveOpencodeKey(ctx, config?.opencodeGo)
    } catch (error) {
      console.error('[dsh-usage-pill] OpenCode Go key lookup failed', {
        message: error instanceof Error ? error.message : String(error),
      })
      return { status: 'unavailable', updatedAt: Date.now() }
    }
    if (key === '') {
      opencodeCache = { at: 0, key: '', value: null }
      return { status: 'unconfigured', updatedAt: Date.now() }
    }
    const ttl = opencodeCache.value !== null && opencodeCache.value.status === 'ready'
      ? OPENCODE_TTL_MS
      : OPENCODE_ERROR_TTL_MS
    if (opencodeCache.key === key
      && opencodeCache.value !== null
      && Date.now() - opencodeCache.at < ttl) return opencodeCache.value
    let value
    try {
      const fresh = await readOpencodeUsage(key, opencodeUrl)
      value = { ...fresh, updatedAt: Date.now() }
    } catch (error) {
      console.error('[dsh-usage-pill] OpenCode Go usage read failed', {
        message: error instanceof Error ? error.message : String(error),
      })
      value = { status: 'unavailable', updatedAt: Date.now() }
    }
    opencodeCache = { at: Date.now(), key, value }
    return value
  }

  /**
   * Enforce the shared route guard: only the owner may read, and only with GET.
   * A non-owner gets 403 and a non-GET gets 405 with `allow: GET`.
   * @param req - incoming HTTP request.
   * @param res - response to write the refusal to.
   * @param peer - authenticated peer.
   * @returns true when the caller may proceed to the route body.
   */
  function allowOwnerGet(req, res, peer) {
    if (peer?.principal.kind !== 'owner') {
      sendJson(res, 403, { error: 'forbidden' })
      return false
    }
    if (req.method !== 'GET') {
      res.setHeader('allow', 'GET')
      sendJson(res, 405, { error: 'method-not-allowed' })
      return false
    }
    return true
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: OPENCODE_PATH,
    /**
     * Answer one Go usage request: owner only, GET only, JSON only.
     * @param req - incoming HTTP request.
     * @param res - response written through `sendJson`.
     * @param peer - authenticated peer; `principal.kind` must be `owner`.
     */
    handler: async (req, res, peer) => {
      if (!allowOwnerGet(req, res, peer)) return
      try {
        sendJson(res, 200, await readOpencode())
      } catch (error) {
        console.error('[dsh-usage-pill] OpenCode Go state read failed', {
          message: error instanceof Error ? error.message : String(error),
        })
        sendJson(res, 500, { error: 'opencode-go-unavailable' })
      }
    },
  }), `dsh-usage-pill: GET ${OPENCODE_PATH}`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: STATE_PATH,
    /**
     * Answer one capsule state request.
     * Rejects a non-owner principal with 403 and a non-GET method with 405,
     * then serves the snapshot; a failure while building it returns 500.
     * @param req - incoming HTTP request.
     * @param res - response written through `sendJson`.
     * @param peer - authenticated peer; `principal.kind` must be `owner`.
     */
    handler: async (req, res, peer) => {
      if (!allowOwnerGet(req, res, peer)) return
      try {
        sendJson(res, 200, await snapshot())
      } catch (error) {
        console.error('[dsh-usage-pill] state read failed', {
          message: error instanceof Error ? error.message : String(error),
        })
        sendJson(res, 500, { error: 'usage-unavailable' })
      }
    },
  }), `dsh-usage-pill: GET ${STATE_PATH}`)

  /**
   * Dispose the live ledger when the plugin stops: stop folding, drop buffered
   * events and release the fold map.
   */
  ctx.effect(() => () => {
    disposed = true
    pending = []
    state.folds.clear()
  }, 'dsh-usage-pill: stop live folding')

  void refresh().catch((error) => {
    console.error('[dsh-usage-pill] initial backfill failed', {
      message: error instanceof Error ? error.message : String(error),
    })
  })
}
