---
name: full-stop
description: Prepare a pull request for the user to merge when they request the full-stop workflow. Leave it open and unmerged.
license: MIT
---

# Full stop

Follow [full-send](../full-send/SKILL.md), including its authorization, proof, review, and PR readiness requirements.
The requested finish is an open PR ready for the user to merge.
An explicit request to prepare a PR authorizes that publication within the stated scope.
Keep existing test and account permissions.

## Prevent merging

Do not merge, enable auto-merge, enter a merge queue, or delegate those actions.
For the target PR, disable existing auto-merge and remove it from any merge queue before work begins.
Recheck before each push and report any changes to automatic merging.
If automatic merging cannot be prevented, report the blocker before pushing.
If the PR already merged, report its actual state instead of claiming a ready PR.

## Hand off

Verify the final head, base, checks, reviews, mergeability, and absence of automatic merging.
Confirm that proof and independent review cover the final behavior diff.

- Ready: all applicable readiness conditions pass.
- Waiting for approval: only a required human approval remains.
- Blocked: another condition prevents readiness.

Use [babysit-pr](../babysit-pr/SKILL.md) while required checks or reviews are pending.
In T3 Code, unwatch before the final handoff or a question.
Report the PR link, head revision, readiness, proof, review coverage, and remaining limits.
State that the PR remains open and unmerged.

Adapted from [Tstack full-stop](https://github.com/t3dotgg/tstack/blob/7de017b3fc9d50c03cf3ecb98fb71e0ca65a78bd/skills/full-stop/SKILL.md).
