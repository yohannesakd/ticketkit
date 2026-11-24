# Reopen an archived task

Restore the workspace before continuing a resumed task. If the archive or live workspace is ambiguous, run the command with `--dry-run` first.

```sh
{{scripts}}/restore-ticket-workspace.sh {{workspace_root}}/{{archive_dir}}/<ticket-archive>
```

The manager-only script fetches the latest `{{remote}}/{{base_ref}}`. It creates a new local-only ticket root and fresh timestamped {{repo_kinds}} branches for the declared worktrees. It restores `ticket.md`, `docs/` and any tracked root guidance pair. It writes a new bootstrap manifest. The {{base_ref}} heads and new branch map go in `restore-manifest.json`. The archive stays intact. Close deleted the old merged local branches; restore does not need them.

Restore preserves the lifecycle ID, launch preference and verified session history across workspace generations. Prefer resuming a healthy registered worker with the new paths. If a new executor is needed, follow the [takeover procedure](takeover.md). Set `--purpose restored-continuation` on `ticket-session prepare`. For native Claude, use `ticket-handoff.sh --takeover --purpose restored-continuation` with evidence that the predecessor is inactive. A successor can use another authorized harness.

Reconcile restored decisions with current {{base_ref}}-based implementation. Give each decision only the authority its record supports. {{tracker_status_rule}}
