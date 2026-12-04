---
name: batch-full-stack-review
description: Run a stage-aware code audit of multiple behavior sections and report confirmed defects with baseline attribution. Use full-stack-code-review for one coherent frontend/backend change.
---

# Batch Full-Stack Review

Run a read-only review of the work as it exists now. Do not require the work to
be finished. Separate implemented behavior, planned behavior, known gaps, and
claims of completion.

Treat FE (frontend) and BE (backend) as one paired application whenever the
behavior crosses that boundary.

Keep every report short and scannable. State the finding or decision, the evidence that supports it, its effect, and any required action. Use source links and compact tables where they help; avoid repeated background, empty sections, and narrative accounts of the review process. Retain enough detail to audit the judgment.

## Establish scope before loading specialist detail

Read the [shared review contract](../full-stack-code-review/references/review-contract.md), the request, and repository guidance for the reached paths. Establish the current stage, affected behaviors, and both sides of each paired contract. Inspect the first source/diff evidence before deciding which specialist sections are needed.

Apply the shared contract's scope fence and blocker bar. Stay inside the diff and the callers/contracts it directly changes or breaks. Read outside files only to trace how this change interacts with them. Never audit untouched code or block on pre-existing unrelated bugs. Weigh user pain against diff cost: never block on rare races fixed by retry or minor user-fixable UI/order glitches. The phases below organize evidence and reports, not a mandatory exploration sequence.

Load references at the stage that uses them:

- [Grouping and reconciliation](references/grouping-and-reconciliation.md) before formal capture and section formation.
- [Backend](references/backend-rubric.md) for reached API, authorization, data, job, integration, or migration topics.
- [Frontend](references/frontend-nuxt-vue-rubric.md) for reached client/state/rendering topics. Check the actual framework/version and use its repository guidance if not Nuxt/Vue.
- [Simplicity and placement](references/simplicity-and-placement.md) for material ownership, abstraction, or duplicated-work questions.
- [Testing and verification](references/testing-and-verification.md) when judging tests, probes, or verification gaps beyond the shared evidence contract.
- [Cross-section reconciliation](references/cross-section-reconciliation.md) before reconciling relationships between sections.
- [Report format](references/report-format.md) when writing the compact report or formal section reports and synthesis.
- [Reviewer packet](references/reviewer-packet.md) when transferring work to a requested or workspace-required independent reviewer.

Read the relevant sections before judging their topics. An unchanged caller or writer can make a topic relevant. Do not attach every rubric at startup or require a packet for the coordinator's own review. Use plans and prior reports to establish intent and investigate leads; verify their factual claims against current evidence.

## Configure the run

Accept configuration in natural language or a compact block:

```text
baseline: <FE checkout/ref>; <BE checkout/ref>
review_depth: standard | thorough | exhaustive
records: compact | formal
focus: <optional additional lenses or risks>
independent_review: none | whole-review | <one named section or bounded batch>
review_agent: <only when independent_review is requested or required>
review_reasoning: <only when independent_review is requested or required>
output: <optional directory>
runtime_checks: allowed | read-only | none
```

Here, `allowed` still means only explicitly permitted local, read-only checks;
it never authorizes mutations or remote access.

If an independent review is requested or workspace-required, follow the shared
contract's reviewer routing and resolve the selected model and reasoning level
against the configured reviewer tools or harness before launching it. Never silently
substitute another model or reasoning level. If the requested choice is
unavailable, state the available choices and pause before launching the reviewer.

Defaults when the user does not choose:

- the root coordinator performs inventory, section evaluation,
  reconciliation, cross-section checks, synthesis, and the
  judgment for the current stage;
- `standard` depth, which performs the existing section and cross-section
  workflow once;
- the named baseline in each repository; if none is supplied, `origin/staging`
  in each repository when it exists;
- runtime checks only against explicitly permitted local, read-only targets;
- one run directory under the review archive described in the shared contract,
  named `<timestamp>-batch-review/`; honor an explicit output path during the
  run and archive it on completion when it is among source or ordinary docs;
- `compact` records: one saved `synthesis.md` containing the behavior map,
  section assessments, findings, cross-section conclusions, checks, and gaps.

Use `formal` records for an explicitly requested formal audit or exhaustive
review. Standard and thorough reviews otherwise stay compact. An explicit request
for detailed section documents selects formal records; saving a report or asking
for a readiness judgment alone does not. Preserve established IDs and evidence
references when continuing an earlier formal review.

