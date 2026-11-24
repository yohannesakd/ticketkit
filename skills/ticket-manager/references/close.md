# Close a ticket

Inspect the worker's delivery evidence. Prepare the exact next closure action or record why the workspace stays open. Preparation is read-only until authorized. Delegation grants no cleanup authority.

## Before deletion

1. Verify merger or explicit abandonment. The worker's audit report must cover the pushed revisions unless the work was explicitly abandoned. If application changes are absent from the merged result, stop unless the user approves abandoning them.
2. Identify the exact ticket. Inspect the root, every child repository, workspace state and matching bootstrap manifest. Match every child's source, target and branch. Recover a missing or stale manifest. Legacy tickets can use a matching coordinator-level `*-bootstrap.json`.
3. Complete ticket records. Stop only ticket-owned services. Protect siblings, shared checkouts, shared dependencies and unrelated branches.
4. Inspect ticket repository status and archive contents. Keep useful documents and compact evidence. Exclude application code, secrets, dependencies, build outputs, logs, database data and reproducible bulk artifacts.
{{tracker_settle}}
6. If the ticket records exceed the archive size limit, delete bulk evidence until they fit. Delete videos, compressed traces and ticket `tmp/` first. {{archive_trim_approval}} Keep notes, screenshots and audit reports.
{{deploy_close}}
8. Preview from outside the ticket. Check declared worktrees, process working directories and ticket record sizes. Resolve every dirty worktree, unregistered repository, active process, size violation, ambiguous owner or incomplete archive before deletion.

```sh
{{scripts}}/archive-ticket-workspace.sh --dry-run {{workspace_root}}/<ticket>
```

After explicit cleanup approval for this ticket, run `{{cli}} close TICKET --yes`. It repeats the preview, stops the ticket services and runs the script with `--confirm-delete`. The script verifies the archive, combined size and Git bundle before removal. It removes each registered application worktree, prunes its registration and removes the live ticket root. It archives and removes the matching bootstrap manifest. Then `{{cli}} close` deletes each local application branch that is merged or unchanged and still at the previewed commit, and removes the ticket's runtime logs. Use the script directly only when the runtime is unavailable; it deletes no branches. `{{cli}} cleanup --yes` closes every `ready` workspace the same way; run it only with explicit approval to close all of them.

## After deletion

Verify the archive exists within its size limit. Check `ticket.md`, `archive-manifest.tsv`, a valid `ticket-history.bundle` and any tracked root guidance pair from the live workspace. Verify removal of the live root, child worktrees, their registrations, bootstrap manifest, merged local branches, runtime logs and ticket-owned processes. Confirm active sibling workspaces and shared dependencies are unchanged.

Only then inspect verified session history. Archive or close each exact worker session that still needs cleanup on its own surface. A ticket can have Codex, Claude and T3 history across launch preferences.

Handle the kept local branches and all remote branches separately. Verify the exact repository, branch, author or ownership, and merged or abandoned disposition. Remote branch deletion needs explicit user authority. Stop before deletion if identity, ownership, disposition or archive verification is unclear.

If the script rejects a legacy workspace, reconcile metadata and its local ticket repository first. If impractical, obtain explicit abandonment approval. Preserve and verify ticket-specific records separately, remove only the approved worktrees and check the same postconditions.
