---
name: acelab-ticket-workflow
description: "Provision, hand off, and safely close isolated Acelab ticket workspaces. Manager-only."
---

# Acelab ticket workflow

The manager provisions and closes ticket workspaces. The worker studies, plans, discusses, implements, and verifies the ticket. Workers never run this skill.

## Claude account

Launch Claude workers with the account that the workspace config selects. Phase 4 of the generalization adds these settings.
If that account is unavailable, report the blocker without switching accounts.
This rule changes the account, not the selected model or effort.
Workers route delegates and reviewers through [the shared review workflow](../../flow/review-workflow.md).

## Provision

The manager may read the Linear ticket and do only the routing needed to choose repositories. Do not investigate the feature, trace code, reproduce the issue, form product conclusions, or prefill discussion and QA records.

1. Create a manifest from `<workspace-root>/templates/ticket-bootstrap.json`. Unless the user requests another model or effort, set `worker.launch_profile` to `harness: claude`, `model: claude-opus-5-5`, and `effort: high`. Set `worker.launch_profile.surface` to the requested surface, `native` or `t3`. These fields select the next launch, not lifetime ownership of the ticket. Legacy manifests without a harness or surface default to native Codex.
2. Set the optional `workflow` choices from the user's requested involvement. Use the [worker involvement settings](../../../acelab-worktrees/AGENTS.md#involvement-settings) for defaults and the attentive/delegated shortcuts. Do not ask a routine intake question when the user has already chosen or the default applies. The bootstrap script seeds the current settings in `ticket.md`; later changes belong there, not in the historical manifest.

   For delegated planning, preserve the original ticket/request text and relevant user constraints and corrections in the handoff. A short intake summary alone is insufficient. Supply this context without pre-writing conclusions.
3. Use the ticket ID as the folder, `staging` as the base, and `yohannes/<ticket>-fe|be` branches.
4. Include both repositories when frontend or browser work needs a local API, even if the expected code change is frontend-only.
5. For frontend, copy the ignored source `.env` unchanged. Never provision a local Search API.
6. Run:

```bash
<workspace-root>/scripts/init-ticket-workspace.sh \
  /path/to/ticket-bootstrap.json
```

The script must fetch the latest `origin/staging`, create the local-only ticket repository and child worktrees, copy only manifest-listed local files, scaffold docs, and prepare runnable dependencies before handoff. Frontend preparation runs `npm ci --include=dev --no-audit --no-fund` from the ticket frontend when its lockfile inputs are not already prepared. Backend preparation runs `dotnet restore` and an incremental Debug build with the same single-node settings used by the local API launcher. Preparation writes only ignored dependency markers and generated dependency/build output. It must fail before worker handoff if required preparation fails. It must not start applications, browsers, tests, QA, databases, or a worker task; the worker starts ticket services only when permitted runtime evidence is needed for Phase 1.

The manager may add optional `AGENTS.md` and `CLAUDE.md` files at the ticket root after bootstrap and before worker handoff. Use them for rules specific to that ticket and workspace only. They supplement the shared coordinator rules and repository guidance, cannot weaken system or user instructions, safety rules, or repository-owned guidance, and must not be placed inside the child repositories.

## Reopen an archived task

When the user resumes a task whose workspace was archived, restore the workspace before continuing the existing task:

```bash
<workspace-root>/scripts/restore-ticket-workspace.sh \
  <workspace-root>/archive/<ticket-archive>
```

The restore script is manager-only. It fetches the latest `origin/staging`, creates fresh timestamped FE/BE child worktrees from that base, creates a new local-only ticket root, and restores the archived `ticket.md`, `docs/`, and any tracked root `AGENTS.md` or `CLAUDE.md` guidance into it. It leaves the archive and old application branches untouched, writes a new bootstrap manifest, and records each repository's staging head and the new branch map in `restore-manifest.json`. Use `--dry-run` first when the archive or live workspace is ambiguous.