Do not launch subagents by default. For a requested or workspace-required
independent pass, use at most one reviewer for the whole review scope or
one named section or bounded batch; never create one agent per batch and never
fan out separate FE and BE reviewers for one behavior. The coordinator still
owns the final evaluation and synthesis.

Depth changes coverage, not the blocker threshold. Record mode controls artifact
structure; exhaustive depth requires formal records:

- **Standard:** execute the section assessments and cross-section audit once.
- **Thorough:** add one targeted completeness pass across reached lenses,
  changed files, unchanged paired contracts, and under-reviewed sections.
- **Exhaustive:** account for every changed hunk and reached decision, then run
  bounded additional search passes until one pass finds no new material review
  area or the stated bound is reached. Record capped or unreviewed areas.

Select lenses from the behavior actually reached: intended behavior,
contracts, authorization, state and lifecycle, data and persistence,
asynchronous ordering and failure, side effects and limits, compatibility,
tests and QA, and simplification or legacy residue. A requested focus adds
emphasis; the listed lenses do not exhaust what may be investigated or reported.

## Safety boundary

Follow the shared contract. Invocation permits review and its report directory, not implementation or changes to Git, tickets, services, databases, deployments, or remote systems. Runtime checks stay within the explicitly permitted local targets and operations. A backup is usable only for separately authorized read-only inspection or migration rehearsal; never attach it to an application. Record unavailable evidence honestly.

## Stage-aware review contract

Identify the current stage before judging the diff:

- **Discovery or planning:** use `batch-full-stack-plan-review` for proposal or
  design readiness. Use this skill for existing implementation paths needing a
  code audit; keep proposed behavior and unfinished planned work separate.
- **Partial implementation:** review completed paths and boundaries now exposed;
  list unfinished planned work separately.
- **Completed phase:** verify the phase's stated contract and its integration
  with earlier phases.
- **Migration rehearsal:** inspect all readers and writers before reviewing the
  migration, then verify transaction, replay, constraints, and postconditions.
- **Pre-ship:** run each release gate that the safety boundary permits and state
  the exact predicates for release.

Set the final judgment target to phase acceptance, migration readiness, or
release readiness when the request establishes it. If evidence cannot support one of these,
state that the review is limited. Report review completeness separately from
the target judgment. Classify issues by their actual stage impact under the
shared contract; optional preferences and cleanup do not create blockers.

## Phase 1: freeze and inventory scope

1. Resolve the frontend and backend roots separately. For each root, resolve
   the exact baseline checkout or ref, its commit, the current HEAD, and the
   worktree status. If the user names staging, compare each current worktree
   with that repository's staging checkout; do not silently replace it with a
   merge base.
2. Resolve the frontend and backend worktrees as one paired application scope,
   even when only one repository has changed files. Record the unchanged side
   so the coordinator can check its contract and integration compatibility.
3. Capture the literal difference between each current worktree and its exact
   baseline. For each repository, retain separate provenance for:

   ```text
   committed:  git diff <baseline> <HEAD>
   staged:     git diff --cached
   unstaged:   git diff
   untracked:  exact contents of related untracked files
   ```

   The review input is their composed current state against the baseline. Do
   not use `<baseline>...<HEAD>` as a substitute: that compares HEAD with the
   merge base and can omit changes present in the named baseline checkout.
4. Review the union of:

   ```text
   exact-baseline-to-current-worktree hunks + affected files + relevant untracked files
   ```

   Make complete affected files available alongside the hunks, including unchanged
   portions and baseline content for deletions. Preserve readable source/revision
   references or file captures so the reviewer can choose reading depth and follow
   related files without relying on patch excerpts alone.

5. Use an absolute system Git binary when local shell wrappers compress diffs.
6. Record exact heads and whether the tree moves during the review. If it moves,
   refresh the scope record, mark affected decisions and dependent cross-section
   conclusions stale, and reassess them before synthesis.
7. Locate documents that help establish intended behavior before interpreting
   changes. Parent-folder discussions, plans, tickets, QA notes, and review
   records can establish intent or other relevant evidence, but may be stale.
   Record the relevant intent and any newer decision that supersedes it.
   Assess document issues by their actual impact under the shared contract.
   Treat prior reviews as leads, not proof.
