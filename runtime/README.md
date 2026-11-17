# Acelab ticket runtime

A Mac-local CLI and background service for ticket frontend/API servers. Humans get a table; agents get a compact live summary with `--json` and full diagnostic fields with `--verbose`.

```sh
aceticket start TICKET --json
aceticket status [TICKET] --json  # existing runtime or fleet view
aceticket show TICKET --json  # later inspection when needed
aceticket ui                 # open the local companion dashboard
aceticket logs TICKET [api|frontend|fe] --follow
aceticket logs runtime --follow
aceticket restart TICKET api
aceticket restart TICKET --rebuild  # explicit incremental API rebuild
aceticket stop TICKET
aceticket prune [TICKET] --yes
aceticket archive TICKET --yes
aceticket archived [TICKET]
aceticket restore TICKET
aceticket remove TICKET --yes
aceticket doctor TICKET
aceticket adopt TICKET --yes --json
aceticket sync-staging TICKET --yes --json
aceticket deploy TICKET          # Cloud Run deploy through the GitHub workflows
aceticket deployments [TICKET]
aceticket undeploy TICKET --only frontend
npm run desktop              # small always-on-top Electron companion
npm run desktop:install      # install ~/Applications/aceticket.app on macOS
```

`start` discovers the ticket from its `.ticket-workspace.json`, assigns free ports, starts its API followed by its frontend, and waits for process, listener, startup-console, and application readiness. The API must return a 2xx JSON array from `/api/configuration-settings`; the frontend may return a normal 2xx response or an authentication redirect such as 302 from `/`. The handoff waits through the first route compilation instead of returning a URL for a listener that is not yet usable. Concurrent starts share the same environment. Existing healthy servers are reused. Backend-only manifests are supported. Frontend-only manifests need a backend worktree under the existing ticket workflow rules.

Use `start TICKET --api-port 5110 --frontend-port 3010` to explicitly change ports. Occupied ports are rejected before stopping an existing environment. Reassignment restarts the paired servers with consistent URLs. The final OS bind remains authoritative; a process outside the manager can race port selection, which is reported as a conflict. Framework-owned Nuxt HMR ports are allocated by Nuxt and appear in unmanaged listener details when inspecting external services.

`adopt TICKET --yes --json` is the single-command handoff for services already running from the ticket's declared worktrees. It checks the shared databases, captures each exact process group and listener, verifies every member belongs to the matching worktree, stops only those external groups, and starts the ticket through the managed launchers. If one role is already manager-owned, adoption preserves that verified process and port. When a manager-owned API has a frontend on another port, the exact external frontend group is safely stopped and relaunched on the API's configured frontend port after that target is verified free; this keeps browser origin and CORS settings valid without manual cleanup. Its compact response includes the URLs, readiness, role PIDs, retry state, and a bounded startup diagnostic when the replacement build fails. Interactive `adopt TICKET` prints the PIDs, process groups, ports, and paths before asking for confirmation. `--yes` is for a non-interactive handoff only when the user's current authorization covers the exact discovered services. Adoption never guesses from a port or ticket name and never adopts automatically. Do not run `show`, `doctor`, or `logs` first just to prepare an authorized handoff, and do not run `start` after adoption succeeds or while its response says `next: poll`; the manager is already retrying.

## Companion dashboard

Run `aceticket ui` to print the dashboard URL. The existing runtime daemon serves it on loopback.
The dashboard comes from the `aceticket-ui` React app and its shadcn components.
The runtime includes `ui/index.html` and hashed assets under `ui/assets/`. The daemon needs no frontend build tools.
Include these built assets when committing the reviewed dashboard changes.

To rebuild from the Mac app checkout:

```sh
cd ~/code/acelab/aceticket-ui
npm run build:runtime
```

Set `ACETICKET_RUNTIME_ROOT` when the runtime checkout is elsewhere.
The build stages output, copies assets, and replaces `index.html` last. It excludes the gallery.
The daemon loads files at startup. A rebuild does not change the running daemon.

The header search filters tickets. Tickets that need the engineer appear first. The pane shows services, failures, the factory station, and Cloud Run once a deploy exists. Details opens process IDs and the full record.
The header shows the main action. Service lines show frequent role actions. All actions contains the complete ordered action list, refresh, archived tickets, and prune.
Up and Down select tickets. Enter runs the main action. Tab moves into actions. Escape returns to search or leaves logs.
One click selects a ticket. Double-click runs its main action. Logs follow new output until the reader scrolls up.
Colours follow the system theme.

From 620 px wide, drag the vertical divider to change list width. Below 620 px, drag the horizontal divider to change list height.
Focused arrow keys resize the divider. Double-click restores the default. Local storage keeps each layout separately.

For a desktop view, run `npm run desktop` from this directory. Electron uses the same dashboard in a 720×460 window.
Drag the header to move the window. The pin icon controls its always-on-top setting. The first click on an unfocused window acts immediately.
`npm run desktop:install` installs the companion at `~/Applications/aceticket.app`. It refuses unrelated applications at that path.
Web links open in the normal browser. Ticket notes and docs open through the runtime in their system applications.
The renderer has no Node.js or database access. The loopback daemon remains the control surface.

