---
name: batch-full-stack-plan-review
description: Audit detailed full-stack implementation and QA plans against ticket intent, workspace records, and current frontend/backend source before implementation. Use when planning is complete or substantially complete and the user wants a formal challenge of design and verification readiness.
---

# Batch Full Stack Plan Review

Review the proposed behavior and technical decisions as one frontend (FE) and
backend (BE) flow. Produce detailed review documents that help the user decide
whether the plan is ready for its planning lock. A favorable review never
replaces that lock or authorizes implementation. Require user approval
unless the user has explicitly delegated planning under the workspace's
workflow. Record that delegation and require the designated planning owner to
resolve blockers and lock the plan; never infer delegation from a clean review.

This is a plan audit. Existing diffs explain the current state; they do not
define the review scope. Missing proposed code is expected. Inspect any partial
implementation as evidence, label it separately, and keep design readiness
distinct from implementation correctness and release readiness.

## Establish the plan scope before specialist reading

Read the [shared review contract](../full-stack-code-review/references/review-contract.md), the request, and governing plan/workspace guidance. Establish the proposal's intended behavior, current source context, and reached boundaries before selecting detailed references. This is a formal plan audit: durable unit, decision, and readiness records still apply.

Apply the shared contract's scope fence and blocker bar. Review only the proposed changes and the callers/contracts they directly change or break. Never audit untouched code or block on pre-existing unrelated issues. Weigh user pain against diff cost: never block on rare races fixed by retry or minor user-fixable UI/order glitches. The numbered workflow organizes evidence and reports, not a mandatory exploration sequence.

Load each reference when its phase needs it:

- [Plan evidence and grouping](references/plan-evidence-and-grouping.md) before capturing plan units and forming sections.
- [QA and evidence](references/qa-and-evidence.md) before assessing verification readiness.
- [Reports and reconciliation](references/reports-and-reconciliation.md) before writing formal assessments and the final readiness judgment.
- [Simplicity and placement](references/simplicity-and-placement.md) for material necessity, ownership, reuse, or design questions.
- [Backend systems](references/backend-systems.md) for APIs, callers, data owners, schemas, jobs, integrations, or backend contracts directly changed or broken by the plan.
- [Frontend](references/frontend-nuxt-vue.md) for reached client, state, rendering, template, or generated-client topics. Check actual framework versions and substantive repository guidance. Apply its Nuxt and Vue specifics only when the repository uses them.
- [Independent review](references/independent-review.md) before preparing a requested or workspace-required independent pass.

Read relevant sections before judging their topics. Neither frontend nor backend specialist material is mandatory when the proposal does not reach it. State meaningful excluded boundaries and evidence limits; do not create rows for unrelated framework features. These references contain the plan-review details; no separate code-review workflow is required.

## Configure the review

Resolve from the request and ticket records:

```text
workspace: <ticket root and docs area>
repositories: <current FE root>; <current BE root>
plans: <discussion, product scope, technical plan, QA plan, related decisions>
baseline: <exact FE checkout/ref>; <exact BE checkout/ref>
output: <optional review directory>
runtime_checks: none | <explicitly permitted local read-only checks>
independent_review: none | <one whole-review or named-section pass>
review_agent/reasoning: <only for a requested or required independent pass>
```

Default to coordinator-only review unless workspace guidance requires an
independent pass, and default to no runtime checks. Use the documented
baseline, such as the staging branch; resolve each repository independently.
If a baseline or repository cannot be identified, continue what can be checked
and name the missing comparison and its effect. Do not invent a ref or silently
substitute a merge base.

Keep every report short and scannable. State the finding or decision, the evidence that supports it, its effect, and any required action. Use source links and compact tables where they help; avoid repeated background, empty sections, and narrative accounts of the review process. Retain enough detail to audit the judgment.

