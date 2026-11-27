# Credit balance

A pill in the composer statistics row under the chat (the same row as the turn/step counts and the cache-hit reading) that shows the signed-in DeepSeek account's remaining credits, for example `¥12.34` or `$3.20`. Hover, focus, or click it for the topped-up/granted split and the last refresh time.

## What it does

- Reads the same account balance the Settings → Account page shows, through the account Remote namespace, so it needs no API key, stores no credential, and sends nothing to the model.
- Shows the summed topped-up and granted credit for each currency the account reports, formatted like the Settings page (`¥1,234.56` with the active language's digit grouping, `<¥0.01`, `—`).
- **On click (default):** one read when the pill first appears, then a Platform request only when you click the amount. Clicking opens the detail panel and asks for a fresh balance. Switching chats does not re-read — the last reading stays.
- Highlights the amount for a moment whenever a new balance arrives.
- Opens a portaled panel above the pill with the account name, topped-up and granted amounts, the refresh time, and (on click mode) a reminder that clicking refreshes. The panel stays while the pointer is on the pill, while it has keyboard focus, or after a click; Escape or an outside click closes it.

## Refresh options

The Platform exposes no balance stream, so every update is a request. **Settings → General → Balance refresh** offers:

| Option | Requests |
|---|---|
| `On click` (default) | 1 when the pill first appears, then 1 per click |
| `While working` | every 5 s while a task runs, every 60 s at rest |
| `5 s` | every 5 seconds, including at rest |
| `60 s` | every 60 seconds |

Automatic modes pause while the window is hidden and read once when it regains focus. A separate row, **Balance highlight**, turns the update flash on or off. Preferences are stored in this browser (`localStorage`), not in the profile configuration file; the storage key was versioned, so the first run of this version starts on `On click`.

## States

| State | Shown |
|---|---|
| Signed in, balance available | `¥12.34` |
| Signed in, refresh failed after a read | last amount, dimmed; `Balance unavailable` in the panel |
| Signed in, never read | `—` |
| Signed out | nothing |

## Requirements and limits

- Requires the DeepSeek account feature of the Web/Desktop UI: the plugin injects `accountUi`, `remote`, and `remote.account`, and stays inactive in a composition without them.
- The balance is the Platform account wallet (`normal_wallets` plus `bonus_wallets`). Credits spent by tasks appear after the next read, so in click mode the number can be stale until you click it.
- The pill lives in the conversation's composer dock, so it is absent from the workspace/home screen and from Settings; the Settings rows are available independently.
- No profile configuration.
