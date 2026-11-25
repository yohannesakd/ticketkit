# ticketkit runtime

The runtime is a macOS CLI and launchd daemon that runs the local services of each ticket. Humans get a table. Agents get a compact summary with `--json` and the full diagnostic fields with `--verbose`.

```sh
ticketkit start TICKET --json
ticketkit status [TICKET] --json   # one ticket or the fleet
ticketkit show TICKET --json       # later inspection when needed
ticketkit ui                       # open the dashboard
ticketkit logs TICKET [SERVICE] --follow
ticketkit logs runtime --follow
ticketkit restart TICKET [SERVICE]
ticketkit stop TICKET
ticketkit prune [TICKET] --yes
ticketkit archive TICKET --yes
ticketkit archived [TICKET]
ticketkit restore TICKET
ticketkit remove TICKET --yes
ticketkit doctor TICKET
ticketkit adopt TICKET --yes --json
ticketkit sync TICKET --yes --json
ticketkit deploy TICKET            # through the configured deploy module
ticketkit deployments [TICKET]
ticketkit undeploy TICKET
npm run desktop                    # small always-on-top Electron companion
npm run desktop:install            # install the desktop app on macOS
```

Each name in `install.command_aliases` runs the same CLI.

The `services` section of `ticketkit.json` declares what `start` runs. [docs/configuration.md](../docs/configuration.md) describes every key.

## Start and adopt

`start` finds the ticket from its `.ticket-workspace.json`. It assigns each service a free port from its `port` range and starts the services in the order that `services[].after` gives. A service is ready when these checks pass:

- The verified managed process owns the assigned listener.
- The console output of the current attempt has no startup-fatal error.
- The `ready` request returns an accepted status. When `ready.json_array` is set, the body must also be a JSON array.

When a service declares `ready.building` and `ready.built`, the runtime waits for the build to finish before it sends the request. The handoff waits through the first request instead of returning the URL of a listener that cannot serve yet. Concurrent starts share one environment. Healthy services are reused. A ticket runs the services whose repository it includes, and each of their `after` services. Without services in the config, `start` fails with `no-services`.

Each service, or one of its aliases, takes a `--SERVICE-port N` option, for example `start TICKET --api-port 5110`. Occupied ports are rejected before an existing environment stops. A reassignment restarts the services that read the port, so their URLs stay consistent. The final OS bind decides: a process outside the manager can take a port during selection, and the runtime reports that as a conflict.

`adopt TICKET --yes --json` is the single-command handoff for services that already run from the ticket's declared worktrees. It does these steps:

1. It checks the shared dependencies.
2. It captures each exact process group and listener, and verifies that every member belongs to the matching worktree.
3. It stops only those external groups and starts the ticket through the managed launchers.

A running manager-owned service keeps its verified process and port. An external service that a running service reads, through `{port:NAME}` or `{url:NAME}` in its `run` or `env`, is relaunched on the port that the running service started with, after that port is verified free. The running service needs no restart, so settings such as browser origin and CORS stay valid. A service is adopted only with each service in its `after` list. Adoption refuses a process in a worktree that two services share when its port is in both port ranges, because it cannot tell which service owns it.

The compact response includes the URLs, readiness, PIDs, retry state, and a bounded startup diagnostic when the replacement fails. Interactive `adopt TICKET` prints the PIDs, process groups, ports, and paths before it asks for confirmation. Use `--yes` only when the user's current authorization covers the exact discovered services. Adoption never guesses from a port or ticket name and never adopts automatically. Do not run `show`, `doctor`, or `logs` first only to prepare an authorized handoff. Do not run `start` after adoption succeeds or while its response says `next: poll`; the manager is already retrying.

`--timeout SECONDS` sets the readiness deadline of each startup attempt. Without it, each service uses its `startup_deadline_ms`, or `runtime.startup_deadline_ms` (180 seconds). Startup checks poll once per second and send at most one bounded application request at a time. Lifecycle commands follow the manager's bounded automatic retries. They return when the requested services are ready or the retry budget is exhausted:

