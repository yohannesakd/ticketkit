---
name: {{runtime_skill}}
description: "Use the {{cli}} CLI to discover and manage local ticket services, inspect URLs, readiness, logs, ports, and dependencies, and to deploy a ticket's branches through the workspace deploy module. Not for provisioning worktrees, editing application code, or other remote hosts."
---

# {{cli}} runtime CLI

Use this skill when a ticket's local services need to be started, inspected, stopped, restarted, or diagnosed. The CLI manages ticket-owned local services and its own runtime records; it does not change application code, Git worktree registration, shared dependencies, or agent permissions.

## Discover and inspect

- Use `{{cli}}` when it is on `PATH`. If it is not, use `~/.local/bin/{{cli}}`.
- Use `{{cli}} start TICKET --json` as the normal startup handoff; it discovers the ticket, checks for external services, assigns ports, starts the roles, and returns the URLs and readiness in one response. Use compact `{{cli}} status [TICKET] --json` for an existing runtime or fleet view; add `--verbose` only when a command needs full paths, process identities, or diagnostic fields. `status`, `show`, `logs`, and `doctor` are direct read requests: the daemon serves a five-second process/listener observation cache and refreshes it in the background. The daemon socket is available before its first scan, so a slow boot waits for initialization instead of returning a false service-unavailable error; repeated reads are intended to be cheap.
- Discovery reads `{{workspace_root}}/<ticket>/.ticket-workspace.json` and its declared repository targets. It skips `{{archive_dir}}`, `runtime`, hidden directories, and workspaces without a manifest. There is no separate registration or linking command.
- Use compact `{{cli}} show TICKET --json` when a later inspection needs the ticket's URLs, ports, role states, relevant PIDs, failures, unmanaged ownership, or a bounded failing-role log excerpt. Use `{{cli}} show TICKET --json --verbose` for resolved worktree paths, process identities, readiness details, metadata, and every log field.

## Companion dashboard

- Run `{{cli}} ui` to print the loopback URL for the dashboard served by the existing runtime daemon. It is a human view of the same manager; it does not start a second manager or access application databases.
- Run `npm run desktop` from `{{kit_root}}/runtime` when a small persistent desktop view is useful. It opens the same loopback dashboard in a 460×420 always-on-top Electron window positioned near the lower-right corner; `Pin` toggles that behavior and ticket links open in the normal browser. It is only a shell around the existing daemon, not another process manager.
- Use the dashboard for a searchable ticket list, state for each service, listening versus manual application checks, URLs and open links, retry progress, observation age, bounded log tails, and safe lifecycle buttons. Application checks are on demand and diagnostic only; they do not drive restarts.
- The adopt dialog is an explicit review: it shows each external PID, process group, port, and worktree path. The server rechecks the exact process snapshot before adoption. Stop, restart, archive, remove, and prune require confirmation; restore is reversible and checks that the worktree still exists. There is no arbitrary kill-by-port or arbitrary PID action.
- Dashboard mutations accept only JSON requests from the same loopback dashboard origin; use the CLI/daemon socket for agent automation.
- Agents should use `{{cli}} start TICKET --json` as the normal one-command handoff. Open the dashboard when a human needs to inspect or operate that same runtime, and continue to use the CLI for compact machine-readable results.

## Run the ticket services

Normal `restart` is a warm stop/start. For a service with `"rebuild": true` in the config, `restart TICKET --rebuild --json` starts it in build mode (`{build_mode}` is `build`).

```sh
{{cli}} start TICKET --json [--SERVICE-port N ...] [--timeout SECONDS]
```

`start` discovers the manifest, performs one fresh ownership observation, assigns or reuses distinct loopback ports, starts the services in their configured order, and waits for process, listener, startup-console, and application readiness. While a shared dependency is down, it starts nothing and returns `ready: false` with each service `dependency-unavailable` and `next: poll`; `restart` refuses with `dependency-unavailable`. On an already-managed ticket, it verifies the live process table and assigned listener ownership, then performs the same bounded application handoff check before returning. Each service's `ready` setting gives the path, the accepted status, and an optional build signal that the manager waits for before the request. A role with a verified listener and no known startup-fatal console output remains managed during background reconciliation, while the lifecycle handoff confirms that a fresh process can serve its declared route. A start, adopt, or restart without `--timeout` allows each selected service its startup deadline per attempt (180 seconds unless the config sets another); lifecycle commands follow the bounded automatic retries before returning a failure. Startup polling is once per second and issues at most one application request at a time. Use `--timeout` only when the task needs a different deadline. Use explicit ports only when the task needs stable, ticket-specific ports; let the CLI allocate them otherwise.