To switch an installed launchd daemon after review, send a graceful termination request:

```sh
launchctl kill SIGTERM "gui/$(id -u)/com.acelab.runtime"
```

The installed KeepAlive job starts the daemon again. Reload the dashboard after the new daemon responds.
Running ticket services use detached process groups. Shutdown drains the mutation queue and leaves those services running.
The new daemon reconciles their recorded identities. The dashboard is briefly unavailable during the restart.

To restore the old server and dashboard, run these commands inside this runtime repository:

```sh
git restore --source=bf4fd795f22d4451a5bb963475cd83fc7d132462 -- src/ui-server.mjs ui
launchctl kill SIGTERM "gui/$(id -u)/com.acelab.runtime"
```

The baseline server ignores leftover hashed assets. Runtime state and ticket worktrees are outside this rollback.
The rebuild checks do not restart the live daemon or launch Electron.

Start, stop, restart, sync staging, deploy, archive, and restore run on one click; the server still requires each mutation to carry an explicit confirmation flag. Adoption displays each discovered PID, process group, port, and worktree path, then sends that exact snapshot back for a fresh server-side verification. The dashboard can archive a ticket's runtime record, restore it later, or remove and dismiss the record after confirmation; these actions never delete a worktree or log. A dismissed ticket stays hidden from discovery until an explicit start or adopt reactivates it. Prune shows stale records before confirmation. The dashboard has no database access, arbitrary PID/port kill action, or application-level lifecycle loop; its manual application checks are diagnostic only and do not cause a restart. Agents should use `aceticket start TICKET --json` for the one-command handoff and use the dashboard when a human needs to inspect or operate the same runtime.
Dashboard mutations accept only JSON requests from the same loopback dashboard origin; the loopback server is not a network control API.

### Factory observations

Each ticket in `status` and `show` includes `factory`.
The same object passes through `/api/status`, `/api/show`, and compact or verbose CLI JSON.
The additive field keeps `schemaVersion: "1"` and preserves existing fields.

The factory reads these existing sources:

- `.ticket-workspace.json`: registered worker sessions.
- `docs/discussion.md`: top-level Context and Current progress fields.
- `ticket.md`: the Linear link.
- `docs/` and `docs/decisions/`: Markdown and PDF file links inside the ticket folder.
- `docs/evidence/`: file count, without reading evidence contents.
- The local T3 SQLite projections: registered threads, pending requests, and latest turns.

`fields` preserves Product state, Implementation plan, Plan review, Status, Verified, Waiting on, and Next text.
The parser accepts dated Status fields. It ignores nested list fields, fenced examples, comments, and unrelated sections.
It keeps the first matching field. Verified entries can repeat.
`links.prs` contains GitHub PR URLs from Status only. Document links use file URLs.
`passed` lists stations before the derived station. It does not prove each historical gate independently.

The stations follow the ticket workflow: Workspace, Current state, Product, Technical plan, Build and verify, Delivery, Close.
The first matching station rule wins:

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

Archived and deleted threads remain distinct facts. They do not supply live signals.
Completed, interrupted, failed, and cancelled turns are terminal. Other turn statuses mean working.
Only request status `pending` means open. Requests appear newest first.
Delivery by itself does not imply a merge or a user request.

`database` distinguishes available from unavailable, with the failure reason.
Each worker's `t3.state` distinguishes found, not-found, and unavailable.
Found threads retain archive and deletion timestamps, pending requests, and the latest turn.
`environmentId` comes from the database directory's `environment-id` file.
A missing environment ID does not make an otherwise readable database unavailable.

The database defaults to `~/.t3-stable-client/userdata/statev2.sqlite`.
`ACETICKET_T3_STATE_DB` overrides its path. Tests use temporary databases.
`RuntimeManager` configuration accepts `t3StateDb` and `t3EnvironmentFile` for isolated embedding.
The reader uses `node:sqlite` with `readOnly: true`, a 100 ms busy timeout, and a two-second snapshot cache.
It closes every connection after the snapshot. An unavailable SQLite module is reported as unavailable worker data.
It never calls T3 APIs, opens T3 links, or writes to T3, ticket records, Linear, or GitHub.

Record reads accept only regular files inside the resolved ticket folder, up to 1 MiB each.
A bounded cache retains at most 512 parsed files, keyed by file identity, size, and modification times.
Missing, damaged, oversized, and inaccessible files become absent facts with source reasons.
A damaged sibling does not stop status for other tickets.
Directory walks inspect at most 2,000 entries and eight nested directory levels. They skip symbolic links.
Evidence counts become lower bounds when limited. File links stop at 100, and worker sessions stop at 128 per ticket.
T3 snapshots query at most 128 distinct thread IDs and 100 pending requests per thread.
Sessions beyond the snapshot limit report unavailable facts. Request and session limits are explicit in the response.

#### Pipeline and phase activity

`factory.pipeline` places the ticket on the line Plan, Build, and Ship:

- `step` is the planning step: 0 Current state, 1 Product, 2 Technical plan, or 3 when the plan is locked.
- `parts` lists the level-4 headings under `## Technical plan` in `docs/discussion.md`, at most 24.
  Prefixes such as `Phase 1:` and `2.` are removed. No record says which parts are built.