After a successful restore, prefer resuming a healthy registered worker with the new ticket-root and child-worktree paths. Restore preserves the ticket lifecycle ID, launch preference, and exact session lineage while creating a new workspace generation. It does not bind the restored ticket to the original harness. If a new executor is needed, use the takeover flow below with purpose `restored-continuation`; for the Claude wrapper, pass `--takeover --purpose restored-continuation` plus the required predecessor-inactivity evidence. The worker must reconcile the restored records and current staging-based implementation; prior decisions remain authoritative only for the kind of decision they record. Do not change the Linear ticket status as part of restoration unless the user separately asks.

## Take over a ticket

A ticket outlives the session working it. When that session is gone, stuck, out of budget, or must move to another harness, do not restart or re-provision the ticket. The ticket keeps its workspace, branches, review state, records, and evidence; only the executor changes.

First read the verified `primary-worker` lineage in `.ticket-workspace.json`. Resume the exact latest session when it is healthy and resumable. A resume adds no history. Before creating a successor, verify that every primary frontier session is inactive; never interrupt an active writer as an implicit part of takeover.

Prepare the successor with `scripts/ticket-session prepare`. Its prompt names the exact predecessor refs and requires the shared `session-takeover` skill before normal ticket work. The skill reads the complete visible dialogue for each exact registered Codex, Claude, or T3 session, oldest first, then reconciles it with the current ticket records and implementation facts. It states a compact catch-up brief before any application write and resumes the phase already reached. Raw transcripts never enter ticket docs.

Workspace-path discovery is only for legacy recovery when verified lineage is absent. Present candidates and adopt a full exact ref only after its ticket association and `primary-worker` role are verified. Never infer a predecessor from title, recency, turn count, a short Claude attach ID, or a provisional Codex client ID.

```bash
<workspace-root>/scripts/ticket-session recover <ticket-root>
<workspace-root>/scripts/ticket-session adopt <ticket-root> \
  --ref claude:<full-session-uuid> \
  --launched-at <observed-iso-time> \
  --ticket-root-at-launch <observed-root>
```

`recover` is read-only and its results are candidates, not lineage. Inspect the
exact transcript and local session evidence before explicit adoption.

## Start the worker

Hand the ticket to a standalone, user-visible worker session through the requested surface and provider, defaulting to the workspace's launch profile. Run `scripts/ticket-session detect-surface <ticket-root>` before preparing: it maps the current provider session to a live T3 thread when T3's local state is available. The availability of T3's native `t3_thread_launch` tool is also direct evidence that the manager is running in T3. Detection identifies the manager's current surface, not which destination surfaces are available or which one the user requested. A negative result does not override a T3 launch preference. Never infer the surface from the model name, a process name, or the mere presence of the T3 app. An explicit user choice overrides detection.

For `t3`, prepare with `scripts/ticket-session prepare <ticket-root> --to codex|claude --via t3`. Use a T3 model ID in the launch profile or pass `--model`; native Claude aliases such as `opus` may differ from T3's model IDs. For the default Claude launch, pass `--to claude --model claude-opus-5-5 --effort high` explicitly. When the user requests another model or effort, pass those values explicitly instead of inheriting the manager's settings.

Create the user-visible worker thread with the exact prepared prompt in the T3 project whose workspace root is exactly `<workspace-root>`. The parent `/Users/yohannes/code/acelab` project is not the worker project. Use the current checkout, requested model and effort, and the Claude account rule above; do not create a T3 worktree.

When the native `t3_thread_launch` tool is exposed, use it. Pass that project's `projectId`, the requested provider and model in `modelSelection`, `workspaceStrategy: {"type": "root"}`, and the prepared prompt as `message`. Use `orchestrator_capabilities` for the T3 model ID. Do not use `create_threads`: it always starts in the caller's project, so it cannot reach the worker project from the manager project. Do not assume a tool exists because its name appears in guidance or UI labels.

When `t3_thread_launch` is unavailable or cannot target the project, create the thread in T3's UI. Prefer the integrated browser: check its status, open the running T3 app's local web address, and pair through T3's supported browser flow if that browser has no session. Keep pairing credentials only in that short-lived pairing flow, not in prompts or records. Add the project in T3 if it is missing. If the web view cannot be paired or is unavailable, use computer use on the T3 desktop app.