8. For formal records, assign every changed hunk a stable evidence ID. Include
   generated, mechanical, deleted, and deferred hunks.
9. For deleted files, inspect the baseline implementation, callers,
   replacement, routes/storage, jobs, scripts, tests, and generated contracts.

For compact records, put scope, stage, baselines/heads, relevant worktree state,
safety boundary, affected files, intent sources, and material exclusions in the
report. Direct path/line/revision references suffice; no hunk IDs or separate
manifest are required.

For formal records, write `manifest.md` with scope, stage, safety boundary,
configuration, heads, file/hunk counts, documents, exclusions, and coverage ownership.

For formal records, track these separately in the manifest or evidence ledger:

- **Unique hunk coverage:** every captured hunk has at least one recorded
  section assessment or an explicit excluded, deferred, unclassified, or
  unverified status.
- **Decision coverage:** every independently judgeable review decision has its own evidence
  references and coordinator assessment. A shared hunk reviewed for one
  decision does not satisfy another automatically.
- **Finding coverage:** every confirmed finding links to its decision(s) and
  canonical evidence, with duplicates consolidated during synthesis and stage
  blocking status recorded separately. Track flags
  separately; they are not findings or gate conditions.
- **Gap coverage:** every unverified or deferred item names the missing source,
  probe, permission, or product decision.

## Phase 2: classify behavior and form sections

Use these terms consistently:

- A **group** is a provisional behavior classification created while the
  captured input is being understood. It may be merged, split, or moved.
- A **section** is a final review unit whose decisions share the context needed
  to judge them. Assess sections in the compact report or separate formal documents.
- A **batch** is only a technical input partition used when the exact captured
  change does not fit in the available context. A batch is never a semantic
  review boundary.

Classify by one behavior or data flow, never by directory or file extension:

```text
UI route/action
-> component/store/client contract
-> API endpoint and authorization
-> service/repository/SQL
-> database state, job, notification, or external side effect
```

For formal records, keep one canonical capture record for each hunk and allow
multiple section references when it participates in separate behaviors or decisions. A
primary index may help navigation, but it is storage metadata and must never
limit semantic review. Record the reason for each overlap and consolidate
duplicate findings later. Split a provisional group or final section only when
its parts require separate product decisions, data owners, transaction
boundaries, rollout concerns, or validation methods. Keep several decisions in
one section when they share the context needed to judge them. Merge small
mechanical changes that share one contract.

For coupled application behavior, each section spans the FE and BE boundary. Do
not create a frontend section and a backend section for the same behavior. A
section may record one side as unchanged or out of scope, but it must state why
and still check the contract on the reached path.

Order review work by risk and dependency. Review migrations after application
readers and writers. For compact records, include a behavior map in the report
linking each section to its flow, key decisions, affected files, and material
boundaries or gaps. For formal records, create `group-map.md` with the provisional
groups and final sections. For each section, record its goal, decision IDs, canonical hunk
IDs, overlap reasons, explicit out-of-scope surfaces, flow,
authority documents, key questions, and suggested evidence.

When the complete exact input does not fit, partition whole captured areas into
deterministic bounded batches, classify each batch into provisional groups,
preserve access to exact source evidence, and reconcile all provisional results globally with a
split-capable, area-aware pass before sections and packets are finalized. An
oversized individual area may use a labelled digest as compressed navigation
evidence, but keep its complete source accessible and name uncertainty in the
report. Formal records additionally retain exact captures and ledger entries.
Batch boundaries never become semantic section boundaries.

## Phase 3: prepare a packet for a requested or required reviewer

Skip this phase for coordinator-only review. For a requested or workspace-required independent pass, read [reviewer-packet.md](references/reviewer-packet.md) and create one packet for the assigned scope. Include both sides of the paired behavior, exact captured evidence, relevant references, and permission/evidence limits. Keep raw evidence separate from the coordinator's conclusions so the first pass remains independent.

Packets transfer review inputs; they are not section assessments. Use direct
path/revision/line references for compact reviews and canonical hunk and decision
references for formal reviews so returned claims can be reconciled with the evidence.

## Phase 4: coordinator section evaluation