- `pr` is `none`, `open`, or `merged`, from the Status PR links and the `status-merged` rule.
- `history` lists the phases the daemon has seen, with the time it first saw each one.

The daemon writes the history to `<stateDir>/phase-history.json` when a status or show read sees a new phase.
Phases are `current-state`, `product`, `technical-plan`, `build`, `ship`, and `done`.
The first entry for a ticket has `first: true`. The ticket was already in that phase, so its start time is unknown.
Archived tickets keep their history but do not add to it.
Writes are serialized and atomic. The file keeps 32 entries per ticket and 512 tickets.
A missing or damaged file starts an empty history. It does not stop status.

`GET /api/activity?ticket=ID` reads T3 activity for one ticket on demand. It is not part of status polling.
It reads at most 16 registered threads, and per thread at most 20,000 minute rows, 5,000 turns, and 200 subagent runs.
The newest rows are kept. `limited: true` reports a reached limit.
The response has `boundaries` and `phases.plan`, `phases.build`, and `phases.ship`.

`boundaries.build` and `boundaries.ship` give the time the ticket entered Build and Ship, with a `source`:

| Source | Boundary | Exact |
| --- | --- | --- |
| `observed` | A history entry that changed from an earlier group | Yes |
| `plan-review` | End of the last subagent run titled plan review, challenge, or recheck, started before the end of the lock day | No |
| `lock-date` | End of the day in the Implementation plan lock line | No |
| `pr-link` | Earliest T3 pull request link time | No |

Each phase has `state` (`active`, `done`, or `not-started`), its window, and the boundary source.
`workingMs` sums turn time inside the window. `counts` adds commands, edits, tools, web searches, engineer messages, errors, questions, and subagent runs.
Engineer messages exclude messages with `createdBy` other than `user`. `runs` lists at most 60 subagent runs by start time.
Without a Build boundary after planning, all activity stays in Build with `whole: true`. Plan and Ship then have `recorded: false`.

The dashboard shows station meters, a Needs you group, original progress fields, and worker sessions.
Copy thread ID copies the identifier. It does not construct an unverified T3 deep link.
An old daemon without `factory` keeps the existing service dashboard.
The main action, service controls, and resizable ticket list keep their existing behavior.

#### Factory map

`acelab-worktrees/factory-map.json` sets the lanes, rows, and tiles of the factory map. When the ticket workflow changes, edit this file and reload the dashboard. No build is needed.

- `lanes` names the columns, left to right.
- Each row has a `stage`, its `tiles`, and `links`, which are pairs of lane names. The stage is one of `workspace`, `current-state`, `product`, `technical-plan`, `build`, `ship`, `merged`, and `closed`, and a row cannot have an earlier stage than the row above it.
- A tile has a unique `id`, a `lane`, a `title`, and an optional `note`. `gate: true` marks a decision by the engineer. `count` (`sessions` or `parts`) replaces the note with a recorded count.
- `spines` draw a line down one lane, `from` the row of one tile `to` the row of another. `callouts` are dashed notes placed the same way.
- `detail` selects what a tile shows when opened: `linear`, `worktrees`, `sessions`, `current-state`, `services`, `product-approval`, `product`, `plan-approval`, `plan`, `plan-review`, `build`, `review`, `verify`, `status`, `pr`, `ci`, `merge`, or `doc`. `doc` lists the docs files whose names contain `match`. A tile without `detail` does not open.

`GET /api/factory-map` reads and checks the file on each request. An invalid file returns `factory-map-invalid` with the field that failed, and the dashboard shows that message instead of the map. A detail that needs other ticket data needs a new kind in the dashboard source.

### Closing a workspace

The ticket action `Close workspace…` closes a finished ticket through the manager's archive script, `acelab-worktrees/scripts/archive-ticket-workspace.sh`. The script stays the only code that archives and deletes.

- The preview opens in a modal dialog and is read-only. It runs the script with `--dry-run --confirm-delete` and shows what it would archive and every blocker. For each branch, it asks GitHub (`gh pr list`) for the branch's pull requests. A branch counts as merged only when a merged pull request has the current branch commit. A branch with no commits beyond `origin/staging` is also safe.
- A process inside the ticket folder blocks the close, unless it belongs to the ticket's own API or frontend process group. Those services are stopped first.
- Unmerged work, work committed after the merged pull request, or an unknown merge status needs an extra `Abandon the unmerged work` confirmation. The branches are never deleted.
- On confirmation, the server repeats every check, stops the ticket services, waits until they exit, and runs the script with `--confirm-delete`. The script commits the ticket records, archives `ticket.md`, `docs/`, and the ticket history under `acelab-worktrees/archive/`, verifies the archive, and then removes the worktrees, the ticket folder, and the bootstrap manifest. The runtime record disappears on the next status check because the folder is gone.
- Worker session cleanup and branch deletion stay manual steps in the manager workflow.

### Syncing staging

The dashboard's `Sync staging…` ticket action and `aceticket sync-staging TICKET --yes --json` use the same guarded operation:

- The manager reads the ticket's `.ticket-workspace.json` and uses only its declared frontend/backend worktrees and branches. It does not infer a branch from the current checkout.
- It fetches only the configured remote's `staging` branch (`origin` by default). It does not run `git pull`, fetch tags, or update unrelated refs.
- Every declared worktree must exist, be a Git worktree, be on its declared branch, and be clean. A dirty worktree, detached HEAD, missing remote, or branch mismatch stops the operation before any merge.
- After all preflight checks and fetches succeed, it merges the fetched staging ref into the declared branches. A clean merge or fast-forward is completed automatically; an already-current branch is reported as `up-to-date`.
- A merge conflict stops the operation immediately, reports the role and conflicting files, and leaves Git's conflict state untouched for explicit resolution. The manager never resets, stashes, cleans, or runs `git merge --abort`.
- Sync never starts, stops, restarts, adopts, or probes ticket services. If one repository has already merged before a later repository fails, the result reports that partial outcome and does not undo the successful merge.

The default JSON is compact: it includes the ticket, source ref, per-role branch/status, commit hashes, and bounded conflict/error details. The dashboard runs it on one click, reports a clean merge or no-op in a toast, and shows the conflicting files in an error toast when Git refuses the merge. The pane returns to the ticket.

`--timeout SECONDS` sets the readiness deadline for each startup attempt. Without it, `start`, `adopt`, and `restart` allow 180 seconds for an API build and 180 seconds for the frontend; an explicit value overrides the selected role deadlines. Startup checks poll once per second and issue at most one bounded application request at a time, so a cold Nuxt compile does not create a request storm or repeated process scans. For Nuxt frontends, the manager waits for the current attempt's Nitro build signal before making that one request; this avoids probing while Vite workers are still restarting. A role is ready for the lifecycle handoff only after its verified managed process owns the assigned listener, its current-attempt console output has no known startup-fatal error, and its declared application route responds. Frontend readiness accepts status codes from 100 through 499, including the normal Nuxt authentication redirect; API readiness requires a 2xx response and a JSON array from `/api/configuration-settings`. Lifecycle commands follow the manager's bounded automatic retries and return only when the requested services are ready or the retry budget is exhausted. A crash-loop or persistently unhealthy start returns `start-failed` with the failed role, retry count, failure kind, and a bounded role-log diagnostic. A `start-timeout` can remain in read-only state while a background retry is pending. A `port-conflict` does not consume the crash retry budget: the daemon keeps checking the port and relaunches the desired role as soon as the foreign listener exits. While the port is occupied, compact output reports `next: poll` and the current owner PIDs; let the manager clear it automatically. `start --json`, `adopt --json`, and `restart --json` are the agent handoffs: each blocks until the requested services are ready and includes `ready`, both URLs, assigned ports, role states/PIDs, each role's `next` action, and compact database health when available. When restarting both roles, the API passes its application check before the frontend is started. `stop` cancels a pending start. Restarting an unprovisioned ticket reports that `start` is required first.

JSON responses are compact summaries by default so agents do not spend context on repeated paths, null fields, healthy probe details, or every successful doctor check. Ticket `ports` and `urls` appear once at the top level; role summaries add state, desired state, `next`, retry budget, relevant live PIDs, failures, and `observedUrl` for an unmanaged listener. Dead managed process records and stale history for stopped roles are omitted from compact output. A missing worktree is removed from the active or archived registry on the next verified status/reconcile when no managed or external process remains; `prune` remains the explicit preview/fallback. Archived records are listed by `aceticket archived` and are not rediscovered until restored. Successful lifecycle responses add `ready`; failed `start --json` and `adopt --json` responses add a diagnostic excerpt capped at 4 KiB, and compact `show TICKET --json` includes the same bounded excerpt when a role is failing. Add `--verbose` to keep full diagnostic fields; verbose JSON is pretty-printed. Log commands return a 16 KiB tail by default, set `--bytes N` for a larger tail up to 1 MiB, and mark shortened output with `truncated: true`. Runtime-log tails are aligned to complete JSON-lines records when possible and never exceed the requested byte budget. `--follow` emits only new log content, not repeated empty snapshots, and exits when its output reader closes. Use `aceticket logs TICKET fe` as a short alias for the frontend log. Successful read-only polling does not write CLI/client/daemon request bookkeeping to the runtime log; failures and lifecycle, readiness, retry, adoption, dependency, and service events remain recorded. `status`, `show`, `logs`, `doctor`, and `archived` are direct read requests. The daemon refreshes process/listener observations in the background and serves them from a five-second cache, so the first read after daemon boot may pay the initial scan while repeated reads stay cheap. Lifecycle, adoption, archive, restore, and remove safety checks always use fresh process and port ownership data.

## Remote deploys

`aceticket deploy TICKET` deploys the ticket's pushed branches to Cloud Run through the repositories' own GitHub Actions workflows. The workflows stay the source of truth for the build; the CLI dispatches them, waits, finds the service URL, checks it, and records the result.