- A crash loop or a persistently unhealthy start returns `start-failed` with the failed service, retry count, failure kind, and a bounded log diagnostic.
- A `start-timeout` can stay in read-only state while a background retry is pending.
- A `port-conflict` does not use the crash retry budget. The daemon watches the port and relaunches the service when the foreign listener exits. Meanwhile, compact output reports `next: poll` and the owner PIDs.

`start --json`, `adopt --json`, and `restart --json` are the agent handoffs. Each blocks until the requested services are ready. The response includes `ready`, the URLs and ports, service states and PIDs, each service's `next` action, and compact dependency health. `stop` cancels a pending start. Restarting an unprovisioned ticket reports that `start` is required first.

A running service does not pick up later commits. `start` and `show` add `roles.<service>.sourceChanged` (`launchedHead`, `currentHead`, `next: restart`) when the repository HEAD moved after the service launched, and `doctor` reports a failed check. Restart the service before QA when it appears. Uncommitted edits made after launch are not detected. For a service with `rebuild`, `restart --rebuild` passes `build` as `{build_mode}`; a plain restart passes `warm`.

## JSON output

JSON responses are compact summaries by default:

- Ticket `ports` and `urls` appear once at the top level.
- Service summaries add state, desired state, `next`, retry budget, live PIDs, failures, and `observedUrl` for an unmanaged listener.
- Dead process records and stale history of stopped services are left out.
- Failed `start --json` and `adopt --json` responses add a diagnostic excerpt of at most 4 KiB. Compact `show TICKET --json` includes the same excerpt while a service is failing.

Add `--verbose` to keep the full diagnostic fields; verbose JSON is pretty-printed. Log commands return a 16 KiB tail by default. `--bytes N` sets a larger tail, up to 1 MiB, and shortened output has `truncated: true`. Runtime-log tails align to complete JSON-lines records when possible. `--follow` writes only new log content and exits when its reader closes, so `ticketkit logs runtime --bytes N | head` is safe.

`status`, `show`, `logs`, `doctor`, and `archived` are direct read requests. The daemon refreshes process and listener observations in the background and serves them from a five-second cache. The first read after daemon start can pay the first scan. Lifecycle, adoption, archive, restore, and remove checks always use fresh process and port data. Successful read-only polling writes nothing to the runtime log.

## Companion dashboard

Run `ticketkit ui` to print the dashboard URL. The daemon serves it on loopback. The dashboard source is in `ui/` at the repository root. The runtime includes `ui/index.html` and hashed assets under `ui/assets/`, so the daemon needs no frontend build tools. Commit the built assets with reviewed dashboard changes.

To rebuild the dashboard, run `npm run build:runtime` in `ui/`. The build stages its output, copies the assets, and replaces `index.html` last. It leaves out the gallery. The daemon loads files at startup, so a rebuild does not change the running daemon.

The header search filters tickets. Tickets that need the engineer appear first. The pane shows services, failures, the factory station, and deploys once one exists. Details opens process IDs and the full record. The header shows the main action. Service lines show frequent actions. All actions holds the complete ordered list, refresh, archived tickets, and prune.

- Up and Down select tickets. Enter runs the main action. Tab moves into actions. Escape returns to search or leaves logs.
- One click selects a ticket. Double-click runs its main action. Logs follow new output until the reader scrolls up.
- From 620 px wide, drag the vertical divider to change the list width. Below 620 px, drag the horizontal divider to change its height. Focused arrow keys resize the divider. Double-click restores the default. Local storage keeps each layout.
- Colours follow the system theme.

For a desktop view, run `npm run desktop` in this folder. Electron shows the same dashboard in a 720×460 window. Drag the header to move the window. The pin icon controls its always-on-top setting. `npm run desktop:install` installs the app at `install.desktop.app_path`. It refuses an unrelated application at that path. Web links open in the normal browser. Ticket notes and docs open through the runtime in their system applications. The renderer has no Node.js or database access; the loopback daemon stays the control surface.

