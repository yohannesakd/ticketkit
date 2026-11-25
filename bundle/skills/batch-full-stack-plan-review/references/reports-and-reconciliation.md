# Reports and cross-section reconciliation

## Artifact tree

```text
<review-output>/
  manifest.md
  plan-map.md
  sections/<section-id>-review.md
  cross-section-reconciliation.md
  synthesis.md
  evidence.tsv                    # when evidence needs a shared index
  decisions.tsv                   # when revisions/reconciliation need a trail
  evidence/                       # only necessary raw excerpts/local artifacts
  packets/<scope>-packet.md        # only for requested or required independent review
  reports/independent/report.md    # only for requested or required independent review
```

The first five entries are required, with a report for every final section.
Other entries exist only when useful. Small reviews can keep evidence and
decision records directly in the map and reports. Do not create empty ledgers,
duplicate entire documents, or add a separate summary of the synthesis.

## Manifest and plan map

`manifest.md` records ticket/workspace, selected scope and planning phase,
approval evidence, current intent authorities, source document revisions,
FE/BE roots and exact Git baselines/current states, observed behavior baseline,
runtime limits, output path, loaded rubrics, exclusions, and drift. Record
reviewer/model settings only if an independent pass actually occurred.

`plan-map.md` owns canonical plan-unit IDs and raw excerpt references,
requirement/QA aliases, provisional-to-final grouping, decision IDs, overlap
roles, dependencies, and coverage dispositions. Section reports link to it;
they do not create competing copies of the inventory. Explain meaningful
splits/merges, not every clerical grouping step.

## Detailed section reports

Each `sections/<section-id>-review.md` must let a reader assess the behavior
without reconstructing the review from a short finding list. Include:

1. Scope and acceptance: intent, authority, non-goals, plan-unit/decision IDs.
2. Current state: verified flow, owners, callers, readers/writers, data and
   permissions, unchanged counterpart code, and baseline limitations.
3. Proposal: behavior and technical changes, including contracts, lifecycle,
   errors, compatibility, rollout, and dependencies that matter to the section.
4. Decision assessments: evidence, alternatives considered when material,
   findings, accepted choices, and clean observations that establish why a
   plausible concern does not apply.
5. Lens coverage: `assessed`, `not reached` with reason, or `unverified` with
   missing evidence/impact for each lens that could apply. Use a compact table
   when useful; do not repeat the whole rubric as empty checklist rows.
6. QA assessment: requirement/surface/role mappings, proving boundaries,
   worthwhile versus redundant tests, execution prerequisites, and gaps.
7. Section conclusion: unresolved decisions, corrections, dependencies on
   other sections, and effects on readiness.

Use diagrams only where they clarify a nontrivial flow. A zero-finding report
still records the decisions assessed, evidence, and remaining limits. It need
not manufacture risks or repeat irrelevant categories.

## Observation categories

- **Confirmed plan defect:** an explicit proposal contradicts controlling
  intent, current contract, or a proven mechanism. Cite the exact conflict and
  reachable impact; future code need not exist to establish a contradiction.
- **Missing decision:** required behavior lacks a technical or verification
  choice that existing code/patterns cannot safely settle. Explain why it
  affects implementation; do not demand pseudocode for routine details.
- **Product question:** scope or desired behavior needs user judgment and is
  not answerable from established requirements or source.
- **Design option:** a supported alternative with concrete tradeoffs, without
  claiming the current proposal is defective.
- **Accepted choice:** evidence supports the existing proposal or records a
  user-approved tradeoff. Reviewer acceptance is not workflow approval.
- **Deferred work:** explicitly scoped out or assigned later, with authority,
  rationale, dependency, and effect on current readiness.
- **Unverified gap:** a material claim awaits named evidence. Do not treat an
  untested suspicion as a confirmed defect.

Rejected speculative observations need only a short decision record when their
rejection explains a material design choice. Do not fill reports with imagined
scenarios merely to demonstrate effort.

For a material observation, include:

```text
ID/title/category; affected section, decision, and plan-unit IDs
Intent and controlling authority
Observed current source/behavior and exact anchors
Proposed choice and literal plan evidence
Reachable mechanism, concrete impact, and evidence level
Recommended correction, unresolved choice, or reason to keep the proposal
Affected callers/owner, compatibility or rollout effects
Validation required now or after implementation; readiness effect
```