Read the new thread's full ID and project ID from the launch result, UI result, or thread URL, then check its project root, provider, model, first prompt, and absence of a new worktree against the launch attempt. The T3 project root must be exactly `acelab-worktrees`, not merely an ancestor of the ticket root. Do not wait for the worker turn to finish before registration. If T3 cannot create the requested thread, keep the prepared ticket and report the mismatch.

Register the observed full T3 `threadId` and `projectId` with `scripts/ticket-session register ... --harness t3 --provider codex|claude --session-id <threadId> --project-id <projectId> --verification-source t3-thread-create-result`. Registration checks the T3 state database, project path, provider, model, first turn, and absence of another worktree. The scripts read the database that `harness.t3.state_db` names, and refuse a Claude thread on another provider instance than `harness.t3.provider_instance` when it is set. The worker waits read-only for registration before ticket work.

For `codex`, first run `scripts/ticket-session prepare <ticket-root> --to codex`. Create a standalone Codex task in the saved `acelab-worktrees` project using the returned model, effort, and prompt, and explicitly select the saved project directly (`environment: local`), not a new managed worktree. The task starts at the shared project root and uses the absolute ticket root from its prompt. If creation returns only `clientThreadId`, wait for setup to yield the canonical `threadId`; do not register the provisional ID or launch a substitute. Register the exact `threadId`, returned `hostId`, and selected `projectId` with `scripts/ticket-session register ... --verification-source codex-create-thread-result`. A task is not handed off until registration succeeds. The prompt makes the worker wait read-only for this post-readiness registration entry instead of treating its expected initial absence as a failure.

For `claude`, run the handoff script:

```bash
<workspace-root>/scripts/ticket-handoff.sh <ticket-id>
```

This launcher starts native Claude only. If the ticket prefers T3 or the manager is in T3, an explicit native override requires `--via native`; selecting `--harness claude` alone does not change the surface.

It requires any ticket-root `AGENTS.md` and `CLAUDE.md` pair to be complete and byte-identical, writes `<ticket>/.local/start-worker.sh`, and starts the worker. The launcher uses `harness.claude.command`, removes the variables in `harness.claude.unset_env`, and passes the launch profile. Interactive Muxy launches use a preassigned full UUID. Background launches let Claude assign the identity, capture the printed agent ID, resolve exactly one matching full `sessionId` and ticket root through `<command> agents --json --all`, and register that canonical identity. A Muxy tab, process exit code, or eight-character attach handle alone is not readiness. A failed background readiness or registration check stops that exact background agent.

How the session starts depends on the terminal:

- Under Muxy, with `terminal.muxy.enabled`, the extension may start it in a ticket-root tab. Without the extension, tab creation is reported only as UI progress and a background session starts instead. Its harness-assigned identity is resolved and registered before handoff completes.
- Under any other terminal, the session starts detached and the script prints its `<command> attach <id>` command. `--background` forces this under Muxy too, and it is also where a failed Muxy tab falls back to.

The full Codex `threadId`, Claude `sessionId`, or T3 `threadId` is the durable identity for its surface. A T3 thread ID is distinct from the Codex or Claude session inside it. Names and short attach handles are presentation only.

Never use a subagent, `spawn_agent`, or background delegation for this handoff. A T3 top-level thread is a worker; a T3 delegated task is not. If the session cannot be started and registered, keep the prepared workspace and report the failure.

The initial prompt must include:

- the exact ticket text, ticket root, worktree paths and branches, docs path;
- the shared [grill-with-docs skill](../grill-with-docs/SKILL.md), its exact readable path and harness invocation (`$grill-with-docs` for Codex, `/grill-with-docs` for Claude), with an instruction to load it before Phase 1 and apply it throughout Phases 1–3;
- an explicit instruction to begin at Phase 1 below and remain planning-only through Phase 3;
- an explicit ban on application-code, test, contract, schema, and migration edits before Phase 3 is complete and any required approval is received;
- the [worker guidance](../../../acelab-worktrees/AGENTS.md), including Acelab engineering conventions, runtime isolation, and startup permissions;
- [CODEBASE.md](../../../acelab-worktrees/CODEBASE.md) as the local configuration and account reference; do not copy credentials or environment details into the prompt;
- a reference to the current Workflow settings in `ticket.md` and the shared worker definitions; read them on initial launch, resume, and takeover instead of resetting them from a historical prompt;
- for delegated planning, the [delegated planning and delivery requirements](../../../acelab-worktrees/delegated-work.md), including intent, plan criticism, phase-specific skills, independent plan challenge, and outcome verification;
- the planning lock: run the `reduce` plan playbook, then the plan-review skill, resolve accepted blockers, and do not implement until the product state, implementation plan, and QA plan are settled;
- the visual evidence rule: for user-facing work, capture a Phase 1 baseline screenshot and a baseline video for flows, then capture comparable fixed-state evidence during QA under `docs/evidence/`;
- an instruction to read the optional ticket-root `AGENTS.md` and `CLAUDE.md` files, when present, before reading `ticket.md`; these files are ticket-specific additions, not replacements for shared or repository rules.

