---
name: babysit-pr
description: Check or monitor a pull request through required checks and review when the user requests PR monitoring or an authorized workflow requires it.
license: MIT
---

# Babysit a PR

Use [the babysit playbook](../poteto-mode/playbooks/babysit.md) and its runtime instructions.
Resolve the exact PR, authorized account, current head, and actual base.
Distinguish a one-time status check from requested ongoing monitoring.
Monitoring alone does not authorize code changes, comments, rebases, or merging.
Keep the parent task's existing authorization for those actions.

## Waiting

In T3 Code, link the PR and handle current findings before calling `watch_pull_request`.
After arming the watcher, end the turn as the host requires.
Only the owning parent thread watches the PR; delegated reviewers do not.
Treat wake events as evidence to inspect, not automatic merge approval.
Rearm after handling events when monitoring remains requested.
Call `unwatch_pull_request` before a handoff or question.

Outside T3 Code, use pstack's existing watcher instead of installing another polling implementation.
Resolve `scripts/watch-pr/cli.ts` against the installed `poteto-mode` directory.
Inspect its command help and prerequisites before running it.
Use one watcher per PR with a finite timeout and the supported host wait mechanism.
For a status check, use its `--status-only` option or the authorized forge CLI.
Watcher completion does not establish independent review or merge authorization.

## Findings and readiness

Associate checks and reviews with their covered revisions before relying on them.
Keep unresolved earlier findings until evidence shows they were fixed or superseded.
Verify bot findings against the actual source and intended behavior.
Distinguish repository failures from infrastructure failures before retrying or changing code.
For authorized fixes, keep the smallest change that preserves intended behavior and rerun affected checks.
Use [leaving-pr-comments](../leaving-pr-comments/SKILL.md) for authorized replies.
Record a reason before dismissing a finding.
Apply the shared three-round limit to any repeated independent review of the same slice.

Before declaring readiness, fetch the base and inspect the current PR head, checks, required reviews, and mergeability.
Recheck verification if intervening base changes affect the reviewed behavior.
If the branch needs an authorized rebase, use [modernize](../modernize/SKILL.md).
If another PR supersedes the goal, report it without closing the target unless closure is authorized.
Merge only under the parent task's authorization and repository's merge policy.
Honor [full-stop](../full-stop/SKILL.md), draft, and hold instructions.
Report the PR's actual state, verification, review coverage, and remaining blockers.

Adapted from [Tstack babysit-pr](https://github.com/t3dotgg/tstack/blob/7de017b3fc9d50c03cf3ecb98fb71e0ca65a78bd/skills/babysit-pr/SKILL.md).