```sh
aceticket deploy TICKET [--only api|frontend] [--db-name NAME] [--api-url URL] [--link-email-urls] [--allow-unpushed] [--timeout MINUTES] [--yes] [--json]
aceticket deployments [TICKET] [--no-live] [--json]
aceticket undeploy TICKET [--only api|frontend] [--yes] [--json]
```

- `deploy` reads the branches from `.ticket-workspace.json`. It runs AcelabApi "Deploy Feature Branch" (`deploy-feature-branch.yml`) first, then acelabpublicsite "Deploy Custom" (`deploy-custom.yml`) with `api-base-url` set to the new API URL plus `/api/`. These are the workflow defaults otherwise.
- Before dispatch, it shows the plan: repository, branch, remote commit, and service name for each role. It asks for confirmation; `--yes` skips the prompt. With `--json`, a missing `--yes` returns `confirmation-required` with the plan.
- The workflows deploy the remote branch. A branch that is not pushed, or whose remote commit differs from the worktree, stops the deploy. `--allow-unpushed` deploys the remote commit anyway. Uncommitted changes produce a warning.
- The API runs DbUp migrations at startup on the default feature-branch database, or on `--db-name NAME`.
- `--only frontend` builds against `--api-url` or the API recorded for the ticket.
- `--link-email-urls` also sets the API's `environment-base-url` to the frontend URL, so email links open the deployed frontend. When the frontend URL is not yet known, the API is deployed a second time with it. Without the flag, email links use the workflow default.
- Each run's jobs are reported while it runs. A failed run reports the failed jobs and a log tail. If `gh workflow run` fails, the CLI retries once only when no run was created.
- Readiness: the API must return a 2xx JSON array from `/api/configuration-settings`; the frontend must answer below 500 and reference the API host.
- `deployments` lists recorded deployments with a live check and any push-triggered rebuild since the deploy. A push to a branch with an existing environment redeploys it automatically.
- `undeploy` deletes the frontend service with "Cleanup Custom" (`cleanup-custom.yml`). No workflow deletes one feature-branch API; the daily Cleanup Review job deletes it after its branch is deleted. `undeploy` reports the API as `not-supported`.

The dashboard's ticket pane includes the Cloud Run deploys. It shows each recorded deploy with its commit, age, live check, run link, and URL. `Deploy to Cloud Run` runs `aceticket deploy TICKET --yes` as a background job on one click; the server builds the same plan and refuses an unpushed branch. `Delete deployed frontend…` asks for confirmation in a modal and then runs `aceticket undeploy TICKET --only frontend --yes`. The job keeps running if the daemon reloads, and its output goes to `<state-dir>/deployments/<TICKET>.log`. The pane refreshes while a deploy runs. A ticket runs one deploy at a time; a deploy whose GitHub run is still going blocks another from the CLI or the dashboard.

Records live in `<state-dir>/deployments/<TICKET>.json`, with the last 20 results. `gh` uses `GH_CONFIG_DIR`, else `ACETICKET_GH_CONFIG_DIR`, else `~/.config/gh-acelab` when it exists. Deploys do not start, stop, or change local services.

## API build and restart behavior

The first API start uses the existing `run-backend-localdb.sh` launcher. The launcher checks the cached Debug output before every API launch: it skips MSBuild when that output is current, and falls back to an incremental build when the output is missing or source/project inputs changed. This keeps ordinary starts and restarts short without serving stale code after an edit.

Use `aceticket restart TICKET [api|frontend] --json` for the normal warm stop/start. Use `aceticket restart TICKET --rebuild --json` when you want to force the incremental build path, for example after changing project references or when build output may be damaged. `--rebuild` does not delete `bin`, `obj`, NuGet caches, or Nuxt caches. The single-node MSBuild settings remain on the build path because they contain the known child-node failure; they are no longer paid on an unchanged API restart.

The frontend still starts its normal Nuxt development process after a stop because its in-memory route cache belongs to the process. The lifecycle handoff waits for the Nitro build signal, then makes one bounded request to `/`, accepts the normal authentication redirect, and waits through any remaining first-request work without issuing overlapping probes. A later `status` remains listener/console based and does not repeat that request; use the dashboard's manual check when a later application check is needed.

## Reliability

- A state file with invalid JSON or an unsupported schema is renamed to a timestamped `state.json.corrupt-*` file and the daemon boots with a fresh registry; the runtime log records the quarantine so the old state remains available for recovery.
- If a managed group cannot be safely verified, signaled, or stopped, the role becomes `orphaned` with `next: inspect`; reconciliation does not relaunch it on top of an unknown process. A fresh `start` or `restart` clears the marker automatically after a new inspection proves the exact group is gone, but still refuses to proceed while that group remains or inspection is unavailable.