The compact `start --json` response is the normal agent handoff: use its `ready`, `urls`, `ports`, role states/PIDs, `next`, and retry budget directly. Do not run `show` after a successful start just to obtain URLs. Verify that each service reads the URLs of that ticket's other services, then leave useful services running when the session ends. A nonzero start, adopt, or restart response includes the failed role and a bounded diagnostic excerpt when a role log exists, so do not immediately run several log and doctor commands. `restart TICKET [SERVICE] --json` is a blocking handoff and returns only after the selected services are ready; it starts them in their configured order. Lifecycle commands follow the manager's bounded automatic retries and return `start-failed` only after the retry budget is exhausted. `start-timeout` is an intermediate state that can remain in read-only output while a retry is pending. A `port-conflict` is recoverable and does not consume the crash retry budget: the daemon polls the port and starts the role when it becomes free. Poll when `next` is `poll`; use `start` for an immediate retry when `next` is `start`; use owner PIDs and the explicit adoption flow only when an external handoff is authorized.

When a ticket already has external services running from its declared worktrees, use the explicit handoff:

```sh
{{cli}} adopt TICKET --yes --json
```

For an already-authorized handoff, this is the single agent command: it discovers the external services, verifies their exact PIDs/process groups/worktrees, stops only those groups, restarts the ticket through its configured launchers, and returns the URLs, readiness, role PIDs, retry state, and a bounded startup diagnostic if needed. A manager-owned service keeps its process and port. An external service that a running service reads through `{port:NAME}` or `{url:NAME}` is relaunched on the port that the running service expects, after the manager verifies that the port is free. Do not run `show`, `doctor`, or `logs` before adoption just to assemble this information, and do not run `start` after adoption succeeds. Use `--yes` only when the user's current authorization covers that ticket's exact external services; otherwise omit `--yes` and use the interactive confirmation. Adoption is never automatic.

Use these commands for the rest of the lifecycle. JSON is compact by default; add `--verbose` when full diagnostic fields are needed:

```sh
{{cli}} status [TICKET] --json
{{cli}} logs TICKET SERVICE [--follow]
{{cli}} logs runtime [--follow]
{{cli}} doctor TICKET --json
{{cli}} prune [TICKET] --json
{{cli}} archive TICKET --yes --json
{{cli}} archived [TICKET] --json
{{cli}} restore TICKET --json
{{cli}} remove TICKET --yes --json
{{cli}} restart TICKET [SERVICE] [--timeout SECONDS] [--rebuild] [--json]
{{cli}} stop TICKET [SERVICE]
```

A service also answers to the aliases in its config (`services[].aliases`). Use `{{cli}} status [TICKET] --json` for an existing runtime or fleet view; the ticket form returns only that ticket. If a verified status/reconcile finds an active or archived record whose root is gone and no managed, orphaned, or external process remains, it removes that runtime record automatically; `prune` remains the explicit preview/fallback. Use `{{cli}} archived [TICKET] --json` to list archived records, `restore TICKET --json` to return one to active discovery when its root exists, and `remove TICKET --yes --json` to remove and dismiss only the runtime record. A dismissed ticket stays hidden from discovery until an explicit `start` or `adopt` reactivates it. Archive/remove never delete worktrees or logs and block when external services are present. `status`, `show`, `doctor`, and `archived` read the daemon's cached observation without requesting launch work; lifecycle, adoption, archive, restore, and remove checks use fresh process and port ownership data. Do not poll status/show/doctor in a tight loop. Use `{{cli}} logs runtime` for the bounded JSON-lines event trail covering lifecycle, process identity and signal decisions, readiness, dependencies, retries, adoption, archive/restore/remove, and service installation. Successful read-only polling is not recorded as request bookkeeping; failures and state transitions remain logged. Add `--follow` to stream new records; unchanged snapshots are not repeated. `doctor` is read-only and checks the manifest, worktrees, launchers, and the configured dependency checks. `logs --follow` is safe to interrupt with Ctrl-C; it does not stop the service. `restart TICKET [SERVICE] --json` is also a blocking handoff: it returns only after the selected services are ready, restarts them in their configured order, and accepts `--timeout SECONDS`. `stop` persists stopped intent before stopping the selected ticket service. Stops verify a stable empty process group and a free role port; the default SIGTERM grace is 5 seconds followed by a 3-second kill grace. Startup recovery also waits through a late child bind before relaunching, so do not manually kill a delayed ticket child.

When `start --json`, `adopt --json`, or `restart --json` fails, first use `error.details.role`, `error.details.ticket`, and the bounded `error.details.diagnostic` in that same response. A `next: poll` result means the manager is already retrying; do not issue another `start`, `adopt`, or `restart`, and do not manually rebuild a service. If another check is needed after the retry time, make one `{{cli}} show TICKET --json` request. Only a `next: start` result calls for one explicit retry. Run at most one other follow-up command: use `doctor TICKET --json` for a manifest, dependency, or configuration problem, or `logs TICKET ROLE --bytes N` only when the diagnostic is absent or insufficient. Use `show TICKET --json` only after an uncertain mutation or when a later inspection needs paths; use `logs runtime` when the failure crosses the CLI/daemon boundary. Add `--verbose` only when a specific missing field requires it. Correlate the CLI, client, daemon, and manager entries with `requestId` and `timestamp`. The runtime event log redacts secret-shaped fields and arguments; do not paste raw application logs or environment values into shared records.