To switch an installed daemon to new code, send a graceful termination request. Use the label in `install.launchd_label`:

```sh
launchctl kill SIGTERM "gui/$(id -u)/<launchd label>"
```

The KeepAlive job starts the daemon again. Reload the dashboard after the new daemon responds. Ticket services run in detached process groups. Shutdown drains the mutation queue and leaves those services running, and the new daemon reconciles their recorded identities.

Start, stop, restart, sync, deploy, archive, and restore run on one click. The server still requires an explicit confirmation flag on each mutation. Adoption shows each discovered PID, process group, port, and worktree path, then sends that exact snapshot back for a fresh server-side check. The dashboard can archive a ticket's runtime record, restore it, or remove and dismiss it after confirmation. These actions never delete a worktree or log. A dismissed ticket stays hidden from discovery until an explicit start or adopt. Prune shows stale records before confirmation. The dashboard has no database access, no arbitrary PID or port kill action, and no application-level lifecycle loop. Its manual application checks are diagnostic only.

Dashboard mutations accept only JSON requests from the same loopback dashboard origin. The loopback server is not a network control API.

### Factory observations

Each ticket in `status` and `show` includes `factory`. The same object passes through `/api/status`, `/api/show`, and compact or verbose CLI JSON. The field keeps `schemaVersion: "1"`.

The factory reads these sources:

- `.ticket-workspace.json`: registered worker sessions.
- `docs/discussion.md`: the top-level Context and Current progress fields.
- `ticket.md`: the ticket source link, from the line labelled with `records.ticket_source.label`.
- `docs/` and `docs/decisions/`: Markdown and PDF file links inside the ticket folder.
- `docs/evidence/`: the file count, without reading the evidence.
- The local T3 SQLite projections: registered threads, pending requests, and latest turns.

`fields` keeps the Product state, Implementation plan, Plan review, Status, Verified, Waiting on, and Next text. The parser accepts dated Status fields. It ignores nested list fields, fenced examples, comments, and unrelated sections. It keeps the first matching field. Verified entries can repeat. `links.prs` holds GitHub PR URLs from Status only. Document links use file URLs. `passed` lists the stations before the derived station. It does not prove each earlier gate.

The stations follow the ticket workflow: Workspace, Current state, Product, Technical plan, Build and verify, Delivery, Close. The first matching station rule wins:

| Rule | Record | Station |
| --- | --- | --- |
| `workspace-closed` | Archived runtime record, or Status begins closed, archived, workspace closed, or workspace archived | Close |
| `status-merged` | Status begins merged, or delivered followed immediately by a Merged sentence | Delivery |
| `status-delivered` | Status begins delivered, PR open/opened, phase 4 delivered/complete, done, or complete | Delivery |
| `plan-locked` | Implementation plan begins locked or settled | Build and verify |
| `product-settled` | Product state begins locked or settled | Technical plan |
| `current-state` | Status begins prepared for investigation, investigating, or current state | Current state |
| `product-draft` | Product state begins draft, without template alternatives | Product |
| `workspace-record` | Manifest exists; Status, Product state, and Implementation plan are absent | Workspace |
| `unmatched` | No preceding rule matches | Unknown |

Tone rules also use the first match:

| `toneRule` | Signal | Tone |
| --- | --- | --- |
| `waiting-on` | Nonempty Waiting on, except a value beginning none | gate |
| `open-request` | Pending request on a live registered thread | gate |
| `active-turn` | Nonterminal turn on a live registered thread | run |
| `status-blocked` | Status begins blocked or failed, optionally after phase 4 | stop |
| `failed-turn` | Most recent turn across live registered threads failed | stop |
| `names-user` | Status says for user review, decision, or approval; or Next names a user review, decision, approval, or a step by the user | gate |
| `records-complete` | Merged or closed station rule, or Status begins done or complete | ready |
| `no-live-signal` | No preceding signal matches | idle |