Evaluate each final section from its hunks, affected files, and section map. Read outside code only when needed to verify callers or contracts touched by the change; never audit untouched unrelated code. In compact
mode, put section assessments in `synthesis.md` with direct source evidence,
material conclusions, and gaps. In formal mode, write a detailed
`sections/<section-id>-review.md` for every section, stating the behavior and flow,
decisions, applicable lenses, literal evidence, findings with stage impact,
flags, clean observations, validation, and remaining gaps. For formal records,
mark each relevant lens as:

- assessed, with the conclusion, finding, or clean observation;
- not reached, with the concrete reason the flow does not use it; or
- unverified, with the missing evidence and its effect on the current stage.

Do not fill irrelevant categories with boilerplate. A zero-finding section is
valid when the document shows what was checked and why no finding was created.
Keep confirmed findings separate from optional flags. Neither a rubric category
nor an artifact type determines severity; establish the impact before classifying an issue.
Keep section assessments distinct, but do not delegate each section to
a separate agent.

For a requested or workspace-required independent pass, use one reviewer for
the whole review scope or one named section or bounded batch through the shared
contract's routing, reusing a persistent session when required. Give it the
paired frontend/backend evidence and context, and
keep its report advisory until the coordinator verifies every proposed finding. Do not
launch additional agents
for packet preparation, cross-section checks, evidence reconciliation, or
synthesis.

When an independent pass is requested or required, store its immutable report under
`reports/independent/`. Record the coordinator's section assessments in the compact
report, or in section documents and `evidence.tsv` for formal records.

## Phase 5: reconcile candidate issues

The coordinator must verify each material candidate against literal evidence
and the applicable contract. A reviewer report is not proof. Keep confirmed
defects as findings and decide stage-blocking status separately; optional flags
are a different category. Do not discard observations merely because they do
not block the current stage.

For each material candidate issue:

1. Substantiate the exact entry point, caller chain, authorization, data
   prerequisites, current code, and practical reachability. Structural
   possibility alone is insufficient.
2. State the concrete user, data, security, rollout, or operational impact at
   the requested stage.
3. Try to refute the claim using existing guards, domain invariants, unchanged
   callers, contracts, tests, or runtime evidence.
4. Compare with baseline behavior and current intent. Attribute confirmed
   defects as introduced, worsened, exposed, pre-existing, or unknown, with
   comparison evidence under the shared contract.
5. If source evidence cannot settle the claim, run the smallest permitted
   focused test, local API, browser, DB query, or migration rehearsal that can.
6. Reject speculative scenarios and claims contradicted by domain invariants.
7. Confirm that the impact reaches the requested stage or a required release
   condition to classify it as a blocker. Keep confirmed nonblocking defects as
   findings; reserve flags for optional improvements and non-required gaps.
8. Distinguish confirmed findings from product decisions, accepted behavior,
   deferred residue, performance concerns, rollout hazards, and unverified
   gaps. Keep the distinction in the report without restricting investigation.
9. Recommend the smallest sound correction. It may keep, remove, reuse,
   extract, move, or rewire a unit when the evidence supports that choice.

Use the evidence levels and record fields defined in
[testing-and-verification.md](references/testing-and-verification.md). A
`reproduced` claim must name the permitted target, principal, permissions,
data/state, command or transcript, and result; otherwise use a lower level or
`unverified`.

## Phase 6: cross-section audit

After the section assessments and before synthesis, read
[cross-section-reconciliation.md](references/cross-section-reconciliation.md)
and perform a targeted cross-section design pass. Put the conclusions in the
compact report, or `cross-section-reconciliation.md` for formal records. Check:

- FE/BE/generated contract drift;
- surviving readers or writers of removed fields;
- state authorized in one section and trusted in another;
- migration/deployment ordering and old/new binary overlap;
- shared role, identity, nullability, transaction, job, and integration paths;
- changed fixtures that hide failures;
- files or hunks added while review ran;
- gaps caused by the selected runtime principal or local data shape.

Also identify duplicated FE/BE calculations, validation, normalization,
components, composables, services, and queries. Compare a shared unit with
reuse, extraction, movement, or removal using its real owner, variation,
callers, contract, lifecycle, test value, and total complexity. Link one
canonical finding to multiple sections only when the mechanism and correction
are the same; preserve separate decisions when their impact or owner differs.
Do not make a consolidation or shared-unit preference a blocker unless the
current design causes a concrete, reachable FE/BE failure or violates a
required release condition. Record optional improvements as flags.

