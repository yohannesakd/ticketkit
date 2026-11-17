# ticketkit

ticketkit runs a four-phase ticket workflow for coding agents. Each ticket gets an isolated workspace, a worker session, local services, and a dashboard.

Status: import snapshot. The code still holds settings from its first project. Later phases move every such setting into one `ticketkit.json` file.

## Contents

| Folder | Purpose |
| --- | --- |
| `runtime/` | The `ticketkit` CLI, the daemon that runs ticket services, and the desktop view. |
| `ui/` | The dashboard source. `npm run build:runtime` builds it into `runtime/ui`. |
| `scripts/` | Workspace provisioning, session handoff, archive, and restore scripts. |
| `templates/` | The ticket bootstrap manifest. |
| `flow/` | Worker guidance and the review, delegation, and security-audit procedures. |
| `skills/` | The manager skill and the runtime CLI skill. |
| `tools/muxy-handoff/` | Optional Muxy extension that opens worker terminals. |

## Isolation from an existing install

The runtime uses its own defaults:

- State directory: `~/Library/Application Support/ticketkit/runtime` (macOS) or `~/.local/state/ticketkit/runtime`.
- Launchd label: `dev.ticketkit.runtime`.
- Dashboard port: 49331.
- Desktop bundle: `ticketkit.app`, ID `dev.ticketkit.desktop`.

## Tests

```sh
cd runtime && npm ci && node --test --test-concurrency=1 test/*.test.mjs
python3 scripts/tests/ticket-workspace.test.py
bash scripts/tests/ticket-session-handoff.test.sh
```

Run the runtime suite serially. Parallel runs on a loaded machine cause readiness timeouts.