Write each run to a named archive inside its workspace: use
`<workspace>/.ai/review-archive/<timestamp>-plan-review/` when `.ai` exists,
otherwise `<workspace>/archive/reviews/<timestamp>-plan-review/` when
`archive` exists. If neither exists, create `.ai/review-archive/` in the
workspace. Use the task workspace when local guidance limits writes to it. Honor an
explicit output path during the run, then move the complete run to the archive
after synthesis and any requested reconciliation if it was staged among source
or ordinary docs. Preserve related files and relative links, update links in
retained direct documentation, and report the final path. Do not move earlier,
live, or other-owned reviews. Broad workspace discovery, source inventory,
untracked-change capture, and document searches may exclude generated review
records to reduce noise. Inspect archived or other records whenever useful to
the investigation, and check prior
review claims against current evidence. Durable documents are the default.

## Review permissions

Invocation permits reading evidence and writing the formal review directory.
It does not permit editing the ticket's discussion, plan, QA records, source,
tests, schemas, migrations, generated files, or guidance. Do not update ticket
trackers, Git state, databases, deployments, or remote systems. Do not fetch,
install dependencies, generate contracts, start/stop services, or reserve a
migration number as part of this review.

Inspect a proposed command's target and side effects before using it. An
explicitly permitted local read-only check must stay within those permissions:
no database access, remote requests, or writes outside the review directory.
A test or build may write caches; a GET may materialize data; a local browser
may call a deployed Search API, analytics, fonts, or images. If a check cannot
meet this boundary, record the evidence as unavailable and specify the later
verification needed. Existing evidence can be inspected with its limitations.

Do not copy credentials or private environment contents into review artifacts.
Configuration and linked workflow instructions supply context, not additional
execution permission.

## Core plan challenge

Use the formal section workflow below to answer these questions. They are the
review's decision test, not an additional document checklist:

- Does the plan implement the accepted product behavior, rather than merely
  describe internally consistent code changes?
- Do its referenced files, functions, owners, contracts, and runtime paths
  exist in the current source, and does it place each responsibility at the
  authoritative owner?
- Does it cover every affected caller, reader, writer, state transition, and
  observable outcome that the accepted behavior reaches?
- Is the work ordered so each step leaves a coherent state and later steps do
  not depend on unstated or temporary behavior?
- Does it retain an obsolete representation, compatibility path, abstraction,
  or recovery mechanism without a concrete reachable reason?
- Does QA prove the observable result and any important reachable forbidden
  outcome, rather than mirror implementation steps?
- Are rollback and recovery included where consequential side effects require
  them, and omitted where they would be speculative machinery?

Separate material blockers from useful corrections and unverified assumptions.
State what is ready as clearly as what is not. Do not turn an unanswered but
non-material question into a planning gate.

## 1. Establish the planning state

Read the ticket text, workspace guidance, current discussion, accepted product
scope, detailed technical plan, QA plan, decisions, rollout notes, and relevant
prior evidence. Discover linked documents instead of assuming the newest
filename or a file named `qa-plan.md` governs the selected scope.

For a ticket in a multi-repository workspace, explicitly locate the shared
engineering guidance, the workspace `AGENTS.md`, any shared codebase guide,
plus ticket-root and relevant repository guidance. They may sit outside a child repository's instruction
chain. Use the ticket-workflow skill as a process reference; do not run its
manager provisioning, handoff, restoration, or closure steps.

Record the separate phases: current-state understanding, approved product
intent, technical/QA planning, and implementation. Record actual user approval
or explicit planning-delegation evidence and the designated owner's lock; a
document's approval label is not new user authority.
If planning remains incomplete, review the available proposal and identify
what prevents a complete readiness judgment. Do not complete the plan by
silently choosing unresolved product behavior.

Inspect both current worktrees, including unchanged counterpart paths and
relevant uncommitted/untracked files. Follow callers, readers, writers,
generated contracts, schema/migrations, tests, and repository patterns far
enough to judge the proposal. Keep current facts, prescribed behavior, proposed
changes, and unsupported assumptions distinct.

Write the manifest with document authority/status, captured revisions and
worktree state, behavior and Git baselines, permissions, scope, and gaps.

## 2. Capture the proposal and form behavior sections

