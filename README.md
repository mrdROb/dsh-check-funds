# Credit balance

A bottom status-bar entry that shows the signed-in DeepSeek account's remaining credits, for example `¥12.34` or `$3.20`. Hovering or focusing the amount reveals the topped-up/granted split, the account name, and the last refresh time.

## What it does

- Reads the same account balance the Settings → Account page shows, through the account Remote namespace, so it needs no API key, stores no credential, and sends nothing to the model.
- Shows the summed topped-up and granted credit for each currency the account reports, formatted like the Settings page (`¥1,234.56` with the active language's digit grouping, `<¥0.01`, `—`).
- Re-reads about once a minute while the window is visible, on window focus, and whenever the account changes or Settings refreshes it. It does not poll while the page is hidden.
- Stays out of the layout while signed out or before the first successful read.
- A failed refresh keeps the last amount, dimmed and described as unavailable on hover, instead of replacing a known balance with a dash. The dash appears only when no balance has been read yet.

## Usage

Install the bundle and keep it enabled. The entry appears at the right end of the window's bottom status bar once the account is signed in:

| State | Shown |
|---|---|
| Signed in, balance available | `¥12.34` |
| Signed in, refresh failed after a read | last amount, dimmed; `Balance unavailable` on hover |
| Signed in, never read | `—` |
| Signed out | nothing |

Hover the amount (or Tab to it) to see the detail line; move the pointer away, or Tab on, and it collapses back to the amount alone.

## Requirements and limits

- Requires the DeepSeek account feature of the Web/Desktop UI: the plugin injects `accountUi`, `remote`, and `remote.account`, and stays inactive in a composition without them.
- The balance is the Platform account wallet (`normal_wallets` plus `bonus_wallets`). Credits spent by tasks appear after the next refresh, not instantly.
- The status bar is the full-width `shell.bottom` slot, which the shipped composition declares as a single seat; an experimental Inspector panel that also uses that slot is not shown at the same time as this entry.
- No configuration.
