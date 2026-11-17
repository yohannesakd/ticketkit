# Acelab review workflow

Read this workflow when planning, implementing, or delivering an Acelab ticket.
This file is maintained in the Mac `acelab-worktrees` repository.
After you commit a change, run `scripts/sync-vps-guidance.sh` to update the VPS copy.

## Required checkpoints

Before implementation, use `batch-full-stack-plan-review` over the product scope, implementation plan, and QA plan.
Resolve accepted blockers and rerun the affected review within the global review-round limit.
Preserve the ticket's current planning approval requirements.

After each meaningful implementation slice, obtain an independent review before starting the next slice.
Use `full-stack-code-review` for one coherent frontend/backend behavior.
Use `batch-full-stack-review` for multiple behavior sections or stage acceptance.
Keep coupled frontend/backend behavior in one scope.
Before reporting completion, obtain a final independent review over the complete implementation.
The final review can satisfy the last slice review when their scope and reviewed content match.
Run these reviews autonomously within existing authorization. Review coherent work units; trivial edits and commits do not each require review.
A small change that the user requests after the plan lock needs a short proposal, a QA step, and a slice review.
Use a full plan review for that change only when it affects a contract, stored data, or more than one flow.

## Reviewer and handoff

Use the Claude work account for all Acelab ticket delegates and reviewers, including pstack tasks.
In T3 Code, set `target.providerInstanceId` to `claude_work` for Claude tasks.
In standalone harnesses, use the explicit `model-bridge` route `opus-work` for Opus reviews.
On this host, that route uses `cw`, an equivalent wrapper that selects `~/.claudew` and clears inherited authentication.
Verify the route's executable selects the work account before opening a conversation; its recorded `config_dir` can be stale.
For other Claude models, require an explicit work-account route for that model.
In T3 Code, the in-depth critical reviewer and advisor for an Opus worker is `claude-fable-5-2` on `claude_work`.
Use Fable only for those critical reviews and advice. Use Opus 5.5 or GPT-6.1 Sol for QA, implementation, and investigation delegates.
In a standalone harness, `opus-work` is the only work-account route, so an Opus worker has no different-model reviewer there. Report that gap.
Apply this account rule before global pstack model defaults.
If the work account is at its usage limit, use `claude_personal` in T3 Code, or `claudep` in a standalone harness.
Record that fallback in the review report.
Do not use an inherited Claude account.
Keep the selected model, effort, and Codex routing unchanged.

For requested adversarial review, use pstack's `interrogate` skill. Use its runtime instructions for supported delegation.

Choose an available reviewer whose model differs from the implementer's model, subject to current model and cost rules.
In T3 Code, discover models through `orchestrator_capabilities` and use `delegate_task`.
Use the host's supported transport fallback when necessary.
Use `model-bridge` only from standalone harnesses, through its configured route.
Report an unavailable chosen model instead of silently substituting another model.
If required independent review cannot run, report the unmet requirement. Self-review does not satisfy it.

Give the reviewer the exact request, corrections, active guidance, ticket records, worktree paths, scope, and verification evidence.
For code reviews, have the reviewer report two separate finding lists.
Spec findings compare the reviewed work with the locked scope and QA plan: missing, unrequested, or wrong behavior.
Standards findings cover code quality against the active guidance.
A clean list does not cancel findings in the other list.
For later rounds, include prior findings, responses, fixes, and unresolved objections.
In T3 Code, start each round with a new `delegate_task` that includes the prior findings, and await the result.
Reconcile findings against evidence and name the actual reviewer in the report.
Fix accepted blockers and obtain targeted re-review before advancing or declaring completion.

## Current coverage and delivery

Use existing review results and ticket records. Do not create a separate review ledger.
Record each repository's baseline, reviewed HEAD, and relevant uncommitted content.
Before advancing, completing, publishing, or merging, compare current content with the reviewed content.
Review material changes after the verdict, including merge conflict resolutions, and rerun affected QA.
A push to an open pull request is publishing: get the targeted re-review before the push.
An unchanged feature scope does not establish that conflict resolutions preserve the reviewed behavior.
For immaterial changes, record why the previous verdict still applies.
Keep unresolved findings and verification gaps explicit in the delivery report.
Lint, type checks, and tests do not replace independent semantic review.
Publication and merge remain subject to the ticket's existing authorization.