- Desired running/stopped state and assigned ports persist outside ticket repositories. A stopped service stays stopped across manager failure.
- Servers run in detached groups and survive CLI/session closure. Manager restart reconciles verified identities before starting replacements.
- The daemon opens its private socket before the initial registry/process scan. `ping` responds immediately; normal requests wait for initialization instead of failing with a misleading unavailable-service error during a slow boot.
- Unexpected exits receive up to three automatic retries, with delays starting at one second and capped at ten seconds. After exhaustion, state remains failed until an explicit start/restart. Port conflicts are tracked separately and are retried automatically when the port becomes free. A successful probe does not immediately reset the crash retry budget: thirty seconds of observed health does.
- Startup readiness uses the verified process group, assigned listener, current-attempt console output, and one bounded application request for both roles. Reconciliation remains process/listener/console based, so a later slow Nuxt route compile or application-level HTTP error does not trigger a lifecycle restart. Shared database unavailability suppresses automatic server restart cycles.
- Stop verifies surviving process-group members before signaling, requires a stable empty group observation, waits for the assigned port to become free, and escalates to SIGKILL only for its own group if needed. A startup attempt also waits through a late child bind so a previous `ApiSite` cannot race the replacement onto the same port. The normal SIGTERM grace is 5 seconds, followed by a 3-second kill grace; override them with `ACELAB_RUNTIME_STOP_GRACE_MS`, `ACELAB_RUNTIME_STOP_KILL_GRACE_MS`, and `ACELAB_RUNTIME_PORT_RELEASE_GRACE_MS` when a local toolchain needs different values.
- Managed roles receive private per-ticket, per-role `TMPDIR`/`TMP`/`TEMP`/`TEMPDIR` directories under a short user-temporary root, avoiding macOS Unix-socket path limits. API roles also send MSBuild child-node diagnostics to the ticket's `logs/<ticket>/msbuild` directory. The local-DB launcher disables build-server reuse, limits MSBuild to one node, disables shared Roslyn compilation, and prevents parallel project builds so a cancelled retry cannot poison the next API build. These settings trade some build speed for repeatable ticket startup.
- Reconciliation uses one asynchronous process/listener observation per pass. Startup readiness polling reuses that snapshot for one second, performs one cached listener-ownership check per role, and serializes its bounded application request per role. Read-only status/show/doctor never add application requests.
- Process, listener, Docker, and launchd inspection commands have hard deadlines. A timed-out child is killed and the observation is marked unavailable, so a slow OS inspection cannot hold the daemon socket or dashboard open indefinitely.
- Preferred API and frontend ports are tried upward through their role ranges before allocation wraps to the range start; there is no arbitrary 150-port search cap. Completed role event files and private temporary directories are removed after a verified stop, and inactive event files are bounded during log maintenance. A closed stdout pipe is treated as a normal CLI exit, so `aceticket logs runtime --bytes N | head` is safe.
- A temporary listener-inspection failure is reported as indeterminate and never triggers an immediate restart. A new role needs a positive listener observation before it is reported ready; an already-ready managed role keeps its last known state while observation is unavailable. Current-attempt startup-fatal console output remains actionable even if the process briefly binds its port. Ordinary request errors such as `Unhandled exception` and `Project Not Found` are not startup failures.
- Manually launched ticket servers appear as `unmanaged`; the CLI never adopts or kills them automatically. An intentional secondary listener does not demote an already-ready manager-owned role, and an idempotent `start` leaves it untouched while returning it as a warning. A first or partial start still stops before launch when an external listener belongs to the ticket. Use the explicit `adopt` handoff only after reviewing and authorizing the exact process groups; interactive confirmation binds the handoff to the reviewed PID, group, port, path, and start-time snapshot.
- `archive TICKET` is a reversible runtime-record action. It safely stops the ticket, moves its record to the archive, and keeps the worktree and logs available for later inspection. `archived` lists those records; `restore TICKET` returns one to active discovery only when its root still exists. `remove TICKET --yes` removes and dismisses only the runtime record after ownership checks; it never deletes worktrees, logs, or application files. The dismissed ticket stays hidden until an explicit `start` or `adopt` reactivates it. External services block archive/remove until the exact process groups are reviewed through the adoption flow.
- Missing active or archived roots are cleaned automatically only after a valid process snapshot proves that no managed, orphaned, or external process remains. `prune` is still an explicit runtime-state cleanup and preview/fallback for inactive records: `prune --yes` removes missing-root records and releases their reserved ports. It never deletes worktrees, archives, logs, or application files.
- Role logs retain a bounded tail (trimmed after 5 MiB); failure records and exit events remain available. Status is observed state, not a promise that every application feature works.
- The runtime event log is a bounded JSON-lines file at `runtime.jsonl` in the state directory. It records CLI invocations, daemon requests and failures, process identity and signal decisions, readiness transitions, dependency checks, retries, adoption, and launchd installation. It redacts secret-shaped fields and arguments. Derived unmanaged observations are never persisted in `state.json`; reads recalculate them from live process/listener data. Read it with `aceticket logs runtime` or `aceticket logs runtime --follow`; per-role logs still contain the raw API/frontend process output.