Archived and deleted threads stay distinct facts. They do not supply live signals. Completed, interrupted, failed, and cancelled turns are terminal. Other turn statuses mean working. Only request status `pending` means open. Requests appear newest first. Delivery alone does not imply a merge or a user request.

`database` tells available from unavailable, with the failure reason. Each worker's `t3.state` tells found, not-found, and unavailable apart. Found threads keep archive and deletion times, pending requests, and the latest turn. `environmentId` comes from the `environment-id` file in the database folder. A missing environment ID does not make a readable database unavailable.

The daemon reads the database that `harness.t3.state_db` names. Tests use temporary databases. `RuntimeManager` accepts `t3StateDb` and `t3EnvironmentFile` for isolated embedding. The reader uses `node:sqlite` with `readOnly: true`, a 100 ms busy timeout, and a two-second snapshot cache. It closes every connection after the snapshot. An unavailable SQLite module gives unavailable worker data. The reader never calls T3 APIs, opens T3 links, or writes to T3, ticket records, the tracker, or GitHub.

Record reads accept only regular files inside the resolved ticket folder, up to 1 MiB each. A bounded cache keeps at most 512 parsed files, keyed by file identity, size, and modification times. Missing, damaged, oversized, and inaccessible files become absent facts with source reasons. A damaged sibling does not stop status for other tickets. Directory walks inspect at most 2,000 entries and eight nested levels, and skip symbolic links. Evidence counts become lower bounds when limited. File links stop at 100, and worker sessions at 128 per ticket. T3 snapshots query at most 128 distinct thread IDs and 100 pending requests per thread. The response states each reached limit.

#### Pipeline and phase activity

`factory.pipeline` places the ticket on the line Plan, Build, and Ship:

- `step` is the planning step: 0 Current state, 1 Product, 2 Technical plan, or 3 when the plan is locked.
- `parts` lists the level-4 headings under `## Technical plan` in `docs/discussion.md`, at most 24. Prefixes such as `Phase 1:` and `2.` are removed. No record says which parts are built.
- `pr` is `none`, `open`, or `merged`, from the Status PR links and the `status-merged` rule.
- `history` lists the phases that the daemon has seen, with the time it first saw each one.

The daemon writes the history to `<stateDir>/phase-history.json` when a status or show read sees a new phase. Phases are `current-state`, `product`, `technical-plan`, `build`, `ship`, and `done`. The first entry of a ticket has `first: true`, because its start time is unknown. Archived tickets keep their history but do not add to it. Writes are serialized and atomic. The file keeps 32 entries per ticket and 512 tickets. A missing or damaged file starts an empty history.

`GET /api/activity?ticket=ID` reads the T3 activity of one ticket on demand. It is not part of status polling. It reads at most 16 registered threads, and per thread at most 20,000 minute rows, 5,000 turns, and 200 subagent runs. The newest rows are kept, and `limited: true` reports a reached limit. The response has `boundaries` and `phases.plan`, `phases.build`, and `phases.ship`.

`boundaries.build` and `boundaries.ship` give the time the ticket entered Build and Ship, with a `source`:

| Source | Boundary | Exact |
| --- | --- | --- |
| `observed` | A history entry that changed from an earlier group | Yes |
| `plan-review` | End of the last subagent run titled plan review, challenge, or recheck, started before the end of the lock day | No |
| `lock-date` | End of the day in the Implementation plan lock line | No |
| `pr-link` | Earliest T3 pull request link time | No |

Each phase has `state` (`active`, `done`, or `not-started`), its window, and the boundary source. `workingMs` sums turn time inside the window. `counts` adds commands, edits, tools, web searches, engineer messages, errors, questions, and subagent runs. Engineer messages leave out messages with `createdBy` other than `user`. `runs` lists at most 60 subagent runs by start time. Without a Build boundary after planning, all activity stays in Build with `whole: true`, and Plan and Ship have `recorded: false`.

