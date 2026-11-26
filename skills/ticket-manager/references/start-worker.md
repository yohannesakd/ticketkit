# Start and register a worker

Use the requested standalone, user-visible surface and provider. Otherwise use the workspace launch profile. Never substitute a subagent, background delegate or T3 delegated task. Bootstrap renders `templates/worker-prompt.md` in the coordinator into `<ticket>/docs/worker-prompt.md`. Supply exact request text and relevant corrections. Keep credentials and environment details out of the prompt. Use the prepared launch prompt unchanged. Pass the exact text of `prompt_file` as the first message. T3 registration fails when the first message differs from that file. It adds the registration gate and, for successors, verified predecessor references.

Run `{{scripts}}/ticket-session detect-surface <ticket-root>` before preparing the launch. It matches the manager's provider session to a live thread in local T3 state. The native `t3_thread_launch` tool also identifies T3. Neither a model name, process name nor installed app identifies the surface. Detection describes the manager. A negative result cannot override the worker's requested T3 destination. An explicit user choice takes precedence.

## T3

1. Run `{{scripts}}/ticket-session prepare <ticket-root> --to <provider> --via t3`. Use the requested Codex or Claude provider. Use a T3 model ID in the profile or via `--model`. Native aliases such as `opus` can differ. For the default launch pass `--to {{worker_harness}} --model {{worker_model}} --effort {{worker_effort}}`. Pass requested alternatives explicitly.
2. Select the saved project rooted exactly at `{{workspace_root}}`. The parent manager project cannot substitute. Use that project's current checkout and the selected model, effort and {{worker_account_name}}. Do not create a worktree.
3. When available, use `t3_thread_launch` with the worker `projectId`, provider and model in `modelSelection`, `workspaceStrategy: {"type": "root"}` and the exact prompt as `message`. Get the model ID from `orchestrator_capabilities`. Verify the tool is exposed. `create_threads` stays in the caller's project and cannot launch across these projects.
4. If the tool is absent or cannot target the project, use T3's UI. Check integrated browser status, open T3's local web address, then pair through the supported browser flow if needed. Keep pairing credentials inside that short-lived flow. Add the project if missing. If the web view is unavailable or cannot pair, use computer control on the T3 desktop app.
5. Read the full thread and project IDs from the creation result, UI or thread URL. Verify project root, provider, model, first prompt and absence of a new worktree. Register immediately after readiness, before the worker turn finishes.

```sh
{{scripts}}/ticket-session register <ticket-root> --launch-id <launch-id> \
  --harness t3 --provider <provider> --session-id <threadId> \
  --project-id <projectId> --verification-source t3-thread-create-result
```

Registration checks the project path, provider, model, first turn including launch ID, and worktree against the T3 state database. Scripts locate `statev2.sqlite` through T3's environment. Use `T3_STATE_DB` for an explicit override. The worker waits read-only until its registration appears. The T3 thread ID identifies this session independently of its inner provider ID.

## Native Codex

Run `{{scripts}}/ticket-session prepare <ticket-root> --to codex`. Use the returned model, effort and prompt in a standalone Codex task. Select the saved `{{workspace_name}}` project directly with `environment: local` and no managed worktree. The task starts at the shared project root and uses its prompt's absolute ticket path. If creation returns only `clientThreadId`, wait for the canonical `threadId`. Never register a provisional ID or launch a substitute. Register the exact thread, returned host and selected project IDs with `{{scripts}}/ticket-session register` and `--verification-source codex-create-thread-result`. Wait for successful registration before treating handoff as complete.

## Native Claude

Run `{{scripts}}/ticket-handoff.sh <ticket-id>`. If the manager is in T3 or the ticket prefers T3, an explicit native override requires `--via native`. Selecting `--harness claude` changes only the provider.

The launcher checks the optional guidance pair and unresolved legacy sessions, writes `<ticket>/.local/start-worker.sh`, strips gateway variables and runs `{{claude_command}}` with the launch profile. Both launch paths check guidance and legacy state.

- Under Muxy, the extension can start a ticket-root tab with a preassigned full UUID. Without the extension, tab creation shows UI progress only. A background launch follows.
- Other terminals start a detached session and print `{{claude_command}} attach <id>`. Under Muxy, `--background` forces this mode. A failed tab falls back to it.
- For background launches, capture Claude's printed agent ID. Resolve exactly one matching full `sessionId` and ticket root through `{{claude_command}} agents --json --all`. Register that canonical ID. A tab, exit code, display name or eight-character attach handle cannot prove readiness. Stop the exact background agent if readiness or registration fails.

If creation or registration fails, keep the prepared workspace and report the mismatch. After canonical registration succeeds, stop. The worker owns the conversation, four phases and records.
