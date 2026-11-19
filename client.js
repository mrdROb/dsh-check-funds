/**
 * Bottom status bar entry: the signed-in account's credit balance.
 *
 * The bar reads the same `account` Remote the Settings → Account page uses,
 * so it needs no API key and sends nothing to the model. It shows the summed
 * topped-up and granted balance and reveals the split, the account name, and
 * the last refresh time while the pointer or keyboard focus rests on it.
 */
window.__ModuleLoader__.load({
  id: '@local/check-funds',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace owned by this plugin. */
    const NS = 'check-funds'
    /** Balance re-read cadence while the page is visible. */
    const REFRESH_MS = 60 * 1000
    /** Identifier of the hover detail, referenced by the trigger's description. */
    const DETAIL_ID = 'check-funds-detail'

    const en = {
      title: 'Credit balance',
      toppedUp: 'Topped-up',
      granted: 'Granted',
      updated: 'Updated',
      unavailable: 'Balance unavailable',
    }
    const zh = {
      title: '账户余额',
      toppedUp: '充值余额',
      granted: '赠金余额',
      updated: '更新于',
      unavailable: '余额不可用',
    }
    const ru = {
      title: 'Баланс кредитов',
      toppedUp: 'Пополнено',
      granted: 'Бонусы',
      updated: 'Обновлено',
      unavailable: 'Баланс недоступен',
    }

    /** Units of 1e-16 in one currency unit: enough for Platform's 16-decimal wallet strings. */
    const UNIT_SCALE = 16
    /** Units in one cent (0.01), used to truncate the shown amount. */
    const CENT_UNITS = 10n ** BigInt(UNIT_SCALE - 2)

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
     * changes, window focus, and the visible-window timer.
     * @param {object} ctx - Client plugin context.
     * @returns {{ getSnapshot: () => object, subscribe: (listener: () => void) => () => void, dispose: () => void }}
     */
    function createReader(ctx) {
      let snapshot = { status: 'idle' }
      /** Display identity of the current credential, read once per sign-in. */
      let identity
      const listeners = new Set()
      let timer
      let reading = false
      let again = false
      let disposed = false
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
      const clearTimer = () => {
        if (timer === undefined) return
        clearTimeout(timer)
        timer = undefined
      }
      const schedule = () => {
        clearTimer()
        if (disposed || !visible() || !signedIn()) return
        timer = setTimeout(() => {
          timer = undefined
          void read()
        }, REFRESH_MS)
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
        if (!disposed) void read()
      }
      const onVisibility = () => {
        if (disposed) return
        if (document.visibilityState === 'hidden') clearTimer()
        else void read()
      }

      ctx.on('account-ui/change', onAccountChange)
      ctx.on('account-ui/refresh', onRefresh)
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
      if (typeof window !== 'undefined') window.addEventListener('focus', onFocus)
      void read()

      return {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        dispose: () => {
          disposed = true
          clearTimer()
          listeners.clear()
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
          if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus)
        },
      }
    }

    const styles = `
.cf-root {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  height: 24px;
  padding: 0 12px;
  box-sizing: border-box;
  min-width: 0;
  font-family: var(--dsh-font-family-text, inherit);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.cf-slot {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
}
.cf-detail {
  display: none;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--dsw-alias-label-secondary);
}
.cf-slot:hover .cf-detail,
.cf-slot:focus-within .cf-detail {
  display: block;
}
.cf-sep {
  padding: 0 5px;
  opacity: 0.5;
}
.cf-trigger {
  flex: none;
  padding: 1px 6px;
  border-radius: var(--dsw-radius-xs, 4px);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.cf-trigger[data-stale] {
  opacity: 0.7;
}
.cf-slot:hover .cf-trigger,
.cf-slot:focus-within .cf-trigger {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.cf-trigger:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}
`

    /**
     * @param {object} props - slot seats plus this plugin's injected reader.
     * @returns {object | null} the status line, or nothing while no account balance is known.
     */
    function BalanceStatus(props) {
      const t = props.t
      const reader = props.reader
      const locale = props.language()
      const [state, setState] = React.useState(reader.getSnapshot())
      React.useEffect(() => reader.subscribe(() => setState(reader.getSnapshot())), [reader])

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

      const parts = []
      if (!unavailable) {
        if (state.identity !== undefined && typeof state.identity.name === 'string' && state.identity.name !== '') {
          parts.push(state.identity.name)
        }
        const primary = shown[0].currency
        parts.push(t('toppedUp') + ' ' + formatUnits(toppedUp.get(primary) ?? 0n, symbolFor(primary), locale))
        const bonus = granted.get(primary) ?? 0n
        if (bonus !== 0n) parts.push(t('granted') + ' ' + formatUnits(bonus, symbolFor(primary), locale))
        if (state.updatedAt !== undefined) {
          let time = ''
          try {
            time = new Date(state.updatedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
          } catch {
            time = ''
          }
          if (time !== '') parts.push(t('updated') + ' ' + time)
        }
      }
      if (unavailable || stale) parts.push(t('unavailable'))

      const separated = []
      parts.forEach((part, index) => {
        if (index > 0) separated.push(h('span', { key: 'sep' + index, className: 'cf-sep' }, '·'))
        separated.push(h('span', { key: 'part' + index }, part))
      })

      const label = t('title') + ': ' + mainText + (unavailable || stale ? ' · ' + t('unavailable') : '')
      return h('div', { className: 'cf-root' },
        h('style', null, styles),
        h('span', { className: 'cf-slot' },
          h('span', { className: 'cf-detail', id: DETAIL_ID }, separated),
          h('span', {
            className: 'cf-trigger',
            role: 'status',
            tabIndex: 0,
            'data-stale': stale ? '' : undefined,
            'aria-describedby': DETAIL_ID,
            'aria-label': label,
          }, mainText),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.account', 'accountUi'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en, ru }), 'check-funds: dictionaries')
        const reader = createReader(ctx)
        ctx.effect(() => () => reader.dispose(), 'check-funds: balance reader')
        ctx.slots.inject('shell.bottom', () => ctx.slots.register({
          name: 'shell.bottom',
          id: 'check-funds',
          locale: NS,
          inject: () => ({ reader, language: () => ctx.locale.getSnapshot().active }),
        }, BalanceStatus))
      },
    }
  },
})