The dashboard shows station meters, a Needs you group, the progress fields, and worker sessions. Copy thread ID copies the identifier. It does not build an unverified T3 link.

#### Factory map

`flow/factory-map.json` sets the lanes, rows, and tiles of the factory map. When the workflow changes, edit this file and reload the dashboard. No build is needed.

- `lanes` names the columns, left to right.
- Each row has a `stage`, its `tiles`, and `links`, which are pairs of lane names. The stage is one of `workspace`, `current-state`, `product`, `technical-plan`, `build`, `ship`, `merged`, and `closed`. A row cannot have an earlier stage than the row above it.
- A tile has a unique `id`, a `lane`, a `title`, and an optional `note`. `gate: true` marks a decision by the engineer. `count` (`sessions` or `parts`) replaces the note with a recorded count.
- `spines` draw a line down one lane, `from` the row of one tile `to` the row of another. `callouts` are dashed notes placed the same way.
- `detail` selects what a tile shows when opened: `source`, `worktrees`, `sessions`, `current-state`, `services`, `product-approval`, `product`, `plan-approval`, `plan`, `plan-review`, `build`, `review`, `verify`, `status`, `pr`, `ci`, `merge`, or `doc`. `doc` lists the docs files whose names contain `match`. A tile without `detail` does not open.

`GET /api/factory-map` reads and checks the file on each request. An invalid file returns `factory-map-invalid` with the field that failed, and the dashboard shows that message instead of the map. A detail that needs other ticket data needs a new kind in the dashboard source.

### Closing a workspace

The ticket action `Close workspace…` closes a finished ticket through `scripts/archive-ticket-workspace.sh`. The script stays the only code that archives and deletes.

- The preview opens in a dialog and is read-only. It runs the script with `--dry-run --confirm-delete` and shows what it would archive and every blocker. For each branch, it asks GitHub (`gh pr list`) for the branch's pull requests. A branch counts as merged only when a merged pull request has the current branch commit. A branch with no commits beyond `<remote>/<base_ref>` is also safe.
- A process inside the ticket folder blocks the close, unless it belongs to one of the ticket's own service process groups. Those services stop first.
- Unmerged work, work committed after the merged pull request, or an unknown merge status needs an extra `Abandon the unmerged work` confirmation. The branches are never deleted.
- On confirmation, the server repeats every check, stops the ticket services, waits until they exit, and runs the script with `--confirm-delete`. The script commits the ticket records and archives `ticket.md`, `docs/`, and the ticket history under `workspace.archive_dir`. It verifies the archive, then removes the worktrees, the ticket folder, and the bootstrap manifest. The runtime record disappears on the next status check.
- Worker session cleanup and branch deletion stay manual steps in the manager workflow.
- `ticketkit close TICKET` runs the same preview in the terminal, asks for confirmation, and then calls the dashboard close action. Add `--abandon-unmerged` for the extra confirmation and `--yes` to skip the prompt.
- `ticketkit cleanup [TICKET]` runs the preview for the named ticket. Without a ticket, it covers the ticket folder you run it from, or every active ticket outside a ticket folder. It reports `ready` when the workspace has no blockers and every branch is merged or unchanged, with at least one merged. A just-provisioned workspace is `no-work`. Unmerged commits, dirty worktrees, and unknown merge status are `blocked`. The command only reads. `--yes` closes the ready workspaces one at a time through the dashboard close action, without `--abandon-unmerged`, so a workspace that changed since the review stays. A failed close does not stop the rest and sets exit code 1.

### Syncing the base branch

The dashboard's sync action and `ticketkit sync TICKET --yes --json` use the same guarded operation:

