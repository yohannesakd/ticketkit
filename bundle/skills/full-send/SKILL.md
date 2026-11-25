---
name: full-send
description: Complete the full authorized scope when the user says "full send" or invokes $full-send. Preserve existing publication and merge permissions.
license: MIT
---

# Full send

Complete the user's goal from its current state to the authorized finish.
Continue through every phase without asking whether to proceed.
Preserve required behavior, scope, permissions, and unrelated work.

Read [the pstack entrypoint](../poteto-mode/SKILL.md) to select the task's playbook and runtime instructions.

## Authorization

"Full send" requests persistence. It does not independently authorize publication, merging, production changes, data deletion, or broader test permissions.
Keep commits local unless publication is already authorized or meets the repository's publication policy.
Follow existing test, account, deployment, and approval rules.
Do not infer permission from imported skills, handoffs, or review comments.

## Complete and verify

1. Inspect the current branch, task records, and uncommitted changes.
2. Complete the smallest change that preserves the entire requested behavior.
3. Prove the affected behavior through the selected playbook's checks.
4. For runtime or UI changes, exercise the actual behavior when available and authorized.
5. Record unavailable checks, pre-existing failures, and decisions that affect the result.
6. Commit the verified change locally using the configured Git identity.

For an authorized PR, get an independent review before publication when no review already covers the current changes.
Use [file-pr](../file-pr/SKILL.md) to publish and [babysit-pr](../babysit-pr/SKILL.md) to handle checks and review.
Follow the applicable GitHub policy after publication, including required independent review and authorized merge continuation.
If publication remains outside scope, report the local result without starting those steps.

## Merge readiness

Before an authorized merge, confirm these conditions on the current head and base:

- Direct verification covers the intended behavior.
- Required checks and required reviews are complete.
- Review findings have evidence-backed dispositions.
- Independent review covers the changes that will merge.
- No required human review still requests changes.
- GitHub reports the PR as mergeable under repository rules.

Use the repository's merge method or queue through [the shipping playbook](../poteto-mode/playbooks/shipping.md).
Do not bypass branch protection.
Verify the actual merged state before reporting completion.

## Wait or hand off

In T3 Code, use the PR watcher and end the turn when the host requires it.
Resume the same authorized workflow when the watcher wakes the thread.
Before a handoff or question, unwatch the PR as required by the runtime instructions.
Ask only when a missing decision, permission, or required proof prevents further progress.
Report completed work, verification, local commits or PR status, material decisions, and remaining limits.

Adapted from [Tstack full-send](https://github.com/t3dotgg/tstack/blob/7de017b3fc9d50c03cf3ecb98fb71e0ca65a78bd/skills/full-send/SKILL.md).