Timing defaults are initial operational choices, not measured performance guarantees. In the current live launchd check, warm compact `status`, ticket-scoped `status`, `show`, and bounded `logs` calls completed in about 40–45 ms including CLI startup; a healthy idempotent `start` completed in about 0.65 s including its live process, listener, and console checks; the first `doctor` took about 0.7–0.9 s for real Docker/seed checks and a repeated call took about 0.06 s from its short cache. Environment overrides: `ACELAB_RUNTIME_MAX_RETRIES`, `ACELAB_RUNTIME_RETRY_INITIAL_MS`, `ACELAB_RUNTIME_RETRY_MAX_MS`, `ACELAB_RUNTIME_STARTUP_DEADLINE_MS`, `ACELAB_RUNTIME_API_STARTUP_DEADLINE_MS`, `ACELAB_RUNTIME_FRONTEND_STARTUP_DEADLINE_MS`, `ACELAB_RUNTIME_APPLICATION_PROBE_TIMEOUT_MS`, and `ACELAB_RUNTIME_UNHEALTHY_GRACE_MS`. Set these before launching the service; reinstalling a service captures PATH, not arbitrary shell environment overrides. For persistent customization, use the launchd environment configuration.
`ACELAB_RUNTIME_STARTUP_POLL_INTERVAL_MS` changes the one-second startup poll interval for controlled testing or an unusual local toolchain; the normal agent workflow should keep the default.

## Databases and application configuration

The runtime does not rebuild an unchanged API on every restart. It uses the cached output after the first successful build and switches back to the incremental build path only when the backend launcher sees newer inputs or `--rebuild` is supplied.

Ordinary tickets share Postgres at localhost:55432 and Mongo at localhost:27018, database `acelab_dev`. Status reports bounded TCP reachability checks; `doctor` additionally verifies database responses and seed data. Those checks are read-only. A ticket stop/restart never stops either database.

`aceticket db start` and `aceticket db stop --yes` run `docker start` or `docker stop` on `acelab-worktree-postgres` and `acelab-worktree-mongo`.
The dashboard command menu has the same two actions. Stop asks for confirmation because every ticket API uses these databases.
The command waits up to 30 seconds for both ports to open or close. `settled: false` reports that they did not.
While the databases are down, ticket APIs report `dependency-unavailable`. Reconcile starts their desired services again after the databases are reachable.

The API uses the existing `run-backend-localdb.sh`, which pins the approved local database settings when the manager sets `ACELAB_LOCAL_ONLY=true` and validates seed data. The script is also the manager's build boundary: it applies the isolated MSBuild settings before launching the API against the same local database. `dotnet run` keeps the normal incremental `bin/obj` build cache; the manager does not clean or rebuild the API from scratch on each start. A cold wait can therefore be application initialization, database/Hangfire setup, or a changed worktree rather than a cache reset. The runtime supplies the ticket's frontend URL and CORS origins, while the launcher owns the local database credentials in one place. The frontend receives its ticket's API URL through `NUXT_PUBLIC_BASE_URL`, and Pusher channel authorization goes to the same API through `NUXT_PUBLIC_PUSHER_AUTH_ENDPOINT`. It does not rewrite `.env` or change the deployed Search API configuration.

The lifecycle handoff makes a narrow application check after process/listener ownership is verified: the API configuration route must return a 2xx JSON array, and the frontend root may return a 2xx response or an authentication redirect. This catches a failed fresh startup such as Nuxt/Vite IPC closure without treating an ordinary later request error as a startup failure. It does not prove feature behavior, every route, or every database query; verify those separately in the browser or with targeted application checks.

## Installation

From this directory:

```sh
./bin/aceticket install
```

This creates `~/.local/bin/aceticket` and a compatibility alias at `~/.local/bin/acelab`, then installs `~/Library/LaunchAgents/com.acelab.runtime.plist`. Put `~/.local/bin` on PATH if it is absent. The job runs after user login and launchd restores it after a crash. If a daemon process and its socket are still alive but a short ping misses, the CLI keeps that daemon and sends the request to it; it only makes one bounded launchd kickstart attempt when the managed daemon is actually down. The installer captures the Node executable path and PATH; rerun it after changing the Node installation. It refuses unrelated existing commands or service files. `aceticket` is the canonical command; `acelab` remains an existing-install compatibility alias.

`install --no-load` writes the command/service configuration without loading it. `install-service` installs only the background service. A CLI-started daemon is transferred to launchd with its detached servers preserved. Application startup itself never needs a terminal to stay open.

The default state directory is `~/Library/Application Support/Acelab/runtime`. `--state-dir PATH` and `--repo-root PATH` support isolated environments and tests. Avoid sharing one state directory between workspace roots. Without service installation, the first command starts a detached daemon, but it cannot restart itself until another CLI call.

## Troubleshooting

For a normal agent startup, use one command and consume its response:

```sh
aceticket start TICKET --json
```

On success, use `ready` and `urls` from that response; do not run `show` merely to repeat them. On failure, use `error.details.role`, `error.details.ticket`, and `error.details.diagnostic` first. Run one focused follow-up only if needed:

```sh
aceticket doctor TICKET --json             # manifest/dependency/configuration issue
    aceticket logs TICKET [api|frontend|fe] --bytes 16384 # missing or insufficient startup excerpt
aceticket logs runtime                     # CLI/daemon boundary failure
```

