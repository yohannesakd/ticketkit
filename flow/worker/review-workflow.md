# {{project_name}} review workflow

Use this workflow before planning, implementing or delivering a ticket. {{review_maintenance}}

## Required checkpoints

Every ticket gets two review checkpoints: one before the plan locks, and one before the finished implementation is pushed.

- **Plan review:** for smaller work, run one independent `{{plan_review_skill}}` review of the product scope, implementation plan and QA plan. For substantial work, the [plan panel](#panel-review-for-substantial-work) replaces that review. Resolve accepted blockers and rerun affected review within the global round limit. Preserve required planning approvals.
- **Final review and security audit:** implement in one coherent pass by default. Then run one final independent review of the complete implementation, with the [security audit](security-audit.md) in the same brief and report. Use `{{slice_review_skill}}` for one coherent behavior and `{{multi_review_skill}}` for multiple behaviors or stage acceptance. For substantial work, the [final panel](#panel-review-for-substantial-work) is this review. Keep coupled frontend and backend work together.
- **Slice review:** skip it by default. Review a slice before the next one only when the ticket has a risky dependent boundary, such as a schema migration or a shared contract that later slices build on.

Review coherent work autonomously within existing authority. Individual trivial edits and commits need no separate review. A small user request after lock needs a short proposal, a QA step and a targeted review. Repeat full plan review only for a contract, stored data or multiple flows.

## Scope fence and blocker bar

Every reviewer and panel seat obeys these rules. Keep diffs minimal for the project's real load.

1. Review only the ticket's plan or diff and the callers and contracts that it directly changes or breaks. Read other code only to trace how this change interacts with it.
2. Never audit untouched code. Never block on pre-existing bugs or unrelated files. Leave a one-line note outside the findings for an unrelated bug, or say nothing.
3. A blocker is one of these and nothing else:
   - A broken requirement of the locked scope.
   - Data corruption, data loss or silently persisted wrong state.
   - A security, authorization or privacy hole that the diff introduces or widens.
   - A crash, a hang or a broken primary flow under normal use.
   - Repeated per-row or per-request work in the ticket's area that hurts at the project's largest real data sizes.
4. Reject these automatically. They are never blockers and never justify another review round:
   - Anything pre-existing or outside the change.
   - A rare race where the user gets a clear error and a retry fixes it. "Something failed, let me try again" means the case is handled.
   - A rare race with a minor, user-fixable UI or order glitch. For example, two concurrent adds land in `1, 2` order instead of `2, 1`, or a stale display corrects itself on refresh. Fix it only when it happens often in production.
   - A theoretical edge case whose fix adds locks, version tokens, extra queries or complexity larger than the actual user pain.
   - Style nits, speculative abstractions and defensive checks for impossible states.
5. Weigh user pain against diff cost for every finding. Name what a real user hits and whether the fix costs less than the problem. A mechanism that can be constructed proves nothing by itself.
6. The worker rejects out-of-scope findings and rare-race overengineering immediately, with a one-line reason that cites this section. Do not fix them, and do not spend another review round on them.

## Panel review for substantial work

Substantial work is a new feature, a redesign or a large-scale change. A bug fix or a patch is not substantial, even when it changes several files. Record the classification and its reason in `docs/discussion.md` when plan review starts. If the classification is unclear, ask the user.

A panel is two or more independent reviewers on different models. They run in parallel with the same brief and the same snapshot. For substantial work, run a panel at two points:

- **Plan panel:** replaces the separate plan review, before the walkthrough and the lock. The user approves the plan that the panel checked.
- **Final panel:** replaces the separate final review and includes the [security audit](security-audit.md) in the same brief.

Set the round budget before round one and record it in `docs/discussion.md`. Most substantial work gets one round. Allow up to three rounds only when round one finds a real blocker: data corruption or loss, a security or privacy harm, or a broken core contract. Never add a round for out-of-scope complaints, rare retryable errors or trivial UI or order races. A later round goes to new reviewers with a new snapshot, the open real blockers, the fixes and the changed revisions. When the budget is spent and a required finding stays open, record it as a verification gap and tell the user.

Smaller work keeps the single reviewer that the routing below selects.

## Reviewer routing

{{reviewer_routing}}

For requested adversarial review, use pstack's `interrogate` and its runtime delegation instructions. Report unavailable chosen models without substitution. If independent review cannot run, report the unmet gate. Self-review, lint, types and tests cannot satisfy it.

## Review isolation

Isolate independent reviewers and panel seats from ticket chatter, so that they judge the spec and the diff without bias. Chatter is `docs/discussion.md`, `docs/worker-prompt.md` and `.ai/review-archive/`.

1. Run `{{scripts}}/prepare-review-snapshot <ticket> <run-id>`. Add `--security` for the final review or the final panel. Add `--open-blockers <file>` for a recheck in round two or later.
2. Point the reviewers only at the snapshot folder that the command prints. It holds `spec.md`, one `<repo>.diff` and one clean `<repo>/` tree per repository, `guidance/` and `reports/`. Tell them not to read the ticket workspace.
3. Have each reviewer write `reports/report.md`, or `reports/report-<seat>.md` for a panel seat, in the snapshot folder. A reviewer that cannot write returns the report in its reply.
4. When the review finishes, run the copy and cleanup steps that the snapshot's `MANIFEST.txt` lists. They copy the reports into `<ticket>/.ai/review-archive/<run-id>/` and delete the snapshot. Then reconcile the findings.

## Brief and findings

Point the reviewer at the snapshot folder and the verification evidence. Paste or cite the [scope fence and blocker bar](#scope-fence-and-blocker-bar) in every review brief. Tell the reviewer to apply `{{skills_dir}}/poteto-mode/references/principles.md`.

The worker does not read the heavy review rubrics. Give their paths in the brief, so that only the independent reviewer reads them:

- Plan review: `{{skills_dir}}/full-stack-code-review/references/review-contract.md` and the reached files under `{{skills_dir}}/batch-full-stack-plan-review/references/`.
- Code review: `{{skills_dir}}/full-stack-code-review/references/review-contract.md` and the reached files under `{{skills_dir}}/full-stack-code-review/references/`.

For code review require two independent lists:

- **Spec findings** identify missing, unrequested or incorrect behavior against locked scope and QA.
- **Standards findings** cover code quality and maintainability.

At plan review, also tell the reviewer to report each known defect that the plan or QA works around instead of fixing it, reporting it as a sibling, or excluding it with a reason. An empty list cannot clear the other. Also tell the reviewer to compare each planned test's expected output with the approved scope and with what users see today. A test that expects a value to disappear without a scope decision is a spec finding. Also tell the reviewer to search the code for other surfaces that show the same value or result, and to report each surface that the scope does not mark. In later rounds, give only the open blockers file and the new delta diff, not the full discussion history. In T3 start a new `delegate_task` each round and await its result. Before you wait for a review, confirm that a reviewer is running on the current revision. If none is, start one. Reconcile findings against evidence and name the actual reviewer. Reject out-of-scope findings and rare-race overengineering in one line without fixing them. Fix only accepted real blockers and obtain targeted re-review before advancing.

## Revision coverage

Use existing records. Record each repository's baseline, reviewed HEAD and relevant uncommitted content. Compare against current content before advancing, completion, publication or merge. Material changes, including conflict resolutions, need re-review and affected QA even with unchanged feature scope. Obtain targeted re-review before pushing changes to an open PR. For immaterial changes, record why coverage holds. Report unresolved findings and verification gaps at delivery. Clear a revision only after every review of it finishes. A patch that matches an earlier review does not clear a revision while another review of it is open. On a PR, keep one review comment per reviewed revision, and update it with the final result. Publication and merge each require ticket authority. Merge only when the PR's review comment for the current head shows no open findings.
