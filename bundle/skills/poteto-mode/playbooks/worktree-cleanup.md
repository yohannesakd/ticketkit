# Worktree and device cleanup

Inspect and remove only abandoned resources covered by the user's cleanup request.

Read the [runtime instructions](../references/runtime.md) before executing these steps.

1. List worktrees, branches, owned processes, or devices through the available platform tools.
2. Check uncommitted files, unpushed commits, live task ownership, and dependency on each resource.
3. Classify resources with evidence. Keep unknown ownership separate from confirmed abandonment.
4. Inspect the concrete deletion set before applying the user's authorized cleanup.
5. Preserve unrelated, unverified, or still-owned resources.
6. Verify the resulting resource state and report removed and retained items.

For an initial worktree inventory, the bundled `scripts/worktree-audit.sh [-b <ref>] [repo-path]` supports an explicit comparison base.
Without `-b`, it uses the remote default branch, then `origin/main` or `origin/master`.
Its Cursor transcript lookup does not establish task ownership in other harnesses. Treat its suggested deletion buckets as unverified advice.

Report the result, required evidence, and material limitations.
