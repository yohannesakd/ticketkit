# Shared full-stack review contract

Use this contract to establish the affected behavior, current stage, and permissions. Select specialist references as the investigation develops. An unchanged producer, consumer, or writer can bring a boundary into scope.

## Scope fence and blocker bar

1. Review only the changed plan or diff and the callers/contracts it directly changes or breaks. Read outside files solely to check how the change interacts with them.
2. Never audit untouched code. Never block on pre-existing bugs or unrelated files. If you stumble on an unrelated defect, ignore it or leave one line outside findings.
3. Weigh user pain against diff cost on every finding. A constructible race or edge-case mechanism alone proves nothing.
4. Block only on broken locked requirements, data corruption or loss, silently persisted wrong state, new or widened security/privacy holes, broken primary flows, or clear performance cliffs at real project load.
5. Never block on rare races that return a clean error fixed by retry. "Something failed, let me try again" means it is handled.
6. Never block on rare races with minor, user-fixable UI or ordering glitches (for example, two concurrent rows landing `1, 2` instead of `2, 1`, or a stale display fixed on refresh). Do not demand locks, version tokens or reload dances that cost more than the rare edge case hurts.
7. Rubrics are prompts, not a hunting license. Do not roam outside the diff to prove thoroughness.

## Evidence and scope

Start with the changed hunks and affected files. Read unchanged code or callers only when needed to check whether the change breaks a contract, owner, or consumer. Never expand the review into an audit of unrelated files, scripts, docs, or other repositories.

Follow the changed user or system action through frontend state and request, API and authorization, data or effects, response, and visible outcome. Keep the paired flow together across repositories. Include direct callers and, for removals, surviving readers/writers. Source evidence must establish practical reachability and real user impact at the project's actual load, not just a representable state.

Compare the exact named baseline with the composed current worktree, including relevant staged, unstaged, and untracked content. Do not substitute a merge-base comparison or fetch to create a baseline. Record the source and revision behind material claims. Include each repository's reviewed HEAD and relevant uncommitted content in the review result.
Retain a diff or equivalent snapshot when the reviewed worktree is dirty.
Before relying on the verdict at a required checkpoint or delivery, compare the current content with that evidence.
Inspect intervening changes, including merge conflict resolutions, review fixes, generated contracts, and configuration.
Re-review materially affected behavior and rerun affected verification. Record why immaterial changes preserve the verdict.
If required independence is unavailable, report that unmet requirement; self-review does not satisfy it.

Challenge each candidate finding against existing guards, domain invariants, callers, and tests. State the required behavior, reachable mechanism, concrete impact, and smallest sound correction. Distinguish evidence from inference and an unresolved product choice from a defect.

For each confirmed defect, attribute it against the observed baseline:

- `introduced`: the defect was absent before this change;
- `worsened`: the defect existed, but this change increases its impact or reach;
- `exposed`: this change makes an existing faulty path reachable through a new
  supported flow; or
- `pre-existing`: the defect and relevant reachability were already present.

Cite the comparison that supports the attribution. Use `unknown` when baseline
evidence is unavailable or inconclusive. Report relevant pre-existing defects
as clearly labeled follow-ups; keep incidental unrelated issues outside the
requested judgment. Attribution and current-stage impact are separate decisions.

## Permissions and evidence strength

Review permits inspection and the requested reports, not implementation, Git changes, service lifecycle changes, database writes, or remote mutations. Inspect checks for their actual targets and side effects; use only authorized operations. Configuration is not permission. Never launch an application against a production-like backup. Preserve unrelated work and exclude credentials from evidence.

Use `mechanism` when the relevant path, enabling conditions, and failure mechanism
are established without observing the failure in execution. Source inspection
can establish this level. Use `structural` for source-supported concerns with
unresolved reachability or enabling conditions, and `unverified` for a named
missing source read or probe. Structural concerns remain candidates or gaps
until the mechanism is established. Use `reproduced` only for an actual permitted
observation, retaining its command or interaction, target, identity/permissions,
data state, result, and limits. A local test proves only the boundary it exercises.
Prefer one authoritative check over redundant permutations.

## Decisions and judgment

Judge design readiness, phase acceptance, migration readiness, or release readiness only when the request establishes that target. Planned incomplete work is not a current defect. Report completeness separately from readiness.

Stay inside the requested change and its direct callers/contracts. Pre-existing defects in untouched code are out of scope: never make them blockers, and drop them unless directly exposed or worsened by the diff.

Report confirmed in-scope defects and unmet requirements as findings. Order them by concrete user impact and state blocking status separately. A finding blocks only when it passes the scope fence and blocker bar above: durable data harm, security/privacy leak, broken requirement, broken normal flow, or real perf cliff. Drop rare retryable errors, trivial recoverable UI/order races, and fixes that cost more complexity than the edge case hurts. Reserve flags for optional cleanup; optional preferences and non-required gaps never block. A missing proof blocks only when it leaves an explicit gate condition unproven. Plan reviews assess proposals against controlling requirements; future code need not exist to prove a contradiction.

Keep coverage proportional: direct source citations and named gaps suffice for
focused reviews and compact batch reviews. A compact batch report includes its
behavior map, section assessments, and cross-section conclusions in one document.
Formal or exhaustive audits retain the workflow's capture, decision, and evidence
records. Saving a report or choosing thorough depth does not by itself require
formal records. Reviewer packets exist only to transfer work. The coordinator
owns findings and reconciliation; no independent agent is required by this contract.

## Independent review routing

Run an independent pass when the user requests it or governing workspace guidance requires it. Follow the workspace's reviewer workflow and model/cost rules. Prefer a different model when one is available, and reuse the same reviewer session across rounds. Provide readable evidence paths, save returned reports when the harness is read-only, and reconcile the results. Supply raw evidence for the initial assessment; later rounds may reference findings and fixes.

## Review artifact boundary

Treat packets, captures, ledgers, section reports, and review syntheses as records of a review run, not as current product or implementation documentation. Keep each run together inside its workspace: use `<workspace>/.ai/review-archive/<run-id>/` when `.ai` exists, otherwise `<workspace>/archive/reviews/<run-id>/` when `archive` exists. If neither exists, create `<workspace>/.ai/review-archive/<run-id>/`. Use the task workspace when local guidance limits writes to it. Never put review-generated files directly at a workspace or repository root.

If an explicit output path stages a run among source or ordinary docs, preserve that choice during the review, then move the complete run into the archive after its report and any requested reconciliation are finished. Keep related files and relative links together; update any links in retained direct documentation that point to the old location. Report the final archive path. Do not move an earlier run, a live run, or another owner's files merely because they resemble review output.

Broad source discovery may exclude generated review-run artifacts to reduce noise. Inspect archived or other records whenever they are useful to the investigation; distinguish historical assessments from current source and verify their factual claims. Keep product decisions, plans, and implementation documentation in their normal docs location.