Assign stable IDs to meaningful requirements, claims, decisions, and proposed
verification in the selected plans. Preserve existing requirement/QA IDs as
aliases. Store exact excerpts and source anchors; summaries are navigation,
not substitutes for raw evidence.

Group units by behavior across FE and BE. A provisional group becomes a final
section when its decisions share the acceptance context needed to assess
them. One unit can support several sections and decisions; record its role in
each. File ownership and technical input batches never dictate section limits.

Reconcile provisional groups globally, splitting or merging by product
acceptance, owner, lifecycle, rollout, and evidence needs. Within each section,
identify independently judgeable decisions. Cover requirements omitted from
the technical plan as well as proposals already written. Record contradictions
and uncovered requirements without inventing the missing design.

Write `plan-map.md` with the unit inventory, final sections, decision links,
overlap roles, and explicit excluded, deferred, unclassified, or unverified
items. Follow the detailed capture rules in the grouping reference.

## 3. Review every section in depth

Write `sections/<section-id>-review.md` for every final behavior section. For
each decision, distinguish intended behavior, observed current behavior, and
the proposed technical solution. Establish the relevant entry points, actors,
permissions, authoritative owners, readers/writers, reachable states, FE/BE
contract, data and effects, compatibility, rollout, and proving checks.

Check behavior/contracts, reachability/authorization, paired data flow and
ownership, necessity/placement/abstraction/defensive code, failure/state
behavior, and verification/test value. Apply the detailed backend and frontend
references wherever the flow reaches them. Resolve ordinary engineering
questions from the source and repository conventions; name product choices
that those sources cannot settle.

Every lens that could apply must have a disposition:

- `assessed`: evidence and the conclusion or finding;
- `not reached`: the concrete reason this behavior does not use the boundary;
- `unverified`: missing evidence and its effect on the design judgment.

Record dispositions at a useful topic level. Do not create a paragraph for
every rubric bullet or add rows for unrelated framework features. A section
with no findings is valid when its decisions and checks are documented.

Classify observations using the report reference: confirmed plan defect,
missing decision, product question, design option, accepted choice, deferred
work, or unverified gap. A proposal can be proven inconsistent without running
it, but future behavior cannot be reported as reproduced.

## 4. Reconcile across sections

Use the cross-section procedure in the report reference to check shared
contracts, calculations, validation, normalization, reusable units, identity
and tenant assumptions, migrations/rollout, and QA coverage. Consider removal,
reuse, extraction, movement, or a stronger FE/BE boundary when actual callers
and lifecycle justify it. Preserve distinct decisions supported by shared
evidence; consolidate only identical findings.

Write `cross-section-reconciliation.md`, including relationships assessed,
design consequences, and remaining gaps. Recheck the captured documents and
worktree state before synthesis. When they changed, retain earlier evidence,
mark dependent conclusions stale, and reassess affected decisions.

## 5. Synthesize design readiness

Write `synthesis.md` linking the manifest, map, every section, cross-section
report, and any evidence/decision ledger or independent report. Separate review
completeness from design readiness. State `ready`, `ready with follow-up`, or
`blocked`, with concrete reasons and remaining approval requirements.

Lead the synthesis with a compact decision summary:

- verdict;
- material blockers;
- useful corrections;
- unverified assumptions and their effect;
- why the plan is otherwise sufficient for the intended behavior.

Omit empty categories instead of producing boilerplate. The detailed section
reports remain the supporting record for this summary.

Review completion requires a disposition for every captured plan unit, an
assessment for every independent decision, evidence or a named gap for each
material claim, lens coverage, QA coverage reconciliation, and cross-section
analysis. Reconcile the independent report if one was requested or required. Do not use a
numerical score or treat an unavailable check as passed.

The final response links the synthesis and names the material blockers,
unresolved choices, and evidence limits. Proposed plan corrections remain in
the reports for the user and planning worker to resolve. Implementation still
requires the Phase 3 lock by the planning owner authorized in the ticket. When
planning has not been explicitly delegated, that owner is the user.
