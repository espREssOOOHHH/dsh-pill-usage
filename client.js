/**
 * Browser half of the dsh-usage-pill bundle.
 *
 * One hand-written lazy CJS factory (no build step; React and ReactDOM come
 * from the host module table) registers the capsule into
 * `sidebar.footer.action`. That row is shared with the shipped Plugins entry,
 * so the inline stylesheet stacks it into a column: both entries keep their
 * full width while expanded, and the collapsed 56px rail shows a 36px ring
 * instead.
 *
 * Hovering the capsule for 300 ms opens a usage popover whose header carries a
 * two-segment switch between DeepSeek (seven-day token bars, estimated spend,
 * current balance, console link) and OpenCode Go (5-hour rolling meter as the
 * hero, weekly and monthly meters below it, console link). The selected source
 * is remembered in local storage and also drives the collapsed capsule. Clicking
 * pins it open; a click outside, Escape, or leaving the hover area (after a
 * 180 ms grace period) closes it. The popover portals to
 * `document.body` and is positioned from the capsule rect on a
 * rAF-throttled resize/scroll listener.
 *
 * Styling is theme-token-only: every colour, border, and shadow reads a host
 * `--dsw-*` variable, so light/dark and future themes need no extra CSS. Data
 * comes from the Host half's same-origin, owner-authenticated route.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-usage-pill',
  /**
   * Lazy CJS factory: resolve React from the host module table and build the
   * plugin descriptor.
   * @param require - host module resolver (`react`, `react-dom`).
   * @returns the plugin descriptor consumed by `__ModuleLoader__.load`.
   */
  factory(require) {
    const React = require('react');
    const ReactDOM = require('react-dom');
    const h = React.createElement;

    /** Locale namespace owned by this bundle. */
    const NS = 'usage.pill';
    /** Host route that answers the capsule state. */
    const STATE_PATH = '/dsh-usage-pill/state';
    /** Host route that answers the OpenCode Go usage meters. */
    const GO_PATH = '/dsh-usage-pill/opencode-go';
    /** OpenCode Go console, opened from the Go view. */
    const GO_CONSOLE_URL = 'https://opencode.ai/console/go';
    /** Local storage key remembering the last selected source. */
    const SOURCE_KEY = 'dsh-usage-pill.source';
    /** Go poll interval; the Host caches the upstream read for one minute. */
    const GO_REFRESH_MS = 60000;
    /** Poll floor and ceiling, mirroring the Host's accepted range. */
    const MIN_REFRESH_MS = 15000;
    const MAX_REFRESH_MS = 600000;
    /** Popover width; the Host window clamps it further on narrow viewports. */
    const POPOVER_WIDTH = 348;
    /** Grace period for moving the pointer from the capsule into the popover. */
    const HOVER_CLOSE_MS = 180;
    /** Hover intent: the panel opens only after the pointer rests this long. */
    const HOVER_OPEN_MS = 300;

    const zh = {
      'today': '今日',
      'loading': '统计中…',
      'refreshing': '更新中…',
      'staleHint': '刷新失败，显示上次结果',
      'staleShort': '刷新失败',
      'signedOut': '未登录',
      'unavailable': '暂不可用',
      'budget': '预算',
      'budgetUnset': '预算未设置',
      'quotaMismatch': '预算币种不匹配',
      'signedOutBudget': '登录后可设置预算',
      'used': '已用 {percent}%',
      'quotaSet': '{used} · {budget} {amount}',
      'summary': '今日 token 用量 {tokens}，账户余额 {balance}。{quota}',
      'tooltip': '{today} {tokens} tokens（输入 {input} · 输出 {output} · 缓存 {cache}）｜余额 {balance}｜{quota}｜悬停或点击查看近 7 天',
      'weekTitle': '近 7 天用量',
      'includesToday': '含今天',
      'weekTokens': '7 天 tokens',
      'weekCost': '估算消费',
      'todayRow': '今天',
      'yesterdayRow': '昨天',
      'balanceLabel': '余额',
      'openConsole': 'DeepSeek 用量后台',
      'openConsoleHint': '在新标签页打开 DeepSeek 用量后台',
      'estimateNote': '仅统计 DeepSeek 官方 provider；消费按配置单价估算，非平台账单',
      'priceHint': '按 输入 {input}/M、输出 {output}/M、缓存读取 {cacheRead}/M 估算；高峰时段 ×{peak}',
      'emptyWeek': '近 7 天暂无用量',
      'close': '关闭',
      'sourceLabel': '用量来源',
      'sourceDeepseek': 'DeepSeek',
      'sourceOpencode': 'OpenCode Go',
      'goTitle': 'OpenCode Go 用量',
      'goRolling': '5 小时滚动',
      'goWeekly': '本周',
      'goMonthly': '本月',
      'goResetsIn': '{time}后重置',
      'goResetAt': '重置',
      'goResetSoon': '即将重置',
      'goRemaining': '{hours} 小时 {minutes} 分',
      'goRemainingMinutes': '{minutes} 分钟',
      'goOk': '正常',
      'goLimited': '已达上限',
      'goUnconfigured': '尚未配置 OpenCode Go 密钥',
      'goUnconfiguredShort': '未配置',
      'goUnconfiguredHint': '设置环境变量 OPENCODE_GO_API_KEY（启动环境、项目 .env 或 $DSH_HOME/.env）或在 DSH 凭据库保存 Go 密钥后即可查看',
      'goInvalid': '密钥无效',
      'goUnentitled': '此密钥未开通 Go',
      'goOpenConsole': 'OpenCode 控制台',
      'goOpenConsoleHint': '在新标签页打开 OpenCode 控制台',
      'goNote': '数据来自 OpenCode Go 用量接口，每分钟刷新',
      'goCapsuleLabel': 'Go · 5h',
      'goSummary': 'OpenCode Go 5 小时窗口已用 {percent}%，{reset}',
    };

    const en = {
      'today': 'Today',
      'loading': 'Loading…',
      'refreshing': 'Refreshing…',
      'staleHint': 'Refresh failed; showing the last result',
      'staleShort': 'refresh failed',
      'signedOut': 'Signed out',
      'unavailable': 'Unavailable',
      'budget': 'Budget',
      'budgetUnset': 'No budget set',
      'quotaMismatch': 'Budget currency mismatch',
      'signedOutBudget': 'Set a budget after signing in',
      'used': 'Used {percent}%',
      'quotaSet': '{used} · {budget} {amount}',
      'summary': 'Today\'s token usage {tokens}, account balance {balance}. {quota}',
      'tooltip': '{today} {tokens} tokens (input {input} · output {output} · cache {cache}) | balance {balance} | {quota} | click for the last 7 days',
      'weekTitle': 'Last 7 days',
      'includesToday': 'includes today',
      'weekTokens': '7-day tokens',
      'weekCost': 'Est. spend',
      'todayRow': 'Today',
      'yesterdayRow': 'Yesterday',
      'balanceLabel': 'Balance',
      'openConsole': 'DeepSeek usage',
      'openConsoleHint': 'Open the DeepSeek usage console in a new tab',
      'estimateNote': 'Counts only official DeepSeek providers; spend is estimated from configured prices, not a platform invoice',
      'priceHint': 'Estimated at {input}/M input, {output}/M output, {cacheRead}/M cache read; peak hours ×{peak}',
      'emptyWeek': 'No usage in the last 7 days',
      'close': 'Close',
      'sourceLabel': 'Usage source',
      'sourceDeepseek': 'DeepSeek',
      'sourceOpencode': 'OpenCode Go',
      'goTitle': 'OpenCode Go usage',
      'goRolling': '5-hour rolling',
      'goWeekly': 'This week',
      'goMonthly': 'This month',
      'goResetsIn': 'resets in {time}',
      'goResetAt': 'resets',
      'goResetSoon': 'resets soon',
      'goRemaining': '{hours}h {minutes}m',
      'goRemainingMinutes': '{minutes}m',
      'goOk': 'OK',
      'goLimited': 'Limit reached',
      'goUnconfigured': 'OpenCode Go key not configured',
      'goUnconfiguredShort': 'Not set up',
      'goUnconfiguredHint': 'Set OPENCODE_GO_API_KEY (launch environment, project .env, or $DSH_HOME/.env) or save your Go key in DSH credentials to see usage here',
      'goInvalid': 'Invalid key',
      'goUnentitled': 'Go is not active for this key',
      'goOpenConsole': 'OpenCode Console',
      'goOpenConsoleHint': 'Open the OpenCode Console in a new tab',
      'goNote': 'Meters come from the OpenCode Go usage API and refresh every minute',
      'goCapsuleLabel': 'Go · 5h',
      'goSummary': 'OpenCode Go 5-hour window {percent}% used, {reset}',
    };

    /**
     * Compact a non-negative token count for the capsule: M above one million,
     * K above one thousand, with one decimal so 18.5M does not read as 19M.
     * @param value - token count.
     * @returns compact display text.
     */
    function formatTokens(value) {
      const count = Math.max(0, Number(value) || 0);
      if (count >= 999950) return `${(count / 1000000).toFixed(1)}M`;
      if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
      return String(Math.round(count));
    }

    /**
     * Group one exact count for tooltips.
     * @param value - token count.
     * @returns grouped integer text in the browser locale.
     */
    function formatExactTokens(value) {
      return Math.max(0, Math.round(Number(value) || 0)).toLocaleString();
    }

    /**
     * Format one money amount with two decimals.
     * @param amount - numeric amount.
     * @param currency - 'CNY' or 'USD'.
     * @returns localized currency text.
     */
    function formatMoney(amount, currency) {
      const value = Number(amount);
      if (!Number.isFinite(value)) return '—';
      const symbol = currency === 'USD' ? '$' : '¥';
      return `${symbol}${value.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }

    /**
     * Format an estimated spend, keeping sub-cent days honest.
     * @param amount - estimated amount.
     * @param currency - 'CNY' or 'USD'.
     * @returns currency text.
     */
    function formatCost(amount, currency) {
      const value = Math.max(0, Number(amount) || 0);
      if (value > 0 && value < 0.01) return `<${currency === 'USD' ? '$' : '¥'}0.01`;
      return formatMoney(value, currency);
    }

    /**
     * Format a per-million-token price for the estimate hint.
     * @param price - price per million tokens.
     * @param currency - 'CNY' or 'USD'.
     * @returns compact currency text.
     */
    function formatPrice(price, currency) {
      const value = Math.max(0, Number(price) || 0);
      const symbol = currency === 'USD' ? '$' : '¥';
      return `${symbol}${value.toLocaleString(undefined, { maximumFractionDigits: 3 })}`;
    }

    /**
     * Clamp a usage percentage to the 0–100 whole numbers the Go API promises.
     * @param value - raw `percent` field.
     * @returns an integer between 0 and 100.
     */
    function clampPercent(value) {
      const number = Number(value);
      return Number.isFinite(number) ? Math.min(100, Math.max(0, Math.round(number))) : 0;
    }

    /**
     * Bar colour for one usage ratio: danger from 90%, warn from 70%.
     * @param ratio - usage ratio between 0 and 1.
     * @returns the `data-tone` value used by the shared track styles.
     */
    function toneOf(ratio) {
      return ratio >= 0.9 ? 'danger' : ratio >= 0.7 ? 'warn' : 'normal';
    }

    /**
     * Human countdown to one ISO reset time, rounded to whole minutes.
     * @param iso - ISO 8601 timestamp from the Go API.
     * @param t - localized translator.
     * @returns countdown text, or an empty string for an unparsable time.
     */
    function formatRemaining(iso, t) {
      const target = new Date(iso).getTime();
      if (!Number.isFinite(target)) return '';
      const ms = target - Date.now();
      if (ms <= 60000) return t('goResetSoon');
      const minutes = Math.round(ms / 60000);
      if (minutes < 60) return t('goRemainingMinutes', { minutes: String(minutes) });
      return t('goRemaining', {
        hours: String(Math.floor(minutes / 60)),
        minutes: String(minutes % 60),
      });
    }

    /**
     * Local `M/D HH:mm` label for one ISO reset time, used in row tooltips.
     * @param iso - ISO 8601 timestamp from the Go API.
     * @returns local time text, or an empty string for an unparsable time.
     */
    function formatResetAt(iso) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      const pad = (part) => String(part).padStart(2, '0');
      return `${String(date.getMonth() + 1)}/${String(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    /**
     * Read the remembered source, defaulting to DeepSeek when storage is
     * unavailable or holds an unknown value.
     * @returns `'deepseek'` or `'opencode'`.
     */
    function readStoredSource() {
      try {
        return window.localStorage.getItem(SOURCE_KEY) === 'opencode' ? 'opencode' : 'deepseek';
      } catch {
        return 'deepseek';
      }
    }

    /**
     * Sum the wallets the quota budget applies to. Only the configured
     * currency is comparable with `budget`; when the account holds none, the
     * available wallets are shown without a percentage.
     * @param balance - Host balance view.
     * @param preferred - configured budget currency.
     * @returns `{ amount, currency, matched }`, or null when the balance is not
     * ready or the account holds no wallets.
     */
    function walletTotal(balance, preferred) {
      if (balance === null || balance === undefined || balance.status !== 'ready') return null;
      const wallets = (Array.isArray(balance.wallets) ? balance.wallets : [])
        .concat(Array.isArray(balance.bonusWallets) ? balance.bonusWallets : [])
        .filter(wallet => wallet && typeof wallet.currency === 'string');
      if (wallets.length === 0) return null;
      const matching = wallets.filter(wallet => wallet.currency === preferred);
      const chosen = matching.length > 0 ? matching : wallets;
      const currency = chosen[0].currency === 'USD' ? 'USD' : 'CNY';
      const amount = chosen.reduce((sum, wallet) => sum + (Number(wallet.balance) || 0), 0);
      return { amount, currency, matched: matching.length > 0 };
    }

    /**
     * Short `M/D` label for one Host day key.
     * @param key - `YYYY-MM-DD`.
     * @returns compact date text.
     */
    function shortDay(key) {
      const parts = String(key).split('-');
      if (parts.length < 3) return String(key);
      return `${Number(parts[1])}/${Number(parts[2])}`;
    }

    /**
     * Render the capsule and own its popover: polling, hover intent, pinning,
     * positioning, dismissal, and focus restoration. Registers document/window
     * listeners and timers while mounted, and portals the open popover to
     * `document.body` so sidebar clipping cannot hide it.
     * @param props - slot props: the localized translator plus the footer `wide` flag.
     * @returns the capsule element and, when open, the portaled popover.
     */
    function UsagePill(props) {
      const t = props.t;
      const wide = props.wide !== false;
      const [view, setView] = React.useState(null);
      const [state, setState] = React.useState('loading');
      const [pending, setPending] = React.useState(false);
      const [open, setOpen] = React.useState(false);
      const [pinned, setPinned] = React.useState(false);
      const [position, setPosition] = React.useState(null);
      const anchorRef = React.useRef(null);
      const buttonRef = React.useRef(null);
      const popoverRef = React.useRef(null);
      const closeTimer = React.useRef(0);
      const openTimer = React.useRef(0);
      const focusOnce = React.useRef(false);
      const loadRef = React.useRef(null);
      const [source, setSource] = React.useState(readStoredSource);
      const [go, setGo] = React.useState(null);
      const [goState, setGoState] = React.useState('loading');

      /**
       * Trigger the latest loader published by the polling effect.
       * @returns nothing; the refetch runs in the background.
       */
      const refreshNow = React.useCallback(() => {
        const load = loadRef.current;
        if (typeof load === 'function') void load();
      }, []);

      /**
       * Own the polling lifecycle: fetch the Host state, re-arm a timeout at
       * the Host's `refreshSeconds`, and refetch when the tab becomes visible
       * or regains focus.
       * @returns a cleanup that stops the timer and removes the listeners.
       */
      React.useEffect(() => {
        let disposed = false;
        let timer = 0;
        let running = false;
        let refreshMs = 60000;

        /**
         * Fetch one Host snapshot without overlapping requests. A failed poll
         * keeps the last good view and flags it stale, so the capsule never
         * blanks out during a transient error.
         * @returns a promise that settles once the request and rescheduling end.
         */
        const load = async () => {
          if (disposed || running) return;
          running = true;
          window.clearTimeout(timer);
          setPending(true);
          try {
            const response = await fetch(new URL(STATE_PATH, document.baseURI), {
              method: 'GET',
              credentials: 'same-origin',
              cache: 'no-store',
              headers: { accept: 'application/json' },
              ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(30000) } : {}),
            });
            if (!response.ok) throw new Error(`usage state HTTP ${String(response.status)}`);
            const data = await response.json();
            if (disposed) return;
            setView(data);
            setState('ready');
            const seconds = Number(data.refreshSeconds);
            if (Number.isFinite(seconds) && seconds > 0) {
              refreshMs = Math.min(MAX_REFRESH_MS, Math.max(MIN_REFRESH_MS, seconds * 1000));
            }
            // A zero watermark means the Host ledger is still empty (the
            // backfill failed or is retrying); ask again soon.
            if (Number(data.updatedAt) === 0) refreshMs = 5000;
          } catch {
            if (!disposed) setState(previous => (previous === 'ready' ? 'stale' : 'error'));
          } finally {
            running = false;
            if (!disposed) {
              setPending(false);
              timer = window.setTimeout(load, refreshMs);
            }
          }
        };

        /**
         * Refetch only when the document is visible again, so a background tab
         * does not keep the Host busy.
         * @returns nothing; the refetch runs in the background.
         */
        const onVisible = () => {
          if (document.visibilityState === 'visible') void load();
        };

        loadRef.current = load;
        void load();
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);
        return () => {
          disposed = true;
          window.clearTimeout(timer);
          document.removeEventListener('visibilitychange', onVisible);
          window.removeEventListener('focus', onVisible);
        };
      }, []);

      /**
       * Switch the visible source and remember it, so the capsule reopens on
       * the same tab next time.
       * @param next - `'deepseek'` or `'opencode'`.
       * @returns nothing.
       */
      const selectSource = React.useCallback((next) => {
        setSource(next);
        try {
          window.localStorage.setItem(SOURCE_KEY, next);
        } catch {
          // Storage is unavailable: the choice lasts for this mount only.
        }
      }, []);

      /**
       * Poll the OpenCode Go meters only while the Go tab is selected. The
       * effect restarts on a source change or when the popover opens, giving an
       * immediate read for the new tab; the Host serves a one-minute cache.
       * @returns a cleanup that stops the timer.
       */
      React.useEffect(() => {
        if (source !== 'opencode') return;
        let disposed = false;
        let timer = 0;
        let running = false;

        /**
         * Fetch one Go snapshot without overlapping requests; a failure keeps
         * the last good view and flags it stale.
         * @returns nothing; the request runs in the background.
         */
        const load = async () => {
          if (disposed || running) return;
          running = true;
          try {
            const response = await fetch(new URL(GO_PATH, document.baseURI), {
              method: 'GET',
              credentials: 'same-origin',
              cache: 'no-store',
              headers: { accept: 'application/json' },
              ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(30000) } : {}),
            });
            if (!response.ok) throw new Error(`OpenCode Go HTTP ${String(response.status)}`);
            const data = await response.json();
            if (disposed) return;
            setGo(data);
            setGoState('ready');
          } catch {
            if (!disposed) setGoState((previous) => (previous === 'ready' ? 'stale' : 'error'));
          } finally {
            running = false;
            if (!disposed) timer = window.setTimeout(load, GO_REFRESH_MS);
          }
        };

        void load();
        return () => {
          disposed = true;
          window.clearTimeout(timer);
        };
      }, [source, open]);

      /**
       * Cancel a pending hover-close timer, if one is armed.
       * @returns nothing.
       */
      const clearClose = React.useCallback(() => {
        if (closeTimer.current !== 0) {
          window.clearTimeout(closeTimer.current);
          closeTimer.current = 0;
        }
      }, []);

      /**
       * Cancel a pending hover-intent open timer, if one is armed.
       * @returns nothing.
       */
      const clearOpen = React.useCallback(() => {
        if (openTimer.current !== 0) {
          window.clearTimeout(openTimer.current);
          openTimer.current = 0;
        }
      }, []);

      /**
       * Close the popover, drop the pin, and optionally return focus to the
       * capsule button when the dialog or one of its children had focus.
       * @param returnFocus - true to move focus back to the capsule button.
       * @returns nothing.
       */
      const closePopover = React.useCallback((returnFocus) => {
        const active = document.activeElement;
        const inside = popoverRef.current !== null
          && (popoverRef.current === active || popoverRef.current.contains(active));
        setOpen(false);
        setPinned(false);
        if (returnFocus && inside) buttonRef.current?.focus();
      }, []);

      /**
       * Arm the hover-close grace period, which lets the pointer travel from
       * the capsule into the popover without losing it. Pinned popovers stay.
       * @returns nothing.
       */
      const scheduleClose = React.useCallback(() => {
        if (pinned) return;
        clearClose();
        closeTimer.current = window.setTimeout(() => {
          setOpen(false);
          setPinned(false);
        }, HOVER_CLOSE_MS);
      }, [pinned, clearClose]);

      /**
       * Refresh on open only when the visible snapshot is older than 15 s, so
       * opening the popover does not refetch data the capsule just received.
       * @returns nothing; the refetch, when needed, runs in the background.
       */
      const refreshIfStale = React.useCallback(() => {
        if (view === null || Date.now() - (Number(view.updatedAt) || 0) > 15000) refreshNow();
      }, [view, refreshNow]);

      /**
       * Arm the 300 ms hover intent, then open the popover unpinned and
       * refresh stale data.
       * @returns nothing.
       */
      const scheduleOpen = React.useCallback(() => {
        clearClose();
        if (open) return;
        clearOpen();
        openTimer.current = window.setTimeout(() => {
          openTimer.current = 0;
          setOpen(true);
          setPinned(false);
          refreshIfStale();
        }, HOVER_OPEN_MS);
      }, [open, clearClose, clearOpen, refreshIfStale]);

      /**
       * Pointer-left handler: cancel a pending open and start the close grace
       * period.
       * @returns nothing.
       */
      const handleLeave = React.useCallback(() => {
        clearOpen();
        scheduleClose();
      }, [clearOpen, scheduleClose]);

      /**
       * Click handler: pin the popover open with fresh data, or close it when
       * it is already open.
       * @returns nothing.
       */
      const toggle = () => {
        clearOpen();
        clearClose();
        if (open) {
          setOpen(false);
          setPinned(false);
          return;
        }
        setPinned(true);
        setOpen(true);
        refreshNow();
      };

      /**
       * While open, listen for dismissal: a pointerdown outside the capsule
       * and popover closes it, Escape closes it and restores focus.
       * @returns a cleanup that removes both listeners.
       */
      React.useEffect(() => {
        if (!open) return;
        /**
         * Capture-phase pointerdown observer that closes on outside clicks.
         * @param event - pointerdown event from anywhere in the document.
         * @returns nothing.
         */
        const onPointerDown = (event) => {
          const target = event.target;
          if (anchorRef.current?.contains(target)) return;
          if (popoverRef.current?.contains(target)) return;
          closePopover(false);
        };
        /**
         * Keydown observer that closes the popover on Escape.
         * @param event - keydown event from anywhere in the document.
         * @returns nothing.
         */
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          closePopover(true);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open, closePopover]);

      /**
       * Position the fixed popover from the capsule rect: clamp inside the
       * viewport, flip above the capsule, and re-measure on resize/scroll.
       * @returns a cleanup that cancels a queued frame and removes listeners.
       */
      React.useLayoutEffect(() => {
        if (!open) {
          setPosition(null);
          return;
        }
        let frame = 0;
        /**
         * Measure the anchor and publish a new position only when it changed,
         * so repeated scroll events do not cause extra renders.
         * @returns nothing; position state is updated only on a real change.
         */
        const update = () => {
          const node = anchorRef.current;
          if (node === null) return;
          const rect = node.getBoundingClientRect();
          const width = Math.min(POPOVER_WIDTH, window.innerWidth - 24);
          const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
          const bottom = Math.max(12, window.innerHeight - rect.top + 10);
          setPosition(previous => previous !== null
            && previous.width === width
            && previous.left === left
            && previous.bottom === bottom
            ? previous
            : { width, left, bottom });
        };
        /**
         * Coalesce resize/scroll bursts into a single measurement per frame.
         * @returns nothing; the measurement runs on the next animation frame.
         */
        const schedule = () => {
          if (frame !== 0) return;
          frame = window.requestAnimationFrame(() => {
            frame = 0;
            update();
          });
        };
        update();
        window.addEventListener('resize', schedule);
        window.addEventListener('scroll', schedule, true);
        return () => {
          if (frame !== 0) window.cancelAnimationFrame(frame);
          window.removeEventListener('resize', schedule);
          window.removeEventListener('scroll', schedule, true);
        };
      }, [open]);

      /**
       * Once a pinned popover has a position, move focus into the dialog a
       * single time so Escape and screen readers reach it; hover opens stay
       * focus-neutral.
       * @returns nothing.
       */
      React.useLayoutEffect(() => {
        if (!open) {
          focusOnce.current = false;
          return;
        }
        if (!pinned || focusOnce.current || position === null) return;
        const node = popoverRef.current;
        if (node === null) return;
        focusOnce.current = true;
        try { node.focus({ preventScroll: true }); } catch { node.focus(); }
      }, [open, pinned, position]);

      /**
       * Clear any open/close timer still armed when the capsule unmounts.
       * @returns nothing.
       */
      React.useEffect(() => () => {
        clearClose();
        clearOpen();
      }, [clearClose, clearOpen]);

      const tokens = view?.tokens;
      const total = Number(tokens?.total) || 0;
      const tokensText = state === 'error' ? '—' : view === null ? '…' : formatTokens(total);
      const wallet = view === null ? null : walletTotal(view.balance, view.quota?.currency ?? 'CNY');
      const accountStatus = view?.balance?.status;
      let balanceText;
      if (state === 'error') balanceText = t('unavailable');
      else if (view === null) balanceText = t('loading');
      else if (accountStatus === 'signed-out') balanceText = t('signedOut');
      else if (accountStatus === 'unavailable') balanceText = t('unavailable');
      else if (wallet === null) balanceText = t('unavailable');
      else balanceText = formatMoney(wallet.amount, wallet.currency);

      const budget = Number(view?.quota?.budget) || 0;
      const hasQuota = wallet !== null && wallet.matched && budget > 0;
      const ratio = !hasQuota || wallet === null
        ? 0
        : Math.min(1, Math.max(0, (budget - wallet.amount) / budget));
      const percent = Math.round(ratio * 100);
      const tone = ratio >= 0.9 ? 'danger' : ratio >= 0.7 ? 'warn' : 'normal';
      const budgetText = hasQuota && wallet !== null ? formatMoney(budget, wallet.currency) : '';
      let quotaText;
      if (hasQuota) {
        quotaText = t('quotaSet', {
          used: t('used', { percent }),
          budget: t('budget'),
          amount: budgetText,
        });
      } else if (view === null) {
        quotaText = t('loading');
      } else if (accountStatus === 'signed-out') {
        quotaText = t('signedOutBudget');
      } else if (accountStatus !== 'ready' || wallet === null) {
        quotaText = t('unavailable');
      } else if (budget <= 0) {
        quotaText = t('budgetUnset');
      } else {
        quotaText = t('quotaMismatch');
      }
      const summary = t('summary', { tokens: tokensText, balance: balanceText, quota: quotaText });
      const tooltip = t('tooltip', {
        today: t('today'),
        tokens: formatExactTokens(total),
        input: formatExactTokens(tokens?.input),
        output: formatExactTokens(tokens?.output),
        cache: formatExactTokens((Number(tokens?.cacheRead) || 0) + (Number(tokens?.cacheWrite) || 0)),
        balance: balanceText,
        quota: quotaText,
      }) + (pending ? `\n${t('refreshing')}` : '') + (state === 'stale' ? `\n${t('staleHint')}` : '');

      // The Go tab collapses to the 5-hour rolling meter: the capsule shows its
      // percentage, a reset countdown, and the same warn/danger bar thresholds.
      const isGo = source === 'opencode';
      const rolling = go?.usage?.rolling ?? null;
      const goReady = go?.status === 'ready' && rolling !== null;
      const goPercent = goReady ? clampPercent(rolling.percent) : 0;
      const goLimited = rolling?.status === 'rate-limited';
      const goReset = goReady && rolling.resetsAt ? formatRemaining(rolling.resetsAt, t) : '';
      const goValueText = go === null
        ? (goState === 'error' ? '—' : '…')
        : goReady
          ? `${String(goPercent)}%`
          : '—';
      const goRightText = go === null
        ? t('loading')
        : go.status === 'unconfigured'
          ? t('goUnconfiguredShort')
          : go.status === 'invalid'
            ? t('goInvalid')
            : go.status === 'unentitled'
              ? (go.message || t('goUnentitled'))
              : go.status === 'unavailable' || !goReady
                ? t('unavailable')
                : goLimited
                  ? t('goLimited')
                  : goReset !== ''
                    ? t('goResetsIn', { time: goReset })
                    : '';
      const activeRatio = isGo ? goPercent / 100 : ratio;
      const activeTone = isGo ? toneOf(activeRatio) : tone;
      const activeHasTrack = isGo ? goReady : hasQuota;
      const activePercent = isGo ? goPercent : percent;
      const goSummary = goReady
        ? t('goSummary', {
          percent: String(goPercent),
          reset: goLimited ? t('goLimited') : goReset !== '' ? t('goResetsIn', { time: goReset }) : '',
        })
        : `${t('goTitle')} · ${goRightText}`;
      const activeTooltip = isGo
        ? `${t('goTitle')} · ${t('goRolling')} ${goValueText}${goRightText !== '' ? ` · ${goRightText}` : ''}`
          + (goState === 'stale' ? `\n${t('staleHint')}` : '')
        : tooltip;
      const activeSummary = isGo ? goSummary : summary;
      const activeState = isGo ? goState : state;
      const activePending = isGo ? goState === 'loading' : pending;

      const capsule = wide
        ? h('div', {
          ref: anchorRef,
          className: 'dsh-usage-pill-root',
          'data-open': open,
          onMouseEnter: scheduleOpen,
          onMouseLeave: handleLeave,
        },
          h('style', null, STYLES),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: 'dsh-usage-pill',
            'data-status': activeState,
            'data-pending': activePending,
            'aria-busy': activePending,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': 'dsh-usage-pill-popover',
            title: open ? undefined : activeTooltip,
            'aria-label': activeSummary,
            onClick: toggle,
          },
            h('span', { className: 'dsh-usage-pill-line' },
              h('span', { className: 'dsh-usage-pill-label' }, isGo ? t('goCapsuleLabel') : t('today')),
              h('span', { className: 'dsh-usage-pill-tokens' }, isGo ? goValueText : tokensText),
              isGo
                ? null
                : h('span', { className: 'dsh-usage-pill-separator', 'aria-hidden': 'true' }, '·'),
              h('span', { className: 'dsh-usage-pill-balance' }, isGo ? goRightText : balanceText)
            ),
            activeHasTrack
              ? h('span', { className: 'dsh-usage-pill-track', 'aria-hidden': 'true' },
                h('span', {
                  className: 'dsh-usage-pill-fill',
                  'data-tone': activeTone,
                  style: { width: `${String(activePercent)}%` },
                })
              )
              : null,
            isGo
              ? null
              : hasQuota
                ? h('span', { className: 'dsh-usage-pill-meta' },
                  h('span', null, t('used', { percent })),
                  h('span', { className: 'dsh-usage-pill-budget' }, `${t('budget')} ${budgetText}`)
                )
                : null
          )
        )
        : h('div', {
          ref: anchorRef,
          className: 'dsh-usage-pill-rail-root',
          'data-open': open,
          onMouseEnter: scheduleOpen,
          onMouseLeave: handleLeave,
        },
          h('style', null, STYLES),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: 'dsh-usage-pill-rail',
            'data-tone': activeTone,
            style: { '--dsh-usage-ratio': String(activeRatio) },
            title: open ? undefined : activeTooltip,
            'aria-label': activeSummary,
            'aria-busy': pending,
            'data-status': activeState,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': 'dsh-usage-pill-popover',
            onClick: toggle,
          })
        );

      const popoverNode = h('div', {
        id: 'dsh-usage-pill-popover',
        ref: popoverRef,
        className: 'dsh-usage-pop',
        role: 'dialog',
        tabIndex: -1,
        ...(source === 'opencode'
          ? { 'aria-label': t('goTitle') }
          : { 'aria-labelledby': 'dsh-usage-pill-popover-title' }),
        style: { width: position?.width, left: position?.left, bottom: position?.bottom },
        onMouseEnter: clearClose,
        onMouseLeave: scheduleClose,
      }, source === 'opencode'
        ? renderGoBody(t, go, goState, source, selectSource, () => closePopover(true))
        : renderPopoverBody(t, view, state, source, selectSource, () => closePopover(true)));
      const popover = open && position !== null
        ? (ReactDOM !== null && ReactDOM !== undefined && typeof ReactDOM.createPortal === 'function'
          ? ReactDOM.createPortal(popoverNode, document.body)
          : popoverNode)
        : null;

      return h(React.Fragment, null, capsule, popover);
    }

    /**
     * Render the popover header: the two-segment source switch on the left and
     * the close button on the right. The switch is a radio group so arrow keys
     * move between the two sources and screen readers announce the selection.
     * @param t - localized translator.
     * @param source - currently selected source.
     * @param setSource - source setter owned by the capsule.
     * @param onClose - close handler owned by the capsule.
     * @returns the header element.
     */
    function renderSourceSwitch(t, source, setSource, onClose) {
      /**
       * Build one segment button.
       * @param value - source value the segment selects.
       * @param label - localized segment label.
       * @returns the radio-styled button element.
       */
      const segment = (value, label) => h('button', {
        key: value,
        type: 'button',
        role: 'radio',
        className: 'dsh-usage-seg-btn',
        'aria-checked': source === value ? 'true' : 'false',
        tabIndex: source === value ? 0 : -1,
        onClick: () => setSource(value),
        onKeyDown: (event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const group = event.currentTarget.parentElement;
          setSource(value === 'opencode' ? 'deepseek' : 'opencode');
          window.requestAnimationFrame(() => {
            group?.querySelector('[role="radio"][aria-checked="true"]')?.focus();
          });
        },
      }, label);
      return h('div', { key: 'head', className: 'dsh-usage-pop-head' },
        h('div', { className: 'dsh-usage-seg', role: 'radiogroup', 'aria-label': t('sourceLabel') },
          segment('deepseek', t('sourceDeepseek')),
          segment('opencode', t('sourceOpencode'))),
        h('button', {
          type: 'button',
          className: 'dsh-usage-pop-close',
          'aria-label': t('close'),
          onClick: onClose,
        }, '×'));
    }

    /**
     * Build the OpenCode Go body: the 5-hour rolling meter as a hero (value,
     * bar, reset countdown), weekly and monthly rows, status, and the console
     * link; unconfigured, invalid, and unentitled keys get an explanatory hint.
     * @param t - localized translator.
     * @param go - Host Go snapshot, or null while loading.
     * @param goState - fetch state (`loading`, `ready`, `stale`, `error`).
     * @param source - currently selected source.
     * @param setSource - source setter owned by the capsule.
     * @param onClose - close handler owned by the capsule.
     * @returns an array of popover child elements; no DOM is created directly.
     */
    function renderGoBody(t, go, goState, source, setSource, onClose) {
      const usage = go?.usage ?? {};
      const rolling = usage.rolling ?? null;
      const ready = go?.status === 'ready' && rolling !== null;
      const loading = go === null && goState !== 'error';
      const failed = go === null && goState === 'error';
      const percent = ready ? clampPercent(rolling.percent) : 0;
      const limited = rolling?.status === 'rate-limited';
      const resetText = ready && rolling.resetsAt ? formatRemaining(rolling.resetsAt, t) : '';
      const resetsIn = resetText !== '' ? t('goResetsIn', { time: resetText }) : '';
      const hint = loading
        ? t('loading')
        : failed
          ? t('unavailable')
          : go?.status === 'unconfigured'
            ? t('goUnconfigured')
            : go?.status === 'invalid'
              ? t('goInvalid')
              : go?.status === 'unentitled'
                ? (go.message || t('goUnentitled'))
                : go?.status === 'unavailable'
                  ? t('unavailable')
                  : limited
                    ? `${t('goLimited')}${resetsIn !== '' ? ` · ${resetsIn}` : ''}`
                    : resetsIn;
      const statusTone = failed || go?.status === 'invalid' || go?.status === 'unentitled' || go?.status === 'unavailable'
        ? 'danger'
        : limited || go?.status === 'unconfigured'
          ? 'warn'
          : 'ok';
      const statusLabel = loading
        ? t('loading')
        : failed
          ? t('unavailable')
          : go?.status === 'unconfigured'
            ? t('goUnconfiguredShort')
            : go?.status === 'invalid'
              ? t('goInvalid')
              : go?.status === 'unentitled'
                ? t('goUnentitled')
                : go?.status === 'unavailable'
                  ? t('unavailable')
                  : ready
                    ? (limited ? t('goLimited') : t('goOk'))
                    : hint;

      /**
       * Build one secondary meter row (label, bar, percentage).
       * @param meter - normalized meter, or null when absent.
       * @param label - localized meter label.
       * @returns the row element.
       */
      const meterRow = (meter, label) => {
        const value = meter === null ? 0 : clampPercent(meter.percent);
        return h('div', {
          className: 'dsh-usage-go-row',
          title: meter !== null && meter.resetsAt
            ? `${label} · ${formatResetAt(meter.resetsAt)} ${t('goResetAt')}`
            : label,
        },
          h('span', { className: 'dsh-usage-go-label' }, label),
          h('span', { className: 'dsh-usage-pop-track', 'aria-hidden': 'true' },
            h('span', {
              className: 'dsh-usage-pop-fill',
              'data-tone': meter !== null && meter.status === 'rate-limited' ? 'danger' : toneOf(value / 100),
              style: { width: `${String(value)}%` },
            })),
          h('span', { className: 'dsh-usage-go-value' }, meter === null ? '—' : `${String(value)}%`));
      };

      return [
        renderSourceSwitch(t, source, setSource, onClose),
        h('div', { key: 'hero', className: 'dsh-usage-go-hero' },
          h('div', { className: 'dsh-usage-go-hero-head' },
            h('span', { className: 'dsh-usage-go-hero-label' }, t('goRolling')),
            h('span', { className: 'dsh-usage-pop-value' }, loading ? '…' : ready ? `${String(percent)}%` : '—')),
          h('span', { className: 'dsh-usage-pop-track dsh-usage-go-hero-track', 'aria-hidden': 'true' },
            h('span', {
              className: 'dsh-usage-pop-fill dsh-usage-go-hero-fill',
              'data-tone': toneOf(percent / 100),
              style: { width: `${String(percent)}%` },
            })),
          h('div', { className: 'dsh-usage-go-hero-hint' }, hint)),
        ready
          ? h('div', { key: 'meters', className: 'dsh-usage-go-rows' },
              meterRow(usage.weekly ?? null, t('goWeekly')),
              meterRow(usage.monthly ?? null, t('goMonthly')))
          : go?.status === 'unconfigured'
            ? h('div', { key: 'hint', className: 'dsh-usage-pop-empty' }, t('goUnconfiguredHint'))
            : null,
        h('div', { key: 'foot', className: 'dsh-usage-pop-foot' },
          h('span', { className: 'dsh-usage-go-status', 'data-tone': statusTone },
            h('span', { className: 'dsh-usage-go-dot', 'aria-hidden': 'true' }),
            statusLabel),
          h('a', {
            className: 'dsh-usage-pop-link',
            href: GO_CONSOLE_URL,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': t('goOpenConsoleHint'),
          }, t('goOpenConsole'), h('span', { 'aria-hidden': 'true', className: 'dsh-usage-pop-arrow' }, '↗'))),
        h('div', { key: 'note', className: 'dsh-usage-pop-note' },
          goState === 'stale' ? `${t('goNote')} · ${t('staleShort')}` : t('goNote')),
      ];
    }

    /**
     * Build the DeepSeek popover body: week totals, one bar row per day,
     * balance, and the console link, degrading to loading/empty/error states.
     * @param t - localized translator.
     * @param view - Host state, or null while loading.
     * @param state - fetch state (`loading`, `ready`, `stale`, `error`).
     * @param source - currently selected source.
     * @param setSource - source setter owned by the capsule.
     * @param onClose - close handler owned by the capsule.
     * @returns an array of popover child elements; no DOM is created directly.
     */
    function renderPopoverBody(t, view, state, source, setSource, onClose) {
      const currency = view?.quota?.currency ?? 'CNY';
      const prices = view?.quota?.prices ?? {};
      const days = Array.isArray(view?.days) ? view.days : [];
      const week = view?.week;
      const weekTokens = Number(week?.tokens?.total) || 0;
      const weekCost = Number(week?.cost) || 0;
      const wallet = view === null ? null : walletTotal(view.balance, currency);
      const candidateUrl = view?.links?.usageUrl;
      // Only host-provided http(s) URLs are rendered as an anchor.
      const usageUrl = typeof candidateUrl === 'string' && /^https?:\/\//i.test(candidateUrl)
        ? candidateUrl
        : undefined;
      const max = Math.max(1, ...days.map(day => Number(day?.tokens?.total) || 0));
      const hasAny = days.some(day => (Number(day?.tokens?.total) || 0) > 0);
      const priceHint = t('priceHint', {
        input: formatPrice(prices.input, currency),
        output: formatPrice(prices.output, currency),
        cacheRead: formatPrice(prices.cacheRead, currency),
        peak: String(view?.quota?.peakMultiplier ?? 2),
      });

      const loading = view === null && state !== 'error';
      const failed = view === null && state === 'error';
      const summaryTokens = loading ? '…' : failed ? '—' : formatTokens(weekTokens);
      const summaryCost = loading ? '…' : failed ? '—' : formatCost(weekCost, currency);
      const span = days.length >= 2
        ? `${shortDay(days[0].key)} – ${shortDay(days[days.length - 1].key)}`
        : '';
      const baseRange = span === '' ? t('includesToday') : `${span} · ${t('includesToday')}`;
      const rangeText = state === 'stale' ? `${baseRange} · ${t('staleShort')}` : baseRange;

      const rows = days.map((day, index) => {
        const dayTotal = Number(day?.tokens?.total) || 0;
        const width = dayTotal > 0 ? Math.max(3, Math.round((dayTotal / max) * 100)) : 0;
        const isToday = index === days.length - 1;
        const isYesterday = index === days.length - 2;
        const label = isToday ? t('todayRow') : isYesterday ? t('yesterdayRow') : shortDay(day?.key);
        return h('div', {
          key: String(day?.key ?? index),
          className: 'dsh-usage-pop-row',
          'data-today': isToday ? '' : undefined,
          title: `${String(day?.key ?? '')} · ${formatExactTokens(dayTotal)} tokens`,
        },
          h('span', { className: 'dsh-usage-pop-day' }, label),
          h('span', { className: 'dsh-usage-pop-track', 'aria-hidden': 'true' },
            h('span', { className: 'dsh-usage-pop-fill', style: { width: `${String(width)}%` } })
          ),
          h('span', { className: 'dsh-usage-pop-tokens' }, formatTokens(dayTotal)),
          h('span', { className: 'dsh-usage-pop-cost' }, formatCost(day?.cost, currency))
        );
      });

      return [
        renderSourceSwitch(t, source, setSource, onClose),
        h('div', { key: 'heading', className: 'dsh-usage-pop-heading-block' },
          h('div', { className: 'dsh-usage-pop-title', id: 'dsh-usage-pill-popover-title' }, t('weekTitle')),
          h('div', { className: 'dsh-usage-pop-range' }, rangeText)
        ),
        h('div', { key: 'summary', className: 'dsh-usage-pop-summary' },
          h('div', { className: 'dsh-usage-pop-metric' },
            h('span', { className: 'dsh-usage-pop-value' }, summaryTokens),
            h('span', { className: 'dsh-usage-pop-label' }, t('weekTokens'))
          ),
          h('div', { className: 'dsh-usage-pop-metric', ...(view?.quota ? { title: priceHint } : {}) },
            h('span', { className: 'dsh-usage-pop-value' }, summaryCost),
            h('span', { className: 'dsh-usage-pop-label' }, t('weekCost'))
          )
        ),
        loading
          ? h('div', { key: 'body', className: 'dsh-usage-pop-empty' }, t('loading'))
          : failed
            ? h('div', { key: 'body', className: 'dsh-usage-pop-empty' }, t('unavailable'))
            : hasAny
              ? h('div', { key: 'body', className: 'dsh-usage-pop-rows' }, rows)
              : h('div', { key: 'body', className: 'dsh-usage-pop-empty' }, t('emptyWeek')),
        h('div', { key: 'foot', className: 'dsh-usage-pop-foot' },
          h('span', { className: 'dsh-usage-pop-balance' },
            wallet !== null
              ? `${t('balanceLabel')} ${formatMoney(wallet.amount, wallet.currency)}`
              : state === 'error'
                ? t('unavailable')
                : t('loading')
          ),
          usageUrl
            ? h('a', {
              className: 'dsh-usage-pop-link',
              href: usageUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              'aria-label': t('openConsoleHint'),
            }, t('openConsole'), h('span', { 'aria-hidden': 'true', className: 'dsh-usage-pop-arrow' }, '↗'))
            : null
        ),
        h('div', { key: 'note', className: 'dsh-usage-pop-note' }, t('estimateNote'))
      ];
    }

    const STYLES = `
      /* The footer-action slot is one nowrap flex row shared with the shipped
         Plugins row, which claims 100% width. The slot outlet sits directly in
         that flex container; since 0.2.3-alpha.2 each list winner is wrapped in
         a display:contents [data-slot-item] root. A descendant match keeps this
         working with and without that wrapper. Stack the outlet's parent so
         both entries keep their native width: full rows while expanded,
         centered boxes in the rail. */
      div:has(> [data-slot='sidebar.footer.action'] .dsh-usage-pill-root) {
        flex-direction: column;
        align-items: stretch;
      }
      div:has(> [data-slot='sidebar.footer.action'] .dsh-usage-pill-rail-root) {
        flex-direction: column;
        align-items: center;
      }
      .dsh-usage-pill-root {
        width: 100%;
        padding: 4px 2px 2px;
        box-sizing: border-box;
      }
      .dsh-usage-pill {
        -webkit-appearance: none;
        appearance: none;
        font: inherit;
        color: inherit;
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin: 0;
        padding: 8px 9px 8px;
        border-radius: 999px;
        border: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1);
        cursor: pointer;
        text-align: left;
        transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
      }
      @media (hover: hover) {
        .dsh-usage-pill:hover {
          background: var(--dsw-alias-interactive-bg-hover);
          border-color: var(--dsw-alias-border-l2);
        }
      }
      .dsh-usage-pill-root[data-open='true'] .dsh-usage-pill {
        border-color: var(--dsw-alias-border-l2);
        background: var(--dsw-alias-interactive-bg-hover);
      }
      .dsh-usage-pill:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px;
      }
      .dsh-usage-pill[data-pending='true'] {
        opacity: 0.75;
      }
      .dsh-usage-pill[data-status='error'] {
        opacity: 0.72;
      }
      .dsh-usage-pill-line {
        display: flex;
        align-items: baseline;
        gap: 5px;
        min-width: 0;
      }
      .dsh-usage-pill-label {
        font-size: 11px;
        line-height: 14px;
        color: var(--dsw-alias-label-secondary);
        flex: none;
      }
      .dsh-usage-pill-tokens {
        font-size: 13px;
        line-height: 15px;
        font-weight: 600;
        color: var(--dsw-alias-label-primary);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsh-usage-pill-separator {
        font-size: 11px;
        color: var(--dsw-alias-label-secondary);
        opacity: 0.55;
      }
      .dsh-usage-pill-balance {
        margin-left: auto;
        min-width: 0;
        font-size: 11px;
        line-height: 14px;
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dsh-usage-pill-track {
        display: block;
        height: 3px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-skeleton);
        overflow: hidden;
      }
      .dsh-usage-pill-fill {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: var(--dsw-alias-brand-primary);
        transition: width 200ms ease;
      }
      .dsh-usage-pill-fill[data-tone='warn'] {
        background: var(--dsw-alias-state-warn-primary);
      }
      .dsh-usage-pill-fill[data-tone='danger'] {
        background: var(--dsw-alias-state-error-primary);
      }
      .dsh-usage-pill-meta {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        min-width: 0;
        font-size: 11px;
        line-height: 13px;
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsh-usage-pill-meta > span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dsh-usage-pill-budget {
        flex: none;
      }
      .dsh-usage-pill-rail-root {
        width: 100%;
        display: flex;
        justify-content: center;
        padding: 4px 0 2px;
      }
      .dsh-usage-pill-rail {
        -webkit-appearance: none;
        appearance: none;
        width: 36px;
        height: 36px;
        padding: 0;
        border: none;
        border-radius: 50%;
        cursor: pointer;
        background: conic-gradient(
          var(--dsh-usage-rail-tone, var(--dsw-alias-brand-primary)) calc(var(--dsh-usage-ratio, 0) * 1turn),
          var(--dsw-alias-bg-skeleton) 0
        );
        position: relative;
      }
      .dsh-usage-pill-rail[data-tone='warn'] {
        --dsh-usage-rail-tone: var(--dsw-alias-state-warn-primary);
      }
      .dsh-usage-pill-rail[data-tone='danger'] {
        --dsh-usage-rail-tone: var(--dsw-alias-state-error-primary);
      }
      .dsh-usage-pill-rail::after {
        content: '';
        position: absolute;
        inset: 5px;
        border-radius: 50%;
        background: var(--dsw-specific-sidebar-fill);
      }
      .dsh-usage-pill-rail:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px;
      }
      .dsh-usage-pill-rail[data-status='error'] {
        opacity: 0.72;
      }
      .dsh-usage-pop {
        position: fixed;
        z-index: 80;
        outline: none;
        box-sizing: border-box;
        padding: 14px;
        border-radius: 14px;
        border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-1);
        box-shadow: var(--dsw-shadow-lv2);
        color: var(--dsw-alias-label-primary);
        max-height: calc(100vh - 24px);
        overflow-y: auto;
        font-size: 12px;
        line-height: 16px;
        animation: dsh-usage-pop-in 120ms ease-out;
      }
      .dsh-usage-pop-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }
      .dsh-usage-pop-heading {
        min-width: 0;
      }
      .dsh-usage-pop-heading-block {
        margin-top: 10px;
      }
      .dsh-usage-seg {
        display: inline-flex;
        gap: 2px;
        padding: 2px;
        border-radius: 8px;
        background: var(--dsw-alias-bg-skeleton);
      }
      .dsh-usage-seg-btn {
        -webkit-appearance: none;
        appearance: none;
        padding: 3px 9px;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font: inherit;
        font-size: 11px;
        line-height: 16px;
        font-weight: 500;
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease;
      }
      .dsh-usage-seg-btn[aria-checked='true'] {
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
      }
      .dsh-usage-seg-btn:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px;
      }
      .dsh-usage-go-hero {
        margin-top: 12px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-usage-go-hero-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }
      .dsh-usage-go-hero-label {
        font-size: 12px;
        line-height: 18px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-usage-go-hero-track {
        margin-top: 6px;
        height: 8px;
      }
      .dsh-usage-go-hero-fill,
      .dsh-usage-go-row .dsh-usage-pop-fill {
        opacity: 1;
      }
      .dsh-usage-pop-fill[data-tone='warn'] {
        background: var(--dsw-alias-state-warn-primary);
      }
      .dsh-usage-pop-fill[data-tone='danger'] {
        background: var(--dsw-alias-state-error-primary);
      }
      .dsh-usage-go-hero-hint {
        margin-top: 6px;
        font-size: 11px;
        line-height: 15px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-usage-go-rows {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px 0 6px;
      }
      .dsh-usage-go-row {
        display: grid;
        grid-template-columns: minmax(40px, auto) minmax(0, 1fr) minmax(36px, auto);
        align-items: center;
        gap: 8px;
      }
      .dsh-usage-go-label {
        font-size: 11px;
        line-height: 14px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-usage-go-value {
        font-size: 11px;
        line-height: 14px;
        text-align: right;
        white-space: nowrap;
        color: var(--dsw-alias-label-primary);
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-go-status {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        overflow: hidden;
        font-size: 11px;
        line-height: 14px;
        color: var(--dsw-alias-label-secondary);
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-usage-go-dot {
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--dsw-alias-brand-primary);
      }
      .dsh-usage-go-status[data-tone='warn'] .dsh-usage-go-dot {
        background: var(--dsw-alias-state-warn-primary);
      }
      .dsh-usage-go-status[data-tone='danger'] .dsh-usage-go-dot {
        background: var(--dsw-alias-state-error-primary);
      }
      .dsh-usage-pop-title {
        font-size: 13px;
        line-height: 18px;
        font-weight: 600;
      }
      .dsh-usage-pop-range {
        margin-top: 1px;
        font-size: 11px;
        line-height: 15px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-usage-pop-close {
        -webkit-appearance: none;
        appearance: none;
        flex: none;
        width: 24px;
        height: 24px;
        padding: 0;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        font-size: 15px;
        line-height: 24px;
        text-align: center;
        cursor: pointer;
      }
      .dsh-usage-pop-close:hover {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      .dsh-usage-pop-close:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px;
      }
      .dsh-usage-pop-summary {
        display: flex;
        gap: 24px;
        margin-top: 12px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-usage-pop-metric {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .dsh-usage-pop-value {
        font-size: 19px;
        line-height: 23px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsh-usage-pop-label {
        font-size: 11px;
        line-height: 14px;
        color: var(--dsw-alias-label-secondary);
        white-space: nowrap;
      }
      .dsh-usage-pop-rows {
        display: flex;
        flex-direction: column;
        gap: 1px;
        padding: 8px 0 4px;
      }
      .dsh-usage-pop-row {
        display: grid;
        grid-template-columns: minmax(56px, auto) minmax(0, 1fr) minmax(44px, auto) minmax(54px, auto);
        align-items: center;
        gap: 8px;
        padding: 4px 6px;
        margin: 0 -6px;
        border-radius: 8px;
        font-variant-numeric: tabular-nums;
      }
      .dsh-usage-pop-row[data-today] {
        background: var(--dsw-alias-bg-skeleton);
      }
      .dsh-usage-pop-day {
        overflow: hidden;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 14px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-usage-pop-row[data-today] .dsh-usage-pop-day {
        color: var(--dsw-alias-label-primary);
        font-weight: 600;
      }
      .dsh-usage-pop-track {
        display: block;
        height: 6px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-skeleton);
        overflow: hidden;
      }
      .dsh-usage-pop-fill {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: var(--dsw-alias-brand-primary);
        opacity: 0.5;
      }
      .dsh-usage-pop-row[data-today] .dsh-usage-pop-fill {
        opacity: 1;
      }
      .dsh-usage-pop-tokens {
        color: var(--dsw-alias-label-primary);
        font-size: 11px;
        line-height: 14px;
        text-align: right;
        white-space: nowrap;
      }
      .dsh-usage-pop-cost {
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 14px;
        text-align: right;
        white-space: nowrap;
      }
      .dsh-usage-pop-empty {
        padding: 18px 0 16px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        text-align: center;
      }
      .dsh-usage-pop-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-top: 10px;
        border-top: 1px solid var(--dsw-alias-border-l1);
      }
      .dsh-usage-pop-balance {
        overflow: hidden;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 14px;
        font-variant-numeric: tabular-nums;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-usage-pop-link {
        display: inline-flex;
        flex: none;
        align-items: center;
        gap: 3px;
        margin: -3px -6px -3px 0;
        padding: 3px 6px;
        border-radius: 6px;
        color: var(--dsw-alias-brand-primary);
        font-size: 11px;
        line-height: 14px;
        text-decoration: none;
        white-space: nowrap;
      }
      .dsh-usage-pop-link:hover {
        background: var(--dsw-alias-interactive-bg-hover);
        text-decoration: underline;
      }
      .dsh-usage-pop-link:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px;
      }
      .dsh-usage-pop-arrow {
        font-size: 12px;
        line-height: 14px;
      }
      .dsh-usage-pop-note {
        margin-top: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 11px;
        line-height: 15px;
      }
      @keyframes dsh-usage-pop-in {
        from {
          opacity: 0;
          transform: translateY(4px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .dsh-usage-pill,
        .dsh-usage-pill-fill,
        .dsh-usage-pop {
          transition: none;
          animation: none;
        }
      }
    `;

    return {
      inject: ['slots', 'locale'],
      /**
       * Register the locale dictionaries and the sidebar footer action; both
       * registrations dispose with the plugin scope.
       * @param ctx - Cordis plugin context (`effect`, `locale`, `slots`).
       * @returns nothing.
       */
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, { zh, en }),
          'dsh-usage-pill: dictionaries',
        );
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'dsh-usage-pill',
          order: 10,
          locale: NS,
        }, UsagePill));
      },
    };
  },
});