- The manager reads the ticket's `.ticket-workspace.json` and uses only its declared worktrees and branches, in manifest order. It does not infer a branch from the current checkout.
- It fetches only `workspace.base_ref` from `workspace.remote`. It does not run `git pull`, fetch tags, or update other refs.
- Every declared worktree must exist, be a Git worktree, be on its declared branch, and be clean. A dirty worktree, detached HEAD, missing remote, or branch mismatch stops the operation before any merge.
- After every check and fetch succeeds, it merges the fetched ref into the declared branches. A clean merge or fast-forward completes automatically. A current branch reports `up-to-date`.
- A merge conflict stops the operation, reports the repository and the conflicting files, and leaves Git's conflict state for explicit resolution. The manager never resets, stashes, cleans, or runs `git merge --abort`.
- Sync never starts, stops, restarts, adopts, or probes services. If one repository merged before a later one fails, the result reports that partial outcome and keeps the merge.

The default JSON includes the ticket, source ref, the branch and status of each repository, commit hashes, and bounded conflict or error details. The dashboard names the action after the ticket's base branch, for example `Sync main`. Failures use the codes `sync-conflict` and `sync-failed`. The dashboard reports a clean merge or no-op in a toast, and shows the conflicting files in an error toast when Git refuses the merge.

## Remote deploys

The deploy commands use the module that `deploy.module` names in `ticketkit.json`. Without a module, they fail with `deploy-not-configured`. [docs/deploy-modules.md](../docs/deploy-modules.md) describes the module interface.

```sh
ticketkit deploy TICKET [--only ROLE] [MODULE OPTIONS] [--timeout MINUTES] [--yes] [--json]
ticketkit deployments [TICKET] [--no-live] [--json]
ticketkit undeploy TICKET [--only ROLE] [--yes] [--json]
```

- `deploy` shows the module's plan and asks for confirmation. `--yes` skips the prompt. With `--json`, a missing `--yes` returns `confirmation-required` with the plan.
- `deployments` lists the recorded deploys. Without `--no-live`, the module can add a live check.
- `undeploy` deletes the deployed roles that the module can delete.

The ticket pane shows the recorded deploys when a module is configured. `Deploy to <label>` runs `ticketkit deploy TICKET --yes` as a background job. The server makes the same plan first and refuses a plan that fails. `Delete deployed <role>…` asks for confirmation and then runs `ticketkit undeploy`. A job keeps running if the daemon reloads. Its output goes to `<state-dir>/deployments/<TICKET>.log`. A ticket runs one deploy job at a time.

Records live in `<state-dir>/deployments/<TICKET>.json`, with the last 20 results. `gh` uses `GH_CONFIG_DIR`, else `install.gh_config_dir`, else the gh default. Deploys do not start, stop, or change local services.

## Reliability

