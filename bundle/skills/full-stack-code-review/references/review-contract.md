# Shared full-stack review contract

Use this contract to establish the affected behavior, current stage, and permissions. Select specialist references as the investigation develops. An unchanged producer, consumer, or writer can bring a boundary into scope.

## Rubric coverage and freedom to investigate

The rubrics express the user's suggested areas of attention. Assess the relevant suggested topics and any explicitly requested checks; name material omissions or evidence gaps. Their questions and technical recommendations are prompts to evaluate in context, not an exhaustive list of possible problems or automatic requirements for a particular design.

The reviewer is free to choose hypotheses, searches, reading order, and permitted verification methods, and to explore any other area it judges useful for the requested review. Follow evidence beyond listed topics, changed files, initial sections, and repository boundaries. Explicit access limits and exclusions still apply. The workflow's phases organize evidence and reports; they do not prescribe the order or method of exploration. Revisit and regroup work as understanding changes. Completing the rubric does not by itself establish that the review is complete.

## Evidence and scope

Start with the changed hunks plus the affected files. Make complete file contents
available through readable source paths or revision-specific captures, including
unchanged portions and baseline files for deletions. The reviewer chooses which
parts to read and which additional files, callers, consumers, tests, or dependencies
to explore to understand the behavior. Hunk anchors guide navigation and change
coverage; they do not bound the review. A hunk assessment alone does not establish
that the affected behavior was reviewed in context. Name material file-context
gaps without requiring a line-by-line audit of every file.

Follow the user or system action through frontend state and request, API and authorization, data or effects, response, and visible outcome. Keep the paired flow together across repositories. Include unchanged callers and, for removals, baseline behavior and surviving readers/writers. Source evidence must establish practical reachability, not just a representable state.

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

Judge design readiness, phase acceptance, migration readiness, or release readiness only when the request establishes that target. Planned incomplete work is not automatically a current defect. Report completeness separately from readiness.

The named worktrees and requested behavior are starting points for investigation. Related scripts, configuration, generated contracts, services, documentation, or other repositories may contain evidence or defects that affect the assessment. Identify additional paths inspected and explain their relevance. Keep incidental unrelated issues separate from the requested judgment.

Report confirmed defects and unmet requirements as findings whether or not they
block the requested stage. Order them by concrete impact and state blocking
status separately, naming the condition affected or why the finding is
nonblocking. Keep relevant pre-existing findings clearly labeled as follow-ups.
Reserve flags for optional design suggestions, cleanup, and non-required evidence
gaps; unresolved defect candidates are gaps, not confirmed findings. A missing
proof that leaves an explicit gate condition unproven may block the judgment
without becoming a confirmed defect. Classification happens after investigation;
anticipated severity or absence from a rubric is not a reason to stop looking.
Optional preferences and non-required gaps do not lower the gate. A document
disagreement alone does not prove a runtime defect; a harmful operational
instruction or broken documented contract may warrant its own finding. Plan
reviews assess proposals and missing decisions against controlling requirements;
future code need not exist to prove a contradiction.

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
