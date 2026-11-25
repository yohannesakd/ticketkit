---
name: modernize
description: Rebase and reassess an existing pull request when the user requests modernization or updating an old PR.
license: MIT
---

# Modernize a PR

Check whether the original goal remains useful under the current product and architecture before rebasing.
Read [the runtime instructions](../poteto-mode/references/runtime.md) for accounts, worktrees, and T3 PR linking.
An explicit modernization request authorizes updating the target PR branch within its existing goal.
It does not independently authorize merging, closing, changing the PR base, or expanding scope.

## Establish intent

Record the PR URL, author, state, actual base, head repository, head branch, head revision, checks, and reviews.
Read its complete diff, linked issues, commits, review findings, and later user corrections.
Fetch the actual base and PR head, then record their merge base.
Preserve uncommitted work and use a separate worktree when the active checkout is dirty or in use.
State the smallest coherent goal before judging the implementation.

Inspect base changes since divergence and relevant replacement PRs.
Check changed APIs, schemas, types, ownership, and domain invariants as they affect the intended behavior.
A conflict-free Git rebase does not prove that the change remains appropriate.

## Choose the disposition

- MODERNIZE: the goal and implementation remain suitable. Rebase, verify, and update the authorized branch.
- REWORK: the goal remains useful but needs a different implementation. Explain the smallest rewrite before any unauthorized work.
- CLOSE: evidence shows the change is obsolete or unsuitable. Recommend closure without closing it unless authorized.

Age and prior effort alone do not determine the disposition.
If the parent task already authorizes the required rework, continue within that scope.

## Update safely

Create a local branch or worktree at the recorded PR head before rebasing onto the fetched base.
Resolve conflicts according to the current goal and established domain invariants.
If conflicts reveal an unresolved product decision, reconsider the disposition before proceeding.
Compare pre-rebase and post-rebase commits with `git range-diff` and inspect the final diff.
Confirm that intended behavior remains and already-landed behavior was not reintroduced.
Run affected checks and distinguish new failures from pre-existing or infrastructure failures.
Push only the authorized PR branch with `--force-with-lease=<branch>:<observed-head>`.
If the lease fails, fetch and reassess instead of overwriting newer work.
Do not merge as part of modernization alone.

Report the disposition, evidence, changes, push result, checks, covered revisions, and remaining decisions.
For an authorized PR continuation, use [babysit-pr](../babysit-pr/SKILL.md) through the requested finish.

Adapted from [Tstack modernize](https://github.com/t3dotgg/tstack/blob/7de017b3fc9d50c03cf3ecb98fb71e0ca65a78bd/skills/modernize/SKILL.md).