- A state file with invalid JSON or an unsupported schema is renamed to a timestamped `state.json.corrupt-*` file, and the daemon starts with a fresh registry. The runtime log records the quarantine, so the old state stays available for recovery.
- If a managed group cannot be safely verified, signalled, or stopped, the service becomes `orphaned` with `next: inspect`. Reconciliation does not relaunch it on top of an unknown process. A fresh `start` or `restart` clears the marker after a new inspection proves the group is gone.
- Desired running or stopped state and assigned ports persist outside ticket repositories. A stopped service stays stopped across a manager failure.
- Services run in detached groups and survive CLI and session closure. A manager restart reconciles verified identities before it starts replacements.
- The daemon opens its private socket before the first registry and process scan. `ping` answers at once. Other requests wait for initialization.
- Unexpected exits get up to `runtime.max_retries` automatic retries, with delays from `retry_initial_ms` up to `retry_max_ms`. After that, the state stays failed until an explicit start or restart. Port conflicts are tracked separately and retried when the port becomes free. `unhealthy_grace_ms` of observed health resets the crash retry budget.
- Reconciliation uses the process, listener, and console checks only. A later slow request or an application HTTP error does not trigger a restart. An unavailable shared dependency suppresses automatic restart cycles.
- Stop verifies the surviving process-group members before it signals them. It requires a stable empty group, waits for the assigned port to become free, and escalates to SIGKILL only for its own group. A startup attempt also waits through a late child bind of the previous process. `runtime.stop_grace_ms`, `stop_kill_grace_ms`, and `port_release_grace_ms` set the waits.
- Each service gets private per-ticket `TMPDIR`, `TMP`, `TEMP`, and `TEMPDIR` folders under a short temporary root, which avoids macOS Unix-socket path limits. A service whose `env` uses `{diagnostics_dir}` gets a `logs/<ticket>/<service>-diagnostics` folder that survives retries.
- Reconciliation uses one asynchronous process and listener observation per pass. Startup polling reuses that snapshot for one second and serializes its application request per service. Read-only status, show, and doctor never send application requests.
- Process, listener, container, and launchd inspection commands have hard deadlines. A timed-out child is killed and the observation is marked unavailable.
- Preferred ports are tried upward through their range before allocation wraps to the range start. Completed event files and private temporary folders are removed after a verified stop.
- A temporary listener-inspection failure is indeterminate and never triggers an immediate restart. A new service needs a positive listener observation before it is ready. A ready managed service keeps its last known state while observation is unavailable.
- Manually launched ticket services appear as `unmanaged`. A listener counts as a service when it runs inside that service's worktree and listens on a port in the service's `port` range. Its language or process name does not matter. A listener outside the range, such as a debugger, is ignored. The CLI never adopts or kills them automatically. An intentional secondary listener does not demote a ready managed service. A first or partial start stops before launch when an external listener belongs to the ticket. Use `adopt` only after the user reviews and authorizes the exact process groups.
- `archive TICKET` safely stops the ticket and moves its runtime record to the archive. The worktree and logs stay. `restore TICKET` returns a record to discovery when its root still exists. `remove TICKET --yes` removes and dismisses only the runtime record. External services block archive and remove until the adoption flow reviews them.
- Missing active or archived roots are cleaned automatically only after a valid process snapshot proves that no managed, orphaned, or external process remains. `prune --yes` is the explicit fallback. It never deletes worktrees, archives, logs, or application files.
- Service logs keep a bounded tail, trimmed after 5 MiB.
- The runtime event log is a bounded JSON-lines file, `runtime.jsonl`, in the state folder. It records CLI calls, daemon requests and failures, process identity and signal decisions, readiness changes, dependency checks, retries, adoption, and launchd installation. It redacts secret-shaped fields and arguments. Read it with `ticketkit logs runtime`.

The `runtime` section of `ticketkit.json` sets the retry, startup, and stop timing. The defaults are initial choices, not measured guarantees. The daemon reads them when it starts, so restart the daemon after a change.

Measured on the first project's daemon, before the import into ticketkit: warm compact `status`, ticket `status`, `show`, and bounded `logs` took about 40 to 45 ms with CLI startup. An idempotent `start` of a healthy ticket took about 0.65 s. The first `doctor` took about 0.7 to 0.9 s with the container checks, and a repeated call took about 0.06 s from its cache.

## Shared dependencies

`dependencies` in `ticketkit.json` declares the services that every ticket shares, such as a database. Status reports a bounded TCP check of each dependency port. `doctor` also runs the checks of each dependency container. Those checks are read-only. A ticket stop or restart never stops a dependency.

`ticketkit deps start` and `ticketkit deps stop --yes` run `install.container_command start` or `stop` on the declared containers. The dashboard command menu has the same two actions. Stop asks for confirmation because every ticket uses the dependencies. The command waits up to 30 seconds for each container port to open or close, and `settled: false` reports that they did not. While a dependency is unreachable, ticket services report `dependency-unavailable`. Reconciliation starts their desired services again after every dependency is reachable.

The application check after a start is narrow: it proves that the fresh service can serve its `ready` request. It does not prove feature behavior, every route, or every query.

