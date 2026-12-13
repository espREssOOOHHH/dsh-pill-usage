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
 * Hovering the capsule for 300 ms opens a seven-day usage popover (daily token
 * bars, estimated spend, current balance) with a link to the DeepSeek usage
 * console. Clicking pins it open; a click outside, Escape, or leaving the
 * hover area (after a 180 ms grace period) closes it. The popover portals to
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
      'estimateNote': 'Token 统计自本机会话日志；消费按配置单价估算，非平台账单',
      'priceHint': '按 输入 {input}/M、输出 {output}/M、缓存读取 {cacheRead}/M 估算；高峰时段 ×{peak}',
      'emptyWeek': '近 7 天暂无用量',
      'close': '关闭',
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
      'estimateNote': 'Tokens come from local Session logs; spend is estimated from configured prices, not a platform invoice',
      'priceHint': 'Estimated at {input}/M input, {output}/M output, {cacheRead}/M cache read; peak hours ×{peak}',
      'emptyWeek': 'No usage in the last 7 days',
      'close': 'Close',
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
            'data-status': state,
            'data-pending': pending,
            'aria-busy': pending,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': 'dsh-usage-pill-popover',
            title: open ? undefined : tooltip,
            'aria-label': summary,
            onClick: toggle,
          },
            h('span', { className: 'dsh-usage-pill-line' },
              h('span', { className: 'dsh-usage-pill-label' }, t('today')),
              h('span', { className: 'dsh-usage-pill-tokens' }, tokensText),
              h('span', { className: 'dsh-usage-pill-separator', 'aria-hidden': 'true' }, '·'),
              h('span', { className: 'dsh-usage-pill-balance' }, balanceText)
            ),
            hasQuota
              ? h('span', { className: 'dsh-usage-pill-track', 'aria-hidden': 'true' },
                h('span', {
                  className: 'dsh-usage-pill-fill',
                  'data-tone': tone,
                  style: { width: `${String(percent)}%` },
                })
              )
              : null,
            hasQuota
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
            style: { '--dsh-usage-ratio': String(ratio) },
            title: open ? undefined : tooltip,
            'aria-label': summary,
            'aria-busy': pending,
            'data-status': state,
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
        'aria-labelledby': 'dsh-usage-pill-popover-title',
        style: { width: position?.width, left: position?.left, bottom: position?.bottom },
        onMouseEnter: clearClose,
        onMouseLeave: scheduleClose,
      }, renderPopoverBody(t, view, state, () => {
        closePopover(true);
      }));
      const popover = open && position !== null
        ? (ReactDOM !== null && ReactDOM !== undefined && typeof ReactDOM.createPortal === 'function'
          ? ReactDOM.createPortal(popoverNode, document.body)
          : popoverNode)
        : null;

      return h(React.Fragment, null, capsule, popover);
    }

    /**
     * Build the popover body: week totals, one bar row per day, balance, and
     * the console link, degrading to loading/empty/error states.
     * @param t - localized translator.
     * @param view - Host state, or null while loading.
     * @param state - fetch state (`loading`, `ready`, `stale`, `error`).
     * @param onClose - close handler owned by the capsule.
     * @returns an array of popover child elements; no DOM is created directly.
     */
    function renderPopoverBody(t, view, state, onClose) {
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
        h('div', { className: 'dsh-usage-pop-head' },
          h('div', { className: 'dsh-usage-pop-heading' },
            h('div', { className: 'dsh-usage-pop-title', id: 'dsh-usage-pill-popover-title' }, t('weekTitle')),
            h('div', { className: 'dsh-usage-pop-range' }, rangeText)
          ),
          h('button', {
            type: 'button',
            className: 'dsh-usage-pop-close',
            'aria-label': t('close'),
            onClick: onClose,
          }, '×')
        ),
        h('div', { className: 'dsh-usage-pop-summary' },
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
          ? h('div', { className: 'dsh-usage-pop-empty' }, t('loading'))
          : failed
            ? h('div', { className: 'dsh-usage-pop-empty' }, t('unavailable'))
            : hasAny
              ? h('div', { className: 'dsh-usage-pop-rows' }, rows)
              : h('div', { className: 'dsh-usage-pop-empty' }, t('emptyWeek')),
        h('div', { className: 'dsh-usage-pop-foot' },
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
        h('div', { className: 'dsh-usage-pop-note' }, t('estimateNote'))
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
          var(--dsw-alias-brand-primary) calc(var(--dsh-usage-ratio, 0) * 1turn),
          var(--dsw-alias-bg-skeleton) 0
        );
        position: relative;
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
