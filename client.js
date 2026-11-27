/**
 * Composer-dock entry: the signed-in account's credit balance.
 *
 * The pill reads the same `account` Remote the Settings → Account page uses,
 * so it needs no API key and sends nothing to the model. It re-reads every
 * five seconds while a task runs and every minute at rest, highlights the
 * amount when a new balance lands, and opens a detail panel on hover, focus,
 * or click. Preferences live in the browser and are edited in Settings.
 */
window.__ModuleLoader__.load({
  id: '@local/check-funds',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    /** Locale namespace owned by this plugin. */
    const NS = 'check-funds'
    /** Panel the trigger's accessible description points at. */
    const PANEL_ID = 'check-funds-panel'
    /** Preference document in browser storage; the suffix resets stale cadence choices once. */
    const PREF_KEY = 'check-funds.preferences.v2'
    /** Refresh cadence while a task runs and while the session is at rest. */
    const FAST_MS = 5 * 1000
    const SLOW_MS = 60 * 1000
    /** How long the amount stays highlighted after a new reading. */
    const FLASH_MS = 700

    const en = {
      title: 'Credit balance',
      toppedUp: 'Topped-up',
      granted: 'Granted',
      updated: 'Updated',
      unavailable: 'Balance unavailable',
      details: 'Balance details',
      'settings.refresh.title': 'Balance refresh',
      'settings.refresh.description': 'When to re-read the balance. On click reads once when the pill first appears and then only when you click it — the lightest mode on Platform requests. While working polls every 5 seconds during a running task and every 60 seconds at rest.',
      'settings.refresh.click': 'On click',
      'settings.refresh.auto': 'While working',
      'settings.refresh.fast': '5 s',
      'settings.refresh.slow': '60 s',
      'settings.refresh.click.hint': 'Reads once when the pill appears, then only on click',
      'settings.refresh.auto.hint': 'Every 5 seconds during a task, every 60 seconds at rest',
      'settings.refresh.fast.hint': 'Every 5 seconds, including at rest',
      'settings.refresh.slow.hint': 'Every 60 seconds',
      'refresh.hint': 'Click the amount to refresh',
      'settings.flash.title': 'Balance highlight',
      'settings.flash.description': 'Briefly highlight the amount in the composer when a new balance arrives.',
      'settings.flash.on': 'On',
      'settings.flash.off': 'Off',
    }
    const zh = {
      title: '账户余额',
      toppedUp: '充值余额',
      granted: '赠金余额',
      updated: '更新于',
      unavailable: '余额不可用',
      details: '余额详情',
      'settings.refresh.title': '余额刷新',
      'settings.refresh.description': '何时重新读取余额。“点击时”会在胶囊首次出现时读取一次，之后只在点击时读取——对 Platform 请求最轻量的模式。“工作中”会在任务运行时每 5 秒读取一次，空闲时每 60 秒读取一次。',
      'settings.refresh.click': '点击时',
      'settings.refresh.auto': '工作中',
      'settings.refresh.fast': '5 秒',
      'settings.refresh.slow': '60 秒',
      'settings.refresh.click.hint': '胶囊出现时读取一次，之后仅在点击时读取',
      'settings.refresh.auto.hint': '任务运行时每 5 秒一次，空闲时每 60 秒一次',
      'settings.refresh.fast.hint': '每 5 秒一次，空闲时也如此',
      'settings.refresh.slow.hint': '每 60 秒一次',
      'refresh.hint': '点击金额即可刷新',
      'settings.flash.title': '余额高亮',
      'settings.flash.description': '新的余额到达时，短暂高亮撰写区中的金额。',
      'settings.flash.on': '开',
      'settings.flash.off': '关',
    }
    const ru = {
      title: 'Баланс кредитов',
      toppedUp: 'Пополнено',
      granted: 'Бонусы',
      updated: 'Обновлено',
      unavailable: 'Баланс недоступен',
      details: 'Детали баланса',
      'settings.refresh.title': 'Обновление баланса',
      'settings.refresh.description': 'Когда перечитывать баланс. «По клику» — один раз при появлении пилюли и дальше только по нажатию: самый щадящий режим для запросов к Platform. «В работе» — раз в 5 секунд во время задачи и раз в 60 секунд в покое.',
      'settings.refresh.click': 'По клику',
      'settings.refresh.auto': 'В работе',
      'settings.refresh.fast': '5 с',
      'settings.refresh.slow': '60 с',
      'settings.refresh.click.hint': 'Один раз при появлении пилюли, дальше только по нажатию',
      'settings.refresh.auto.hint': 'Раз в 5 секунд во время задачи, раз в 60 секунд в покое',
      'settings.refresh.fast.hint': 'Раз в 5 секунд, в том числе в покое',
      'settings.refresh.slow.hint': 'Раз в 60 секунд',
      'refresh.hint': 'Нажмите на сумму, чтобы обновить',
      'settings.flash.title': 'Подсветка баланса',
      'settings.flash.description': 'Кратко подсвечивать сумму в композере, когда приходит новый баланс.',
      'settings.flash.on': 'Вкл',
      'settings.flash.off': 'Выкл',
    }

    const REFRESH_MODES = ['click', 'auto', '5s', '60s']
    const DEFAULT_PREFERENCES = { refresh: 'click', flash: true }

    /** Units of 1e-16 in one currency unit: enough for Platform's 16-decimal wallet strings. */
    const UNIT_SCALE = 16
    /** Units in one cent (0.01), used to truncate the shown amount. */
    const CENT_UNITS = 10n ** BigInt(UNIT_SCALE - 2)

    /**
     * Read the browser-held preferences, accepting only known values.
     * @returns {{ refresh: string, flash: boolean }} normalized preferences.
     */
    function readPreferences() {
      try {
        const raw = window.localStorage.getItem(PREF_KEY)
        if (raw === null) return { ...DEFAULT_PREFERENCES }
        const parsed = JSON.parse(raw)
        return {
          refresh: REFRESH_MODES.includes(parsed.refresh) ? parsed.refresh : DEFAULT_PREFERENCES.refresh,
          flash: typeof parsed.flash === 'boolean' ? parsed.flash : DEFAULT_PREFERENCES.flash,
        }
      } catch {
        return { ...DEFAULT_PREFERENCES }
      }
    }

    /**
     * One preference document shared by the pill and the Settings rows.
     * @returns {{ getSnapshot: () => object, subscribe: (listener: () => void) => () => void, update: (patch: object) => void }}
     */
    function createPreferences() {
      let value = readPreferences()
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        update: (patch) => {
          value = { ...value, ...patch }
          try {
            window.localStorage.setItem(PREF_KEY, JSON.stringify(value))
          } catch {
            // A browser without storage keeps the change for this page only.
          }
          for (const listener of listeners) listener()
        },
      }
    }

    /**
     * Parse a Platform decimal balance string into signed 1e-16 units, keeping
     * server precision (the strings may carry a decimal exponent).
     * @param {unknown} amount - balance string as returned by the account service.
     * @returns {bigint | null} signed units, or null when the string is not a decimal.
     */
    function parseUnits(amount) {
      if (typeof amount !== 'string') return null
      const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(amount.trim())
      if (match === null) return null
      const whole = match[2] || ''
      const fraction = match[3] || ''
      const exponent = Number(match[4] || '0')
      if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 30) return null
      const digits = (whole + fraction).replace(/^0+/, '')
      if (digits === '') return 0n
      if (digits.length > 40) return null
      const value = BigInt(digits)
      const shift = exponent - fraction.length + UNIT_SCALE
      if (Math.abs(shift) > 40) return null
      const magnitude = shift >= 0 ? value * 10n ** BigInt(shift) : value / 10n ** BigInt(-shift)
      return match[1] === '-' ? -magnitude : magnitude
    }

    /**
     * Group the integer part the way the Settings account page does: the
     * active language's grouping, then a plain decimal point.
     * @param {bigint} whole - non-negative integer part.
     * @param {string} locale - active UI language.
     * @returns {string} grouped digits.
     */
    function groupWhole(whole, locale) {
      try {
        return new Intl.NumberFormat(locale, { maximumFractionDigits: 0, useGrouping: true }).format(whole)
      } catch {
        return whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      }
    }

    /**
     * @param {bigint} cents - non-negative cents.
     * @param {string} locale - active UI language.
     * @returns {string} grouped two-decimal amount without a currency symbol.
     */
    function amountText(cents, locale) {
      return groupWhole(cents / 100n, locale) + '.' + (cents % 100n).toString().padStart(2, '0')
    }

    /**
     * Format units the way the Settings account page formats a wallet.
     * @param {bigint} units - signed 1e-16 units.
     * @param {string} symbol - currency symbol.
     * @param {string} locale - active UI language.
     * @returns {string} display text, with the host's sub-cent and negative rules.
     */
    function formatUnits(units, symbol, locale) {
      if (units === 0n) return symbol + '0.00'
      const negative = units < 0n
      const magnitude = negative ? -units : units
      const cents = magnitude / CENT_UNITS
      if (negative) return magnitude < CENT_UNITS ? '-' + symbol + '0.01' : '-' + symbol + amountText(cents, locale)
      return magnitude < CENT_UNITS ? '<' + symbol + '0.01' : symbol + amountText(cents, locale)
    }

    /**
     * @param {string} currency - Platform currency code.
     * @returns {string} the symbol the Platform Web client uses for it.
     */
    function symbolFor(currency) {
      return currency === 'CNY' ? '¥' : '$'
    }

    /**
     * Sum wallets by currency, keeping the Platform's decimal precision.
     * @param {readonly { currency: string, balance: string }[]} wallets - wallets to sum.
     * @returns {Map<string, bigint>} signed 1e-16 units per currency, in server order.
     */
    function sumByCurrency(wallets) {
      const sums = new Map()
      for (const wallet of wallets) {
        const units = parseUnits(wallet.balance)
        if (units === null) continue
        sums.set(wallet.currency, (sums.get(wallet.currency) ?? 0n) + units)
      }
      return sums
    }

    /**
     * A failed read keeps a balance already on screen, marked stale, instead of
     * replacing a known amount with a dash.
     * @param {object} current - published snapshot.
     * @returns {object} snapshot to publish after a failure.
     */
    function failedRead(current) {
      return current.status === 'ready' ? { ...current, stale: true } : { status: 'unavailable' }
    }

    /**
     * Own the balance read cycle: one request at a time, restarted by account
     * changes, preferences, window focus, session activity, and the timer.
     * @param {object} ctx - Client plugin context.
     * @param {object} preferences - shared preference document.
     * @returns {{ getSnapshot: () => object, subscribe: (listener: () => void) => () => void, setRunning: (running: boolean) => void, attach: () => void, detach: () => void, dispose: () => void }}
     */
    function createReader(ctx, preferences) {
      let snapshot = { status: 'idle' }
      /** Display identity of the current credential, read once per sign-in. */
      let identity
      const listeners = new Set()
      let timer
      let reading = false
      let again = false
      let disposed = false
      let attached = false
      let running = false
      let generation = 0

      const publish = (next) => {
        snapshot = next
        for (const listener of listeners) listener()
      }
      const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
      const signedIn = () => {
        const state = ctx.accountUi.getSnapshot()
        return state.view !== undefined && state.view.status === 'credential-stored' && !state.failed
      }
      const metadata = () => ctx.accountUi.clientMetadata(ctx.locale.getSnapshot().active)
      const mode = () => preferences.getSnapshot().refresh
      /** Automatic polling interval, or undefined when the balance is read only on demand. */
      const delay = () => {
        const current = mode()
        if (current === '5s') return FAST_MS
        if (current === '60s') return SLOW_MS
        if (current === 'auto') return running ? FAST_MS : SLOW_MS
        return undefined
      }
      const clearTimer = () => {
        if (timer === undefined) return
        clearTimeout(timer)
        timer = undefined
      }
      const schedule = () => {
        clearTimer()
        if (disposed || !attached || !visible() || !signedIn()) return
        const wait = delay()
        if (wait === undefined) return
        timer = setTimeout(() => {
          timer = undefined
          void read()
        }, wait)
      }

      /** Read the balance once, then the display identity when it is still unknown. */
      async function read() {
        if (disposed) return
        if (reading) {
          again = true
          return
        }
        if (!signedIn()) {
          publish({ status: 'signed-out' })
          return
        }
        reading = true
        const mine = ++generation
        const meta = metadata()
        const needIdentity = identity === undefined
        let next
        try {
          const balance = await ctx.remote.account.getBalance(meta)
          const wallet = balance !== undefined && balance.ok === true ? balance.value : undefined
          if (wallet !== undefined && wallet.status === 'ready') {
            next = {
              status: 'ready',
              wallets: wallet.value ?? [],
              bonusWallets: wallet.bonusWallets ?? [],
              identity,
              updatedAt: Date.now(),
            }
          } else {
            next = failedRead(snapshot)
          }
        } catch {
          next = failedRead(snapshot)
        }
        if (disposed) return
        if (mine === generation) publish(next)
        // The amount must not wait for the profile read; the name joins a later frame.
        if (needIdentity && next.status === 'ready') {
          try {
            const profile = await ctx.remote.account.getProfile(meta)
            if (profile !== undefined && profile.ok === true
              && profile.value !== undefined && profile.value.status === 'ready') {
              identity = profile.value.value
              if (!disposed && mine === generation) publish({ ...next, identity })
            }
          } catch {
            // A missing name is not a missing balance.
          }
        }
        reading = false
        if (disposed) return
        if (again) {
          again = false
          void read()
          return
        }
        if (mine === generation) schedule()
      }

      const onAccountChange = (_state, reset) => {
        if (disposed) return
        // A new credential has a different account: drop the cached identity and
        // any reply that started before the change.
        if (reset === true) identity = undefined
        generation++
        clearTimer()
        if (!signedIn()) {
          publish({ status: 'signed-out' })
          return
        }
        void read()
      }
      const onRefresh = () => {
        if (!disposed) void read()
      }
      const onFocus = () => {
        if (!disposed && attached && delay() !== undefined) void read()
      }
      const onVisibility = () => {
        if (disposed) return
        if (document.visibilityState === 'hidden') clearTimer()
        else if (attached && delay() !== undefined) void read()
      }
      const unsubscribePreferences = preferences.subscribe(() => {
        if (disposed) return
        clearTimer()
        // On click: a cadence change alone must not spend a request.
        if (!attached || delay() === undefined) return
        void read()
      })

      ctx.on('account-ui/change', onAccountChange)
      ctx.on('account-ui/refresh', onRefresh)
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
      if (typeof window !== 'undefined') window.addEventListener('focus', onFocus)

      return {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        /** A running session tightens an automatic cadence and reads on the transition. */
        setRunning: (next) => {
          if (running === next) return
          running = next
          if (!attached || disposed || delay() === undefined) return
          clearTimer()
          void read()
        },
        /** Poll only while the conversation showing this pill is mounted. */
        attach: () => {
          if (attached || disposed) return
          attached = true
          // On click still reads once, so the pill starts with a number; later reads are user-driven.
          if (snapshot.status === 'idle' || delay() !== undefined) void read()
        },
        /** One user-requested read, used by the pill's click. */
        refresh: () => {
          if (!disposed) void read()
        },
        detach: () => {
          attached = false
          clearTimer()
        },
        dispose: () => {
          disposed = true
          attached = false
          clearTimer()
          unsubscribePreferences()
          listeners.clear()
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
          if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus)
        },
      }
    }

    const styles = `
.cf-anchor {
  display: inline-flex;
  min-width: 0;
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
}
.cf-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  max-width: 100%;
  padding: 1px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-variant-numeric: tabular-nums;
  line-height: inherit;
  white-space: nowrap;
  cursor: pointer;
}
.cf-pill svg {
  width: 14px;
  height: 14px;
  flex: none;
}
.cf-pill:hover,
.cf-pill[data-open] {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
}
.cf-pill:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -1px;
}
.cf-amount {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  border-radius: var(--dsw-radius-xs);
}
.cf-amount[data-flash] {
  animation: cf-flash ${FLASH_MS}ms ease-out;
}
.cf-pill[data-stale] .cf-amount {
  opacity: 0.7;
}
@keyframes cf-flash {
  0% {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
  100% {
    background: transparent;
    color: var(--dsw-alias-label-tertiary);
  }
}
@media (prefers-reduced-motion: reduce) {
  .cf-amount[data-flash] {
    animation: none;
  }
}
.cf-pop {
  position: fixed;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 200px;
  max-width: 280px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}
.cf-pop-head {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.cf-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  color: var(--dsw-alias-label-secondary);
}
.cf-row > span:last-child {
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.cf-note {
  color: var(--dsw-alias-label-tertiary);
}
.cf-settings {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.cf-settings-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 48px;
}
@media (max-width: 767px) {
  html:not([data-windows-titlebar]):not([data-platform='darwin']) .cf-settings-text {
    padding-right: 16px;
  }
}
.cf-settings-title {
  font-size: 14px;
  font-weight: 400;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}
.cf-settings-desc {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.cf-seg {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 2px;
  padding: 2px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
}
.cf-seg button {
  padding: 6px 10px;
  border: none;
  border-radius: calc(var(--dsw-radius-md) - 2px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}
.cf-seg button[data-selected] {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.cf-seg button:hover {
  color: var(--dsw-alias-label-primary);
}
.cf-seg button:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
`

    /**
     * Coin glyph for the pill, matching the dock's icon slot.
     * @returns {object} inline SVG.
     */
    function CoinIcon() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
        h('ellipse', { cx: 8, cy: 11.2, rx: 5.4, ry: 1.9, fill: 'currentColor', opacity: 0.55 }),
        h('ellipse', { cx: 8, cy: 9.6, rx: 5.4, ry: 1.9, fill: 'currentColor', opacity: 0.75 }),
        h('ellipse', { cx: 8, cy: 7.9, rx: 5.4, ry: 1.9, fill: 'currentColor', opacity: 0.9 }),
        h('ellipse', { cx: 8, cy: 6.2, rx: 5.4, ry: 1.9, fill: 'currentColor' }),
      )
    }

    /**
     * @param {object} props - slot seats plus this plugin's injected reader and preferences.
     * @returns {object | null} the balance pill, or nothing while no balance is known.
     */
    function BalancePill(props) {
      const t = props.t
      const reader = props.reader
      const preferences = props.preferences
      const locale = props.language()
      const [state, setState] = React.useState(reader.getSnapshot())
      const [prefs, setPrefs] = React.useState(preferences.getSnapshot())
      const [hovered, setHovered] = React.useState(false)
      const [focused, setFocused] = React.useState(false)
      const [pinned, setPinned] = React.useState(false)
      const [anchor, setAnchor] = React.useState(undefined)
      const [flash, setFlash] = React.useState(false)
      const trigger = React.useRef(null)
      const lastUpdate = React.useRef(state.updatedAt)

      const running = typeof props.useSessionStatus === 'function'
        ? props.useSessionStatus((statuses) => {
          const id = props.sessionId
          return id === undefined ? undefined : statuses.get(id)?.running
        })
        : undefined

      React.useEffect(() => reader.subscribe(() => setState(reader.getSnapshot())), [reader])
      React.useEffect(() => preferences.subscribe(() => setPrefs(preferences.getSnapshot())), [preferences])
      React.useEffect(() => {
        reader.attach()
        return () => reader.detach()
      }, [reader])
      React.useEffect(() => {
        reader.setRunning(running === true)
      }, [reader, running])

      React.useEffect(() => {
        if (state.updatedAt === undefined || state.updatedAt === lastUpdate.current) return
        lastUpdate.current = state.updatedAt
        if (!prefs.flash) return
        setFlash(true)
        const timer = setTimeout(() => setFlash(false), FLASH_MS)
        return () => clearTimeout(timer)
      }, [state.updatedAt, prefs.flash])

      const open = pinned || hovered || focused
      const show = () => {
        const element = trigger.current
        if (element === null || element === undefined) return
        const rect = element.getBoundingClientRect()
        const width = 240
        const left = Math.min(Math.max(8, rect.left + rect.width - width), window.innerWidth - width - 8)
        setAnchor({ left, bottom: window.innerHeight - rect.top + 8 })
      }
      const close = () => {
        setPinned(false)
        setHovered(false)
        setFocused(false)
      }

      React.useEffect(() => {
        if (!open) return
        const onPointerDown = (event) => {
          const element = trigger.current
          if (element !== null && element !== undefined && element.contains(event.target)) return
          if (event.target instanceof Element && event.target.closest('.cf-pop') !== null) return
          close()
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') close()
        }
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])

      if (state.status !== 'ready' && state.status !== 'unavailable') return null

      const toppedUp = sumByCurrency(state.status === 'ready' ? state.wallets : [])
      const granted = sumByCurrency(state.status === 'ready' ? state.bonusWallets : [])
      const currencies = [...new Set([...toppedUp.keys(), ...granted.keys()])]
      const totals = currencies.map((currency) => ({
        currency,
        total: (toppedUp.get(currency) ?? 0n) + (granted.get(currency) ?? 0n),
      }))
      const funded = totals.filter((entry) => entry.total !== 0n)
      const shown = funded.length > 0 ? funded : totals.slice(0, 1)
      const unavailable = shown.length === 0 || state.status === 'unavailable'
      const stale = state.stale === true
      const mainText = unavailable
        ? '—'
        : shown.map((entry) => formatUnits(entry.total, symbolFor(entry.currency), locale)).join('  ')

      const rows = []
      if (!unavailable) {
        const primary = shown[0].currency
        rows.push(h('div', { className: 'cf-row', key: 'topped' },
          h('span', null, t('toppedUp')),
          h('span', null, formatUnits(toppedUp.get(primary) ?? 0n, symbolFor(primary), locale)),
        ))
        const bonus = granted.get(primary) ?? 0n
        if (bonus !== 0n) {
          rows.push(h('div', { className: 'cf-row', key: 'granted' },
            h('span', null, t('granted')),
            h('span', null, formatUnits(bonus, symbolFor(primary), locale)),
          ))
        }
        if (state.updatedAt !== undefined) {
          let time = ''
          try {
            time = new Date(state.updatedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
          } catch {
            time = ''
          }
          if (time !== '') {
            rows.push(h('div', { className: 'cf-row', key: 'updated' },
              h('span', null, t('updated')),
              h('span', null, time),
            ))
          }
        }
      }
      if (unavailable || stale) {
        rows.push(h('div', { className: 'cf-note', key: 'unavailable' }, t('unavailable')))
      }
      if (prefs.refresh === 'click') {
        rows.push(h('div', { className: 'cf-note', key: 'hint' }, t('refresh.hint')))
      }

      const label = t('title') + ': ' + mainText + (unavailable || stale ? ' · ' + t('unavailable') : '')
      const heading = state.status === 'ready' && state.identity !== undefined
        && typeof state.identity.name === 'string' && state.identity.name !== ''
        ? state.identity.name
        : t('title')

      const panel = open && anchor !== undefined
        ? ReactDOM.createPortal(
          h('div', {
            id: PANEL_ID,
            className: 'cf-pop',
            role: pinned ? 'dialog' : 'tooltip',
            'aria-label': t('details'),
            style: { left: anchor.left + 'px', bottom: anchor.bottom + 'px' },
          },
          h('div', { className: 'cf-pop-head' }, heading),
          rows,
          ),
          document.body,
        )
        : null

      return h('span', { className: 'cf-anchor' },
        h('style', null, styles),
        h('button', {
          ref: trigger,
          type: 'button',
          className: 'cf-pill',
          'data-stale': stale ? '' : undefined,
          'data-open': open ? '' : undefined,
          'aria-expanded': pinned,
          'aria-label': label,
          'aria-describedby': open ? PANEL_ID : undefined,
          onPointerEnter: () => { setHovered(true); show() },
          onPointerLeave: () => { setHovered(false) },
          onFocus: () => { setFocused(true); show() },
          onBlur: () => { setFocused(false) },
          onClick: () => {
            setPinned(!pinned)
            show()
            // A click on the amount is always a request for a fresh reading.
            reader.refresh()
          },
        },
        h(CoinIcon),
        h('span', { className: 'cf-amount', 'data-flash': flash ? '' : undefined }, mainText),
        ),
        panel,
      )
    }

    /**
     * One Settings → General selector row.
     * @param {object} props - localized copy, current value, options, and change callback.
     * @returns {object} the settings row.
     */
    function PreferenceRow(props) {
      return h('div', { className: 'cf-settings' },
        h('div', { className: 'cf-settings-text' },
          h('div', { className: 'cf-settings-title' }, props.title),
          h('div', { className: 'cf-settings-desc' }, props.description),
        ),
        h('div', { className: 'cf-seg', role: 'group', 'aria-label': props.title },
          props.options.map((option) => h('button', {
            key: option.id,
            type: 'button',
            title: option.hint,
            'data-selected': option.id === props.value ? '' : undefined,
            'aria-pressed': option.id === props.value,
            onClick: () => props.onSelect(option.id),
          }, option.label)),
        ),
      )
    }

    /** @param {object} props - row seats and injected preferences. @returns {object} refresh-cadence row. */
    function RefreshRow({ t, preferences, usePreferences }) {
      const prefs = usePreferences((value) => value)
      return h('div', null,
        h('style', null, styles),
        h(PreferenceRow, {
          title: t('settings.refresh.title'),
          description: t('settings.refresh.description'),
          value: prefs.refresh,
          options: [
            { id: 'click', label: t('settings.refresh.click'), hint: t('settings.refresh.click.hint') },
            { id: 'auto', label: t('settings.refresh.auto'), hint: t('settings.refresh.auto.hint') },
            { id: '5s', label: t('settings.refresh.fast'), hint: t('settings.refresh.fast.hint') },
            { id: '60s', label: t('settings.refresh.slow'), hint: t('settings.refresh.slow.hint') },
          ],
          onSelect: (id) => preferences.update({ refresh: id }),
        }),
      )
    }

    /** @param {object} props - row seats and injected preferences. @returns {object} highlight row. */
    function FlashRow({ t, preferences, usePreferences }) {
      const prefs = usePreferences((value) => value)
      return h('div', null,
        h('style', null, styles),
        h(PreferenceRow, {
          title: t('settings.flash.title'),
          description: t('settings.flash.description'),
          value: prefs.flash ? 'on' : 'off',
          options: [
            { id: 'on', label: t('settings.flash.on') },
            { id: 'off', label: t('settings.flash.off') },
          ],
          onSelect: (id) => preferences.update({ flash: id === 'on' }),
        }),
      )
    }

    /**
     * Preference seat for a Settings row: subscribes the row to the shared document.
     * @param {object} preferences - shared preference document.
     * @returns {(selector: (value: object) => unknown) => unknown} selector hook.
     */
    function usePreferencesHook(preferences) {
      return (selector) => {
        const [value, setValue] = React.useState(preferences.getSnapshot())
        React.useEffect(() => preferences.subscribe(() => setValue(preferences.getSnapshot())), [preferences])
        return selector(value)
      }
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.account', 'accountUi'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en, ru }), 'check-funds: dictionaries')
        const preferences = createPreferences()
        const reader = createReader(ctx, preferences)
        ctx.effect(() => () => reader.dispose(), 'check-funds: balance reader')
        const usePreferences = usePreferencesHook(preferences)

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'balance',
          order: 2,
          locale: NS,
          inject: () => ({ reader, preferences, language: () => ctx.locale.getSnapshot().active }),
        }, BalancePill))

        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item',
          id: 'check-funds-refresh',
          order: 40,
          locale: NS,
          inject: () => ({ preferences, usePreferences }),
        }, RefreshRow))

        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item',
          id: 'check-funds-flash',
          order: 41,
          locale: NS,
          inject: () => ({ preferences, usePreferences }),
        }, FlashRow))
      },
    }
  },
})
