# ticketkit

ticketkit runs a four-phase ticket workflow for coding agents. Each ticket gets an isolated workspace, a worker session, local services, and a dashboard.

Status: in development. Provisioning and the runtime installation read `ticketkit.json`. The runtime still runs two fixed services, an API and a frontend, and the worker guidance still names its first project. Later phases move these into the config.

## Contents

| Folder | Purpose |
| --- | --- |
| `runtime/` | The `ticketkit` CLI, the daemon that runs ticket services, and the desktop view. |
| `ui/` | The dashboard source. `npm run build:runtime` builds it into `runtime/ui`. |
| `scripts/` | Workspace provisioning, session handoff, archive, and restore scripts. |
| `templates/` | The ticket bootstrap manifest, the worker prompt, and the ticket document, QA plan, and pull request templates. |
| `schema/`, `defaults.json` | The config schema and the shipped defaults. |
| `docs/` | User documentation. |
| `flow/` | Worker guidance and the review, delegation, and security-audit procedures. |
| `skills/` | The manager skill and the runtime CLI skill. |
| `tools/muxy-handoff/` | Optional Muxy extension that opens worker terminals. |

## Configuration

Each workspace has one `ticketkit.json` file. See [docs/configuration.md](docs/configuration.md).

## Tests

```sh
cd runtime && npm ci && node --test --test-concurrency=1 test/*.test.mjs
python3 scripts/tests/ticket-workspace.test.py
python3 scripts/tests/check-ticket-prose.test.py
bash scripts/tests/ticket-session-handoff.test.sh
```

Run the runtime suite serially. Parallel runs on a loaded machine cause readiness timeouts.
