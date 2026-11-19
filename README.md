# Credit balance

A pill in the composer statistics row under the chat (the same row as the turn/step counts and the cache-hit reading) that shows the signed-in DeepSeek account's remaining credits, for example `¥12.34` or `$3.20`. Hover, focus, or click it for the topped-up/granted split and the last refresh time.

## What it does

- Reads the same account balance the Settings → Account page shows, through the account Remote namespace, so it needs no API key, stores no credential, and sends nothing to the model.
- Shows the summed topped-up and granted credit for each currency the account reports, formatted like the Settings page (`¥1,234.56` with the active language's digit grouping, `<¥0.01`, `—`).
- Highlights the amount for a moment whenever a new balance arrives, so a change is visible without watching the number.
- Opens a small portaled panel above the pill with the account name, topped-up and granted amounts, and the refresh time. The panel stays while the pointer is on the pill, while it has keyboard focus, or after a click; Escape or an outside click closes it.
- Stops polling while the window is hidden, and reads once on window focus.

## Refresh cadence

The Platform exposes no balance stream, so the balance is polled. The default is adaptive: every 5 seconds while the session is running and every 60 seconds at rest. That keeps the number live during a task — when credits are actually being spent — without a request every five seconds all day.

Change it in **Settings → General → Balance refresh**: `While working` (adaptive), `Every 5 s`, or `Every 60 s`. A separate row, **Balance highlight**, turns the update flash on or off. Preferences are stored in this browser (`localStorage`), not in the profile configuration file.

## States

| State | Shown |
|---|---|
| Signed in, balance available | `¥12.34` |
| Signed in, refresh failed after a read | last amount, dimmed; `Balance unavailable` in the panel |
| Signed in, never read | `—` |
| Signed out | nothing |

## Requirements and limits

- Requires the DeepSeek account feature of the Web/Desktop UI: the plugin injects `accountUi`, `remote`, and `remote.account`, and stays inactive in a composition without them.
- The balance is the Platform account wallet (`normal_wallets` plus `bonus_wallets`). Credits spent by tasks appear after the next refresh, not instantly.
- The pill lives in the conversation's composer dock, so it is absent from the workspace/home screen and from Settings; the Settings rows are available independently.
- Every poll is one Platform request. Adaptive mode costs about 12 requests per minute only while a task runs; `Every 5 s` keeps that rate all the time.
- No profile configuration.