The compact `next` field is the handoff rule: `none` means no lifecycle action is needed, `poll` means the service is waiting for readiness or a recoverable port conflict to clear and the manager is already retrying, `start` means one explicit retry is appropriate, `adopt` means review the external process handoff, `prune` means a missing-root record is ready for cleanup, and `inspect` means a process group needs human review before another launch. Missing active or archived roots are removed automatically after a valid observation proves that no managed, orphaned, or external process remains. Use `archive` to keep a stopped runtime record for later, `archived` to list it, `restore` when its root still exists, and `remove` to dismiss the runtime record until an explicit `start` or `adopt` reactivates it. The main startup codes are `start-timeout` (an attempt reached its deadline and a retry may still be pending), `start-failed` (the retry budget is exhausted), `unmanaged-services` (use the explicit adopt flow), `orphaned-process` (a prior group could not be safely stopped and a fresh start will clear it when its group is gone), `port-conflict` (a foreign process owns the requested port; owner PIDs are included when observed), `dependency-unavailable` (the local database or launcher dependency is unavailable), and `service-unavailable` (read the daemon stderr path in the error details). Lifecycle commands follow scheduled retries and return `start-failed` when those retries are exhausted. Both `start --json` and `adopt --json` include a bounded failed-role diagnostic when a role log exists, and `show TICKET --json` includes one when a role remains failed. Read-only status/show/doctor/archived calls use the daemon's short observation cache; do not issue a rapid polling loop or run status/show/doctor before `start` or an authorized `adopt` just to obtain URLs. Unknown options return exit code 2; lifecycle and runtime failures return exit code 1.

Use `show TICKET --json` after an uncertain mutation or when exact paths are needed. Add `--verbose` only for a specific missing field. For a .NET startup failure mentioning `MSB4166`, `MSB3883`, or a missing temporary response file, the `start` or `adopt` error already includes a bounded API log excerpt; inspect the adjacent `msbuild` directory only when that excerpt is insufficient. Managed launches create those paths automatically and invoke the local-DB launcher with isolated build settings; do not switch the API to staging or another ticket's process while investigating.

Each event includes `timestamp`, `pid`, `component`, `level`, and `event`. Related CLI, client, daemon, and manager records share the `requestId` where a request crosses those boundaries. `daemon-errors.log` and `logs/daemon.stderr.log` remain available for uncaught or launchd-level failures.

## Agent prompt

For routine iteration, restart is warm: `aceticket restart TICKET [api|frontend] --json` stops and starts the selected process, reuses a current API build, and lets the launcher rebuild incrementally only when inputs changed. Use `--rebuild` to force that API build path; it does not clear caches. A frontend process necessarily rebuilds its in-memory Nuxt state after a stop, and the handoff waits for one bounded root request to confirm that the fresh process can serve its normal route.

> Prefer `aceticket start TICKET --json` as the single startup handoff. For an explicitly authorized existing service handoff, use `aceticket adopt TICKET --yes --json` once. Consume `ready`, `urls`, `ports`, role states/PIDs, `next`, and the bounded failed-start diagnostic directly; do not call `show` after a successful start/adopt just to obtain URLs. If an error's `details.next` is `poll`, the manager is already retrying: do not issue another lifecycle command; use one compact `aceticket show TICKET --json` later only if needed. Use `aceticket restart TICKET [api|frontend] --json` for a warm stop/start; add `--rebuild` only when the API needs an explicit incremental rebuild. It returns only after the requested role is ready. Use one focused `doctor`, role-log, or runtime-log follow-up only when the response is insufficient. Add `--verbose` only for a specific missing field. Read-only status/show/doctor are cache-backed and should be called once when a decision is needed, not in a tight loop. If status shows unmanaged services, do not kill them merely to free a port. Use `aceticket archive TICKET --yes --json` to keep a stopped runtime record for later, `aceticket archived --json` to find it, `aceticket restore TICKET --json` when its root remains, and `aceticket remove TICKET --yes --json` to dismiss the record until an explicit start or adopt reactivates it. Missing-root active or archived records are cleaned automatically once no process remains; use `aceticket prune --json` to preview the fallback cleanup. Leave servers running when your session ends. Stop or restart only the ticket/service needed for the current task. Shell access remains available; this interface helps coordinate work rather than restricting it.

No workspace guidance, bootstrap scripts, or application code is changed automatically by installation. The prompt above can be included in ticket worker instructions.

## Validation

`npm test` runs disposable process and HTTP fixtures. It covers paired startup, partial and full adoption of external process groups, concurrent reuse, preferred-port allocation, port conflicts and automatic recovery after a conflict clears, missing worktrees, backend-only tickets, isolated role temporary directories, MSBuild failure diagnosis, crash retry exhaustion, final readiness verification, process-group/artifact cleanup, state quarantine and derived-state removal, command JSON, pipe-safe log output, transient health/database failures, unhealthy retry exhaustion, and cancellation during startup. The coordinator also runs the CLI and launchd failure checks recorded in `implementation-results.md`.

For the end-to-end PTY acceptance run, use `ACELAB_RUN_PTY_ACCEPTANCE=1 node test/pty-acceptance.mjs`. It creates disposable demo tickets, runs real detached HTTP child processes through the CLI and daemon, and removes its own worktrees and temporary roots when complete. Set `ACELAB_PTY_ONLY=daemon` (or another scenario name in the script) to isolate one case while debugging.