Do not launch another subagent pass by default or rerun every section blindly.
Target relationships the section partition may hide and record the coordinator's
evidence directly. Do not add an evaluator for this pass; the configured
independent reviewer, if any, remains the only independent pass.

For `thorough` and `exhaustive` reviews, perform a bounded completeness pass
before synthesis. Look for a relevant lens, changed file, paired contract, or
section that lacks enough inspection to support the judgment. Reopen only a
concrete coverage gap. In `exhaustive` mode, repeat until one pass is clean or
the configured bound is reached; record the bound and remaining gaps instead
of implying total coverage.

## Phase 7: synthesis and gates

Write the final report using [report-format.md](references/report-format.md).
Keep original finding history append-only; when fixed, append a dated
`Resolution` rather than rewriting the finding away.

Write `synthesis.md`. In compact mode, it is the complete report: scope and
behavior map, section assessments, findings with attribution and stage impact,
optional flags, cross-section conclusions, exact checks/results, and material gaps.
In formal mode, it is the consolidated summary linking the manifest, group map,
every section review, cross-section report, evidence ledger, decision trail when
present, and any independent report. Summarize conclusions and the judgment
without replacing the detailed section documents. Link any independent report
in either mode.

For each claim that source inspection cannot settle, run the smallest permitted
check that can prove it; widen the check when multiple sections or high-impact
data, security, or release behavior depend on it. Record exact commands and
results in the compact report or `evidence.tsv` for formal records.

Sort confirmed findings by concrete impact and state their blocking status
separately. Keep optional flags in `Flags (not findings)` and unproven required
conditions in the gaps/judgment. For an established judgment target, the gate is one of:

- `ready`
- `ready with follow-up`
- `blocked`

State the judgment target and exact predicates; otherwise give a limited source
assessment without inventing a gate. Nonblocking findings and optional flags do
not by themselves lower the gate. Do not use numerical scores.

For compact reviews, completion requires assessments of the scoped behaviors,
affected-file context or named material gaps, direct evidence for findings and
judgment claims, cross-section conclusions, and reconciliation of any requested
independent pass. Name exclusions and unverified boundaries; do not require formal
hunk counts or ledgers.

For formal reviews, completion additionally requires every captured hunk to have
a section assessment or an explicit deferred, excluded, unclassified, or
unverified status; an assessment for every independently judgeable decision;
evidence or an `unverified` label for every decision or gate claim; consideration
of cross-section risks; and a synthesis naming
unique hunk coverage, decision coverage, finding coverage, overlaps, unresolved
choices, flags, and gaps. If an independent pass was requested or required, its report must
also be reconciled. Flags do not lower the gate or require ticket work.

After synthesis and any requested reconciliation, close the run's artifact
boundary as described in the shared contract. The archived synthesis is the
report to link in the final response. Leave direct product and implementation
documentation in its normal location.

## Expected artifacts

Compact records:

```text
<output>/
  synthesis.md  # complete report, including behavior map and cross-section conclusions
  packets/<scope>-packet.md  # only for a requested or required independent reviewer
  reports/independent/report.md  # only for a requested or required independent pass
```

Formal records:

```text
<output>/
  manifest.md
  group-map.md
  sections/<section-id>-review.md
  cross-section-reconciliation.md
  packets/<scope>-packet.md  # only for a requested or required independent reviewer
  reports/independent/report.md  # only for a requested or required independent pass
  synthesis.md
  evidence.tsv
  decisions.tsv              # only when the run needs a durable decision trail
```

## Invocation examples

```text
Use $batch-full-stack-review now. Compare both worktrees with origin/staging.
Have the coordinator evaluate each paired FE/BE behavior section and save one
compact report with the behavior map, findings, cross-section conclusions, and
evidence gaps. Do not launch subagents.
```

```text
Run $batch-full-stack-review on this partial phase. Use one independent Luna
high-reasoning pass for the whole review only if explicitly requested and
consistent with workspace reviewer rules. Honor required persistent reviews. Keep
the coordinator responsible for section evaluation and the compact report; do not run
applications or databases.
```

```text
Use $batch-full-stack-review for a pre-migration audit. Have the coordinator
evaluate the migration and application sections directly, with no subagents.
Use formal records for this audit.
```
