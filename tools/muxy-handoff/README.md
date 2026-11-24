# ticketkit-handoff (Muxy extension)

Opens a ticket worker session in a new Muxy terminal tab.

## Why it exists

Muxy's control socket (`$MUXY_SOCKET_PATH`) accepts `open-tab|<json>` from any
local process, so `{"kind":"terminal","directory":"<path under the active
worktree>"}` already opens a tab in the right folder. Adding a startup
`command` needs one-time runtime consent, and Muxy can only attribute consent to
an installed extension — an unidentified socket caller is denied immediately
(`error:user denied consent for tabs.runCommand`). This extension supplies that
identity.

## How it works

The handoff uses Muxy only when `terminal.muxy.enabled` is `true` in `ticketkit.json` and it runs inside Muxy.

`ticket-handoff.sh` writes `<workspace-root>/tools/muxy-ticketkit-handoff/requests/request.json`:

```json
{ "id": "…", "createdAt": 1780000000000, "directory": "DEMO-700", "command": "/…/.local/start-worker.sh" }
```

The file sits inside the active worktree, so Muxy delivers a `file.changed`
event to the background script, which calls `muxy.tabs.open({kind:"terminal",
directory, command})` and writes `result.json` next to the request. The handoff
script waits briefly for that result and falls back to opening a plain tab plus
the clipboard when it does not arrive.

`directory` is relative to the active worktree root and must stay inside it, so the
handoff script sends `switch-project` first: a tab always opens into the active
workspace, and a ticket belongs under its own project.
Requests older than 60s are refused, and each request id runs once.

## Install

```bash
./install.sh            # copy into ~/.config/muxy/extensions and enable it
./install.sh --status
./install.sh --uninstall
```

Restart Muxy afterwards. Permissions requested: `tabs:write`, `files:read`,
`files:write`; events: `file.changed`.