After launch and canonical registration succeed, the manager stops. The worker owns the ticket conversation and records.

## Worker flow and records

The [worker guidance](../../../acelab-worktrees/AGENTS.md) owns the four phases, planning locks, reviews, QA, ticket records, and delivery.
Resolve a mode request into the three `Workflow` settings in `ticket.md`. Do not bulk-convert existing tickets.

## Close

The manager owns closure. When handling a completed delivery, inspect the delivery evidence and prepare the exact next closure action, or record why the workspace remains open. Preparation is read-only until the required authority exists. A delegated ticket does not imply cleanup approval.

Before closure, confirm that the worker's [security audit](../../../acelab-worktrees/security-audit.md) report covers the pushed revisions. Explicitly abandoned work needs no audit.

Treat cleanup as destructive and limit it to the exact ticket the user approved. Never include a sibling workspace, shared source checkout, shared database, or unrelated branch.

Before deletion:

1. Confirm whether the work was merged or explicitly abandoned. If application worktrees contain changes not present in the verified merged result, stop unless the user explicitly approves abandoning them.
2. Inspect the ticket root, every child Git repository, its workspace state, and the matching bootstrap manifest. The state must name every child worktree and its actual source, target, and branch.
3. Complete the ticket records. Stop ticket-owned services, and leave shared databases and other tickets running.
4. Review the ticket repository status and archive contents. Keep useful ticket documents and compact evidence; exclude application code, secrets, dependencies, build output, logs, database data, and reproducible bulk artifacts.
5. Run the preview and resolve every blocker. Do not bypass a dirty worktree, unregistered child repository, active process, size limit, ambiguous owner, or incomplete archive.

Preview:

```bash
<workspace-root>/scripts/archive-ticket-workspace.sh \
  --dry-run <workspace-root>/<ticket>
```

After explicit cleanup approval:

```bash
<workspace-root>/scripts/archive-ticket-workspace.sh \
  --confirm-delete <workspace-root>/<ticket>
```

The script must verify the archive and Git bundle before removing anything. It then removes every registered application worktree, prunes its Git registration, removes the live ticket root, and archives then removes the matching bootstrap manifest.

Afterward, verify all of these postconditions:

- the archive exists, stays within its size limit, and contains `ticket.md`, `archive-manifest.tsv`, a valid `ticket-history.bundle`, and any optional root `AGENTS.md` or `CLAUDE.md` files that existed in the live ticket root;
- the live ticket root, application worktrees, Git worktree registrations, bootstrap manifest, and ticket-owned processes are gone;
- active sibling workspaces and shared databases are unchanged.

Only after those checks, inspect the registered session lineage and archive or close each exact worker session that still needs lifecycle cleanup on its own surface. A ticket may have Codex, Claude, and T3 history; do not choose cleanup from the launch preference. Delete application branches separately and only when the exact branch, repository, author or ownership, and merged or abandoned disposition are verified. Remote branch deletion requires explicit user authority. If any identity, ownership, disposition, or archive check is unclear, stop before that deletion.

For a legacy workspace that the script rejects, do not force it through or delete it as an ordinary managed ticket. First reconcile its workspace metadata and local ticket repository. If that is impractical and the user explicitly approves abandoning it, preserve and verify its ticket-specific records separately, remove only the exact approved worktrees, and run the same postcondition checks.