## Installation

Run `install.sh` at the repository root. The repository README describes it. `ticketkit install` links `ticketkit` and the configured aliases into `~/.local/bin` and installs the launchd job `install.launchd_label`. Put `~/.local/bin` on `PATH` if it is absent. The job runs after login, and launchd restarts it after a crash. The installer records the Node executable path and `PATH`, so rerun it after a Node change. It refuses unrelated existing commands or service files.

`install --no-load` writes the commands and the service file without loading the service. `install-service` installs only the service. A CLI-started daemon moves to launchd with its detached services kept. If a daemon and its socket are alive but a short ping misses, the CLI keeps that daemon. It makes one bounded launchd kickstart attempt only when the daemon is down. Without the service, the first command starts a detached daemon, but it cannot restart itself.

`--state-dir PATH` replaces `install.state_dir` for one command. Use it for isolated environments and tests. Do not share one state folder between workspaces.

## Troubleshooting

For a normal agent startup, use one command and read its response:

```sh
ticketkit start TICKET --json
```

On success, use `ready` and `urls` from that response. Do not run `show` only to repeat them. On failure, read `error.details.role`, `error.details.ticket`, and `error.details.diagnostic` first. Run one focused follow-up only when needed:

```sh
ticketkit doctor TICKET --json                    # manifest, dependency, or configuration issue
ticketkit logs TICKET [SERVICE] --bytes 16384     # missing or short startup excerpt
ticketkit logs runtime                            # CLI or daemon failure
```

The compact `next` field is the handoff rule:

| `next` | Meaning |
| --- | --- |
| `none` | No lifecycle action is needed. |
| `poll` | The service waits for readiness or for a port conflict to clear, and the manager is already retrying. |
| `start` | One explicit retry is appropriate. |
| `adopt` | Review the external process handoff. |
| `prune` | A missing-root record is ready for cleanup. |
| `inspect` | A process group needs human review before another launch. |

The main startup codes:

| Code | Meaning |
| --- | --- |
| `start-timeout` | An attempt reached its deadline. A retry can still be pending. |
| `start-failed` | The retry budget is exhausted. |
| `unmanaged-services` | Use the explicit adopt flow. |
| `orphaned-process` | A prior group could not be safely stopped. A fresh start clears it when the group is gone. |
| `port-conflict` | A foreign process owns the port. Owner PIDs are included when observed. |
| `dependency-unavailable` | A shared dependency is unreachable. |
| `service-unavailable` | The daemon did not answer. Read the stderr path in the error details. |

Unknown options return exit code 2. Lifecycle and runtime failures return exit code 1. Read-only calls use the daemon's short cache, so do not poll in a tight loop. Use `show TICKET --json` after an uncertain mutation or when exact paths are needed.

Each event includes `timestamp`, `pid`, `component`, `level`, and `event`. Related CLI, client, daemon, and manager records share the `requestId` of a request. `daemon-errors.log` and `logs/daemon.stderr.log` hold uncaught and launchd-level failures.

The runtime skill (`skills/ticket-runtime/`) gives agents the same rules in short form.

## Validation

`npm test` runs disposable process and HTTP fixtures. It covers startup order, partial and full adoption, concurrent reuse, port allocation and conflicts, missing worktrees, isolated temporary folders, startup failure diagnosis, retry exhaustion, readiness checks, cleanup, state quarantine, command JSON, pipe-safe log output, and cancellation during startup. Run it serially: `node --test --test-concurrency=1 test/*.test.mjs`.

For the end-to-end PTY acceptance run, use `TICKETKIT_RUN_PTY_ACCEPTANCE=1 node test/pty-acceptance.mjs`. It creates disposable demo tickets, runs real detached HTTP child processes through the CLI and daemon, and removes its worktrees and temporary roots when complete. Set `TICKETKIT_PTY_ONLY=daemon`, or another scenario name in the script, to run one case.
