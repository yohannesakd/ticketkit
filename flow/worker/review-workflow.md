# {{project_name}} review workflow

Use this workflow before planning, implementing or delivering a ticket. {{review_maintenance}}

## Required checkpoints

Before implementation, run `{{plan_review_skill}}` on product scope, implementation and QA plans. Resolve accepted blockers and rerun affected review within the global round limit. Preserve required planning approvals.

Obtain independent review after each meaningful slice, before starting the next. Use `{{slice_review_skill}}` for one coherent behavior. Use `{{multi_review_skill}}` for multiple behaviors or stage acceptance. Keep coupled frontend and backend work together. Review the complete implementation independently before completion. Final review may cover the last slice when scope and content match.

Review coherent work autonomously within existing authority. Individual trivial edits and commits need no separate review. A small user request after lock needs a short proposal, QA step and slice review. Repeat full plan review only for a contract, stored data or multiple flows.

## Reviewer routing

{{reviewer_routing}}

For requested adversarial review, use pstack's `interrogate` and its runtime delegation instructions. Report unavailable chosen models without substitution. If independent review cannot run, report the unmet gate. Self-review, lint, types and tests cannot satisfy it.

## Brief and findings

Supply the exact request, corrections, active guidance, ticket records, worktree paths, scope and verification evidence. Tell the reviewer to apply `{{skills_dir}}/poteto-mode/references/principles.md`. For code review require two independent lists:

- **Spec findings** identify missing, unrequested or incorrect behavior against locked scope and QA.
- **Standards findings** cover code quality. At plan and final review, include unclear decisions, plans or records and technical explanations missing the core or example.

At plan review, also tell the reviewer to report each known defect that the plan or QA works around instead of fixing it, reporting it as a sibling, or excluding it with a reason. An empty list cannot clear the other. Also tell the reviewer to compare each planned test's expected output with the approved scope and with what users see today. A test that expects a value to disappear without a scope decision is a spec finding. Also tell the reviewer to search the code for other surfaces that show the same value or result, and to report each surface that the scope does not mark. Include prior findings, responses, fixes and unresolved objections in later rounds. In T3 start a new `delegate_task` each round and await its result. Before you wait for a review, confirm that a reviewer is running on the current revision. If none is, start one. Reconcile findings against evidence and name the actual reviewer. Fix accepted blockers and obtain targeted re-review before advancing.

## Revision coverage

Use existing records. Record each repository's baseline, reviewed HEAD and relevant uncommitted content. Compare against current content before advancing, completion, publication or merge. Material changes, including conflict resolutions, need re-review and affected QA even with unchanged feature scope. Obtain targeted re-review before pushing changes to an open PR. For immaterial changes, record why coverage holds. Report unresolved findings and verification gaps at delivery. Clear a revision only after every review of it finishes. A patch that matches an earlier review does not clear a revision while another review of it is open. On a PR, keep one review comment per reviewed revision, and update it with the final result. Publication and merge each require ticket authority. Merge only when the PR's review comment for the current head shows no open findings.