Use conditional wording for predicted failures. Distinguish a proven current
defect from a defect the proposal would create. State severity through impact
and timing; do not use numerical scores or label every improvement a blocker.

## Cross-section pass

After section assessments, map:

```text
section -> decision -> plan unit/evidence -> owner -> callers/consumers
```

Check relationships that section boundaries might hide:

- FE/BE/generated contracts, identifier meanings, enum/status/nullability,
  shared payloads, and different consumer interpretations;
- duplicated calculations, validation, normalization, permission policy,
  formatting, or state derivation across layers and sections;
- reuse opportunities in components, composables, stores, utilities, services,
  repositories, queries, and existing primitives;
- current and proposed readers/writers of changed or removed fields, roles,
  routes, jobs, tokens, links, or integration payloads;
- identity, tenant, organization, brand, and role assumptions established in
  one section and trusted in another;
- transactions, idempotency, caching, queues, notifications, and partial
  effects that cross section boundaries;
- migration dependencies, old/new binary overlap, rollout order, client
  generation, irreversible steps, and release prerequisites; and
- QA coverage holes, conflicting expectations, fixture assumptions, duplicated
  tests, and checks that prove one section while masking another's failure.

For a shared-unit candidate, compare actual callers, contract, owner,
policy-significant variation, lifecycle, failure/caching/cleanup semantics,
dependency direction, and validation. Choose keeping local code, reuse,
extraction, removal, movement, or stronger enforcement using that evidence.
Do not infer shared responsibility solely from similar names or markup.

One shared contract can lead to multiple independent decisions. Consolidate
findings only when mechanism, impact, owner, correction, and evidence strength
match. Give the canonical finding all supporting unit/decision/section links.
Keep different impacts, corrections, owners, or evidence limits distinct.

Write `cross-section-reconciliation.md` with relationships checked, decisions
changed, shared-unit choices, findings consolidated or kept separate,
migration/rollout interactions, QA consequences, and remaining gaps. A clean
result is valid; state what was examined and any concrete not-reached reasons.
If regrouping changes acceptance context, retain ID history and reassess the
affected decisions rather than rerunning every section blindly.

## Evidence and decision ledgers

When needed, `evidence.tsv` indexes:

```text
evidence_id  subject  source_revision_anchor  unit_ids  decision_ids  level  result  limits
```

For empirical entries, link a complete record with command/interaction, target,
role/permissions, data state, date, and artifact. Do not force long transcripts
into table cells. `decisions.tsv` can use:

```text
date  decision_id  unit_ids  outcome  reason  evidence_ids  follow_up
```

Keep reports readable without requiring separate ledgers for short assessments.
On re-review, preserve original material findings and append dated resolutions
with changed document/source evidence and validation limits. A rewritten plan
does not prove its implementation.

## Synthesis and readiness

`synthesis.md` links all required documents and every optional artifact used.
Summarize the important conclusions, not the entire section prose. Include
blocking corrections, missing decisions, product questions, supported design
options, accepted choices, deferrals, cross-section results, QA adequacy,
coverage, and material evidence limits.

State review completeness separately: `complete`, `complete with named gaps`,
or `incomplete`. Include unique plan-unit coverage, independent decision and
section coverage, lens/QA coverage, overlaps, and unresolved items. Do not
count a shared unit twice or a referenced decision as assessed.

The judgment target is **design readiness for the Phase 3 planning lock**:

- `ready`: implementation-relevant behavior, contracts, ownership, rollout,
  and QA decisions are resolved with sufficient evidence. Normal future
  implementation verification remains required.
- `ready with follow-up`: remaining actions are nonblocking and do not leave
  an implementation-relevant choice or material prerequisite unresolved.
  State each action, responsible role, and when it must be resolved. This
  status must not bypass a workflow requirement to settle technical decisions.
- `blocked`: a confirmed defect, unresolved implementation/product decision,
  required QA gap, or missing evidence could change the design or makes the
  proposed work unsafe or unimplementable as stated. Name exact exit conditions.

Distinguish current evidence needed for design from future QA that cannot yet
exist. Planning authority remains separate. The user must approve the technical
plan unless they explicitly delegated planning under the ticket workflow. In
that case, the designated planning owner must resolve blockers and record the
lock before work begins. A ready review grants neither delegation nor the lock.
The report does not edit the plan, authorize implementation, claim future tests
passed, or grant release approval.