Use `{{cli}} prune --json` to preview runtime records whose worktree roots no longer exist. After reviewing the candidate IDs and ports, use `{{cli}} prune --json --yes` to remove only inactive records and release their reservations. Automatic missing-root cleanup applies the same safety rule after a valid process snapshot. `archive` preserves a stopped runtime record for later `archived`/`restore`; `remove` dismisses a ticket until an explicit `start` or `adopt` reactivates it. None of these operations deletes worktrees, logs, or application files. Unknown options fail with exit code 2; lifecycle failures use exit code 1.

Managed roles receive a private short temporary directory per ticket and role, outside the long default state path. Reconciliation takes one asynchronous process-table/listener observation per pass; startup readiness reuses that snapshot for one second, performs one cached listener-ownership check per role, and serializes one bounded application request per role. Read-only status/show/doctor do not add application requests. A temporary listener-inspection failure is indeterminate and does not trigger an immediate restart; a new role needs a positive listener observation before it is reported ready, while an already-ready managed role keeps its last known state until inspection recovers. Known startup-fatal output in the current role-log attempt is actionable; ordinary later application errors are left for application-level verification. Verified stops remove the role's event and temporary artifacts, while maintenance bounds inactive event files. Non-following log output handles a closed stdout pipe cleanly, so piping to `head` is safe.
- `ps`, `lsof`, Docker, and launchd inspection commands are hard-bounded. If one times out, the runtime kills that child, marks the observation unavailable, and keeps the daemon socket responsive; do not replay lifecycle commands solely because a read reports an indeterminate observation.

{{runtime_notes}}

## Remote deploys

Remote deploys are outward-facing. Run `deploy` or `undeploy` only when the user asks for that deploy or the ticket records authority for it. Read `deployments` freely.

- The workspace deploy module (`deploy.module` in `ticketkit.json`) defines the roles, the extra options, and the failure codes. Read its documentation before the first deploy. `deploy-not-configured` means the workspace has no module.
- `{{cli}} deploy TICKET --json` returns `confirmation-required` with the plan. Show that plan to the user when it differs from what they asked for. Then run the same command with `--yes`.
- On a failure, read `error.code`, `error.message`, and `error.details`. Do not deploy again until the cause is fixed. If a run may still be running, check `{{cli}} deployments TICKET` before you deploy again.
- The dashboard runs the same CLI commands as background jobs. A `deploy-in-progress` error means a deploy for that ticket is still running; wait for it.
- Records are in `<state-dir>/deployments/<TICKET>.json`. `gh` uses `GH_CONFIG_DIR`, else `install.gh_config_dir`.

## Boundaries and failure handling

- If status reports an `unmanaged` listener, do not kill it merely to free a port. An already-ready managed role may show an intentional secondary listener from the same worktree; `start` leaves it untouched and keeps the managed URL authoritative. If the user authorizes replacing the external service, use `{{cli}} adopt TICKET --yes --json` once; the command performs the exact process-group review internally and returns the complete handoff result. Do not pass `--yes` without current authorization for that exact handoff. If the command returns `next:poll`, let the manager continue its retry and check status once later; do not replay adoption. A `conflict` with owner PIDs but no `unmanaged` entry means the listener may be outside the declared worktree; let the daemon keep polling or use `{{cli}} start TICKET --json` after the port is free.
- Operate on the exact ticket needed. Never stop or restart a shared dependency, another ticket, or a source-checkout service.
- `{{cli}} cleanup [TICKET] --json` is read-only. Without a ticket, it covers the ticket folder it runs from, or every ticket outside one. It lists each workspace as `ready`, `no-work` or `blocked`, with the reasons. Add `--yes` only when the user approves closing every `ready` workspace.
- `{{cli}} deps start|stop` starts or stops the shared dependency containers for every ticket. Run it only when the user asks.
- `{{cli}} sync TICKET --yes --json` updates the ticket's declared branches from `{{remote}}/{{base_ref}}`. Run it only when the user asks; `runtime/README.md` describes its guards.
- If a mutating command times out, inspect `{{cli}} show TICKET --json` before repeating it. The request may have completed, and start/adopt/stop/restart/archive/remove must not be replayed blindly.
- If a role is `orphaned` with `next: inspect`, a fresh `start` or `restart` verifies the exact group first and clears the marker automatically when the group is gone. It still refuses to start when any group member remains or inspection is unavailable. A wrapper that has already exited but has no verifiable surviving member is handled as a scheduled retry without signalling unknown processes; a genuine stop timeout or signal failure remains protected for inspection until the next verification.
- Runtime reconciliation describes process, listener, and startup-console health, not complete application correctness. The start/adopt/restart handoff adds a narrow HTTP check so a newly launched service cannot be reported ready while its declared route is unavailable. Starting a real service runs its normal startup path, which can change local data; use a real ticket only when the task requires it, then verify the user-visible behavior separately. Archive preserves a stopped runtime record; remove deletes only that record. Missing active or archived roots are removed automatically after a valid observation proves that no process remains.
- This skill covers the local runtime and the deploys above. Ticket provisioning, Git worktree cleanup, other remote hosts, and application changes remain outside its scope.

For the full command behavior and installation details, read `{{kit_root}}/runtime/README.md`.
